// Validates the cart, calculates the price, reserves the dates and starts the Stripe payment.
const crypto = require('crypto');
const { PRODUCTS, VALID_ZIPS, Rules, UserError, stripe, db, q, getOrder, updateOrder, setBookings, post } = require('../lib/core');
const { release, releaseStale } = require('../lib/orders');
const { ratesForOrder } = require('../lib/tax');
const { reserve } = require('../lib/reserve');

const text = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);

function readCustomer(c, hasRentals, hasBuys) {
  const out = {};
  ['firstName', 'lastName', 'email', 'phone', 'address', 'city', 'zip', 'purchaseAddress', 'purchaseCity', 'purchaseState', 'purchaseZip']
    .forEach(k => { out[k] = text(c && c[k]); });
  if (!out.firstName || !out.lastName) throw new UserError('Please enter your name.');
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(out.email)) throw new UserError('Please enter a valid email address.');
  if (out.phone.replace(/\D/g, '').length !== 10) throw new UserError('Please enter a valid 10-digit phone number.');
  if (hasRentals) {
    if (!out.address || !out.city) throw new UserError('Please enter your delivery address.');
    if (!VALID_ZIPS.has(Rules.normalizeZip(out.zip))) throw new UserError('That ZIP code is outside our delivery area.');
  } else { out.address = out.city = out.zip = ''; }
  if (hasBuys) {
    if (!out.purchaseAddress || !out.purchaseCity || !/^[A-Za-z]{2}$/.test(out.purchaseState) || !Rules.normalizeZip(out.purchaseZip)) {
      throw new UserError('Please enter a complete US shipping address for your purchase.');
    }
    out.purchaseState = out.purchaseState.toUpperCase();
  } else { out.purchaseAddress = out.purchaseCity = out.purchaseState = out.purchaseZip = ''; }
  return out;
}

function readItems(raw) {
  if (!Array.isArray(raw) || !raw.length) throw new UserError('Your cart is empty.');
  if (raw.length > 20) throw new UserError('Too many items for one order. Please email us.');
  const items = raw.map(r => {
    const p = PRODUCTS[r && r.productId];
    if (!p) throw new UserError('An item in your cart is no longer available. Please remove it and add it again.');
    const mode = Rules.isBuy(r) ? 'buy' : 'rent';
    if (mode === 'buy' && !Rules.SALES_OPEN) throw new UserError('Buying is coming soon. Please remove the purchase item from your cart.');
    if (mode === 'buy' && !p.buyPrice) throw new UserError(`${p.title} is not available to buy.`);
    const qty = Number(r.qty), max = mode === 'buy' ? 5 : Rules.inventory(p);
    if (!Number.isInteger(qty) || qty < 1 || qty > max) throw new UserError(`Only ${max} of ${p.title} can be ordered.`);
    const item = { productId: p.id, title: p.title, mode, qty, variant: '', notes: '' };
    if (p.mixOptions) {
      const colors = [...new Set(String(r.variant || '').replace(/^Mix: /, '').split(' + '))];
      const names = p.mixOptions.map(o => o.name);
      if (colors.length < p.mixMin || colors.length > p.mixMax || !colors.every(c => names.includes(c))) {
        throw new UserError(`Please choose ${p.mixMin === p.mixMax ? 'exactly ' + p.mixMin : p.mixMin + ' to ' + p.mixMax} colors for ${p.title}.`);
      }
      item.variant = 'Mix: ' + colors.join(' + ');
      item.notes = text(r.notes, 300);
    }
    if (mode === 'rent') {
      const from = Rules.toDate(r.pickup), to = Rules.toDate(r.ret);
      if (!from || !to) throw new UserError(`Please set rental dates for ${p.title}.`);
      if (from.getTime() < Date.now() + 60 * 60000) throw new UserError(`The delivery time for ${p.title} has passed or is too soon. Please update the dates.`);
      if (Rules.beforeOpening(from)) throw new UserError(`We are booking from ${Rules.OPENS_ON} onward. Please update the dates for ${p.title}.`);
      if (from > Rules.latestPickup()) throw new UserError(`We take bookings up to ${Rules.MAX_MONTHS_AHEAD} months ahead.`);
      if (to.getTime() - from.getTime() < 15 * 60000) throw new UserError(`The return time for ${p.title} must be after delivery.`);
      if ([r.pickup, r.ret].some(d => { const h = Rules.parts(d).h; return h < 7 || h > 21; })) throw new UserError('Delivery and return times are between 7 AM and 9 PM.');
      Object.assign(item, { pickup: r.pickup, ret: r.ret, duration: Rules.durationLabel(r.pickup, r.ret), from: from.toISOString(), to: to.toISOString() });
    }
    return item;
  });
  const rentals = items.filter(i => i.mode === 'rent');
  if (rentals.some(i => PRODUCTS[i.productId].type === 'neon') && !rentals.some(i => PRODUCTS[i.productId].type !== 'neon')) {
    throw new UserError('Neon signs can only be rented together with a flower wall rental.');
  }
  if (!Rules.neonDatesOk(items, PRODUCTS)) throw new UserError("Please set your neon sign dates within your flower wall's rental dates.");
  return items;
}

