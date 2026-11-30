// Owner only: phone/offline bookings and blocked dates. Protected by the ADMIN_PASSWORD setting in Netlify.
const crypto = require('crypto');
const { PRODUCTS, VALID_ZIPS, Rules, UserError, db, q, updateOrder, setBookings, post } = require('../lib/core');
const { reserve } = require('../lib/reserve');
const { releaseStale } = require('../lib/orders');
const { rateFor } = require('../lib/tax');

const text = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
const hash = v => crypto.createHash('sha256').update(String(v)).digest();

async function checkPassword(given) {
  const real = process.env.ADMIN_PASSWORD || '';
  if (real.length < 12) throw new UserError('Set ADMIN_PASSWORD (12 or more characters) in Netlify, then redeploy.', 503);
  if (!crypto.timingSafeEqual(hash(given || ''), hash(real))) {
    await new Promise(done => setTimeout(done, 1000)); // slows down guessing
    throw new UserError('Wrong password.', 401);
  }
}

function readItems(ids, pickup, ret) {
  const unique = [...new Set(Array.isArray(ids) ? ids : [])];
  if (!unique.length) throw new UserError('Choose at least one item.');
  const from = Rules.toDate(pickup), to = Rules.toDate(ret);
  if (!from || !to) throw new UserError('Choose delivery and return dates and times.');
  if (to <= from) throw new UserError('The return must be after delivery.');
  if (to < new Date()) throw new UserError('Those dates are in the past.');
  if (from > Rules.latestPickup()) throw new UserError(`Bookings go up to ${Rules.MAX_MONTHS_AHEAD} months ahead.`);
  return unique.map(id => {
    const p = PRODUCTS[id];
    if (!p) throw new UserError('Unknown item.');
    return { productId: p.id, title: p.title, mode: 'rent', qty: 1, variant: '', notes: '', pickup, ret,
      duration: Rules.durationLabel(pickup, ret), from: from.toISOString(), to: to.toISOString() };
  });
}

// What to charge: same prices and tax as the website. Needs the delivery address.
async function price(items, c) {
  const zip = Rules.normalizeZip(c.zip);
  if (!text(c.address) || !text(c.city) || !zip) return null;
  const rates = { rent: await rateFor(text(c.address), text(c.city), zip), buy: 0 };
  const t = Rules.quote(items, PRODUCTS, VALID_ZIPS, '', rates);
  return { subtotal: t.subtotal, tax: t.tax, total: t.total, hold: t.hold, outsideArea: !VALID_ZIPS.has(zip) };
}

async function list() {
  const since = new Date(Date.now() - Rules.TURNAROUND_MS).toISOString();
  const rows = await db(`bookings?status=in.(pending,confirmed)&return_datetime=gt.${q(since)}&select=product_id,order_number,pickup_datetime,return_datetime,status`);
  if (!rows.length) return { bookings: [] };
  const numbers = [...new Set(rows.map(r => r.order_number))];
  const orders = await db(`orders?order_number=in.(${numbers.map(q).join(',')})&select=order_number,customer`);
  const byNumber = Object.fromEntries(orders.map(o => [o.order_number, o.customer || {}]));
  rows.sort((a, b) => new Date(a.pickup_datetime) - new Date(b.pickup_datetime));
  return { bookings: rows.map(r => {
    const c = byNumber[r.order_number] || {};
    return {
      orderNumber: r.order_number, title: (PRODUCTS[r.product_id] || {}).title || r.product_id,
      from: r.pickup_datetime, to: r.return_datetime, unpaid: r.status === 'pending',
      manual: r.order_number.startsWith('PHONE-'),
      name: [c.firstName, c.lastName].filter(Boolean).join(' '), phone: c.phone || '',
      address: [c.address, c.city, c.zip].filter(Boolean).join(', '), note: c.note || ''
    };
  }) };
}

async function create(input) {
  const items = readItems(input.items, input.pickup, input.ret);
  const c = input.customer || {};
  const customer = {};
  ['firstName', 'phone', 'email', 'address', 'city', 'zip', 'note'].forEach(k => { customer[k] = text(c[k]); });
  if (!customer.firstName) throw new UserError('Enter the customer name, or a reason such as "Repair".');

  await releaseStale().catch(console.error);
  const orderNumber = 'PHONE-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  await reserve(orderNumber, customer.email, items, 'confirmed'); // refuses clashes, including turnaround

  let quote = null, warning = '';
  try { quote = await price(items, customer); } catch (err) { warning = 'Dates are blocked, but the price could not be calculated: ' + err.message; }
  const totals = quote ? { subtotal: quote.subtotal, tax: quote.tax, total: quote.total, hold: quote.hold } : {};
  try {
    // status "phone" keeps these out of the website's payment, hold and email jobs
    await db('orders', { method: 'POST', body: { order_number: orderNumber, token: crypto.randomBytes(24).toString('hex'), status: 'phone', customer, items, totals } });
  } catch (err) {
    await setBookings(orderNumber, 'cancelled');
    throw err;
  }
  return { orderNumber, quote, warning };
}

async function cancel(orderNumber) {
  const number = text(orderNumber);
  if (!/^PHONE-[0-9A-F]+$/.test(number)) throw new UserError('Website orders are cancelled by refunding them in full in Stripe.');
  await setBookings(number, 'cancelled');
  await updateOrder(number, { status: 'cancelled' });
  return { ok: true };
}

exports.handler = post(async input => {
  await checkPassword(input.password);
  if (input.action === 'list') return list();
  if (input.action === 'quote') {
    const items = readItems(input.items, input.pickup, input.ret);
    const quote = await price(items, input.customer || {});
    if (!quote) throw new UserError('Enter the delivery address, city and ZIP to get a price.');
    return { quote };
  }
  if (input.action === 'create') return create(input);
  if (input.action === 'cancel') return cancel(input.orderNumber);
  throw new UserError('Unknown action.');
});
