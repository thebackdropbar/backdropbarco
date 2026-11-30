// Cancels a reservation: refunds per policy, releases the damage hold, frees the dates, emails both sides.
const { UserError, stripe, getOrder, updateOrder, setBookings, authorizedOrder, post } = require('../lib/core');
const { refundFor } = require('../lib/refunds');
const email = require('../lib/email');

exports.handler = post(async ({ orderNumber, token }) => {
  let order = await authorizedOrder(orderNumber, token);
  if (order.status === 'cancelled') return { refundCents: order.refund_cents || 0, emailSent: true, alreadyCancelled: true };
  if (!['confirmed', 'cancelling'].includes(order.status)) throw new UserError('This order cannot be cancelled online. Please email info@backdropbarco.com.');
  if (!order.items.some(i => i.mode === 'rent')) throw new UserError('Please email info@backdropbarco.com about purchased items.');

  if (order.status === 'confirmed') {
    const refund = refundFor(order);
    if (refund.started) throw new UserError('This rental has already started. Please email info@backdropbarco.com.');
    // Lock in the amount now, so a retry later cannot change it
    await updateOrder(orderNumber, { status: 'cancelling', refund_cents: refund.cents }, '&status=eq.confirmed');
    order = await getOrder(orderNumber);
  }

  if (order.refund_cents > 0) {
    const existing = await stripe().refunds.list({ payment_intent: order.payment_intent_id, limit: 100 });
    const done = existing.data.some(r => r.metadata && r.metadata.reason === 'cancellation' && !['failed', 'canceled'].includes(r.status));
    if (!done) {
      await stripe().refunds.create(
        { payment_intent: order.payment_intent_id, amount: order.refund_cents, metadata: { order_number: orderNumber, reason: 'cancellation' } },
        { idempotencyKey: `refund-${orderNumber}` });
    }
  }

  const notes = [`Refund issued automatically: $${((order.refund_cents || 0) / 100).toFixed(2)}.`];
  if (order.totals.buy) notes.push('This order includes purchased items. Those were NOT refunded; please follow up.');
  if (order.hold_status === 'active') {
    try {
      await stripe().paymentIntents.cancel(order.hold_intent_id);
      await updateOrder(orderNumber, { hold_status: 'released' });
      notes.push('Damage hold released.');
    } catch (err) {
      console.error(err);
      notes.push(`Could not release the damage hold automatically. Check ${order.hold_intent_id} in Stripe.`);
    }
  }

  await setBookings(orderNumber, 'cancelled');
  await updateOrder(orderNumber, { status: 'cancelled' });

  let emailSent = true;
  try { await email.cancellation(order, order.refund_cents || 0, notes); }
  catch (err) { console.error(err); emailSent = false; }

  return { refundCents: order.refund_cents || 0, emailSent };
});