exports.handler = post(async input => {
  await releaseStale().catch(console.error);

  // A retry (for example after a declined card) first frees the customer's own earlier attempt
  if (input.replaces && input.replaces.orderNumber) {
    const old = await getOrder(String(input.replaces.orderNumber));
    if (old && old.token === input.replaces.token) {
      await release(old);
      const after = await getOrder(old.order_number);
      if (after.status === 'confirmed') throw new UserError('Your earlier payment already went through. Please check your email before paying again.', 409);
    }
  }

  const items = readItems(input.items);
  const hasRentals = items.some(i => i.mode === 'rent'), hasBuys = items.some(i => i.mode === 'buy');
  const customer = readCustomer(input.customer, hasRentals, hasBuys);
  if (hasRentals) {
    if (input.agreement !== Rules.AGREEMENT_VERSION) throw new UserError('Please refresh the page, then read and accept the Rental Agreement.');
    customer.agreement = { version: input.agreement, acceptedAt: new Date().toISOString() };
  }
  const rates = await ratesForOrder(customer, hasRentals, hasBuys);
  const t = Rules.quote(items, PRODUCTS, VALID_ZIPS, customer.purchaseZip, rates);
  const totals = { rent: t.rent, buy: t.buy, subtotal: t.subtotal, rentTax: t.rentTax, rates, tax: t.tax, shipping: t.shipping, total: t.total, hold: t.hold };

  // The page must never show one amount and charge another
  if (Number(input.expectedTotal) !== totals.total) throw new UserError('Your total has changed. Please refresh the page and check it before paying.', 409);

  const orderNumber = 'TBB-' + crypto.randomBytes(5).toString('hex').toUpperCase();
  const token = crypto.randomBytes(24).toString('hex');
  await db('orders', { method: 'POST', body: { order_number: orderNumber, token, status: 'pending', customer, items, totals } });

  try {
    await reserve(orderNumber, customer.email, items);
    const name = `${customer.firstName} ${customer.lastName}`;
    const stripeCustomer = await stripe().customers.create({ email: customer.email, name, phone: customer.phone, metadata: { order_number: orderNumber } });
    const payment = await stripe().paymentIntents.create({
      amount: totals.total, currency: 'usd', customer: stripeCustomer.id, payment_method_types: ['card'],
      ...(totals.hold ? { setup_future_usage: 'off_session' } : {}), // keeps the card for the damage hold
      receipt_email: customer.email,
      description: `The Backdrop Bar — ${orderNumber}`,
      metadata: { order_number: orderNumber, type: 'rental_payment' }
    });
    await updateOrder(orderNumber, { payment_intent_id: payment.id, stripe_customer_id: stripeCustomer.id });
    return { orderNumber, token, clientSecret: payment.client_secret };
  } catch (err) {
    await updateOrder(orderNumber, { status: 'expired' });
    await setBookings(orderNumber, 'cancelled');
    throw err;
  }
});
