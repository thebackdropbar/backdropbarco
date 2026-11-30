// Runs every hour (see netlify.toml):
//  1. frees dates from abandoned checkouts
//  2. retries any confirmation that did not finish
//  3. places the damage hold again ~2 days before delivery if the first one will not last
const { stripe, db, updateOrder } = require('../lib/core');
const { finalize, placeHold, releaseStale } = require('../lib/orders');
const { firstPickup } = require('../lib/refunds');
const email = require('../lib/email');

async function renewHold(order) {
  const rentals = order.items.filter(i => i.mode === 'rent');
  if (!rentals.length || !order.totals.hold || order.hold_renewed) return;
  const start = firstPickup(order);
  const end = Math.max(...rentals.map(i => new Date(i.to).getTime()));
  if (start - Date.now() > 48 * 3600000 || end < Date.now()) return;
  const lastsLongEnough = order.hold_status === 'active' && new Date(order.hold_expires_at).getTime() > end + 24 * 3600000;
  if (lastsLongEnough) return;

  try {
    const payment = await stripe().paymentIntents.retrieve(order.payment_intent_id);
    const fields = await placeHold(order, payment.payment_method, `hold2-${order.order_number}`);
    // New hold first, then drop the old one, so there is never a gap
    if (order.hold_status === 'active') await stripe().paymentIntents.cancel(order.hold_intent_id).catch(() => {});
    await updateOrder(order.order_number, { ...fields, hold_renewed: true });
  } catch (err) {
    console.error(err);
    await updateOrder(order.order_number, { hold_renewed: true, ...(order.hold_status === 'active' ? {} : { hold_status: 'failed' }) });
    await email.alertOwner(order, `The damage hold could not be renewed before delivery: ${err.message}`, `renewfail-${order.order_number}`);
  }
}

exports.handler = async () => {
  await releaseStale().catch(console.error);
  const since = new Date(Date.now() - 400 * 86400000).toISOString();
  const orders = await db(`orders?status=eq.confirmed&created_at=gt.${encodeURIComponent(since)}`);
  for (let order of orders) {
    try {
      if (!order.email_sent || (order.totals.hold && order.hold_status === 'none')) order = await finalize(order.order_number);
      await renewHold(order);
    } catch (err) { console.error(order.order_number, err); }
  }
  return { statusCode: 200, body: 'ok' };
};
