// Order lifecycle: confirm after payment, place/renew the damage hold, release unpaid reservations.
const { stripe, db, getOrder, updateOrder, setBookings } = require('./core');
const email = require('./email');

async function placeHold(order, paymentMethod, key) {
  const pi = await stripe().paymentIntents.create({
    amount: order.totals.hold, currency: 'usd', customer: order.stripe_customer_id, payment_method: paymentMethod,
    payment_method_types: ['card'], capture_method: 'manual', confirm: true, off_session: true,
    description: `Damage hold — ${order.order_number}`,
    metadata: { order_number: order.order_number, type: 'damage_hold' },
    expand: ['latest_charge']
  }, { idempotencyKey: key });
  if (pi.status !== 'requires_capture') throw new Error(`Hold not authorized (${pi.status})`);
  const card = pi.latest_charge && pi.latest_charge.payment_method_details && pi.latest_charge.payment_method_details.card;
  const expires = card && card.capture_before ? card.capture_before * 1000 : Date.now() + 5 * 86400000;
  return { hold_intent_id: pi.id, hold_status: 'active', hold_expires_at: new Date(expires).toISOString() };
}

// Safe to call more than once (checkout page, Stripe webhook and the hourly job all use it)
async function finalize(orderNumber) {
  let order = await getOrder(orderNumber);
  if (!order || !['pending', 'confirmed'].includes(order.status)) return order;

  const payment = await stripe().paymentIntents.retrieve(order.payment_intent_id);
  if (payment.status !== 'succeeded') return order;

  if (order.status === 'pending') {
    await updateOrder(orderNumber, { status: 'confirmed' }, '&status=eq.pending');
    await setBookings(orderNumber, 'confirmed');
    order.status = 'confirmed';
  }

  if (order.totals.hold > 0 && order.hold_status === 'none') {
    let fields;
    try {
      fields = await placeHold(order, payment.payment_method, `hold-${orderNumber}`);
    } catch (err) {
      // The webhook and the checkout page can arrive together; let the first one finish the job
      if (err.type === 'StripeIdempotencyError' || err.code === 'idempotency_key_in_use') return getOrder(orderNumber);
      console.error('Damage hold failed:', err.message);
      fields = { hold_status: 'failed' };
      await email.alertOwner(order, `The damage hold could not be placed: ${err.message}. Contact the customer before delivery.`, `holdfail-${orderNumber}`).catch(console.error);
    }
    await updateOrder(orderNumber, fields);
    Object.assign(order, fields);
  }

  if (!order.email_sent) {
    try {
      await email.confirmation(order);
      await updateOrder(orderNumber, { email_sent: true });
      order.email_sent = true;
    } catch (err) {
      console.error('Confirmation email failed:', err.message); // the hourly job retries
    }
  }
  return order;
}

// Free the dates held by an unpaid order. If it turns out to be paid, confirm it instead.
async function release(order) {
  if (order.status !== 'pending') return;
  if (order.payment_intent_id) {
    try {
      await stripe().paymentIntents.cancel(order.payment_intent_id);
    } catch (err) {
      const pi = await stripe().paymentIntents.retrieve(order.payment_intent_id);
      if (pi.status === 'succeeded') return finalize(order.order_number);
      if (pi.status !== 'canceled') return; // still processing, try again later
    }
  }
  await updateOrder(order.order_number, { status: 'expired' }, '&status=eq.pending');
  await setBookings(order.order_number, 'cancelled');
}

async function releaseStale(minutes = 30) {
  const cutoff = new Date(Date.now() - minutes * 60000).toISOString();
  const stale = await db(`orders?status=eq.pending&created_at=lt.${encodeURIComponent(cutoff)}`);
  for (const order of stale) await release(order).catch(console.error);
}

// You refunded the whole rental payment in Stripe: treat the order as cancelled by you
async function cancelByRefund(paymentIntentId) {
  const order = (await db(`orders?payment_intent_id=eq.${encodeURIComponent(paymentIntentId)}`))[0];
  if (!order || order.status !== 'confirmed') return; // customer cancellations are already handled
  const notes = ['You refunded this order in full in Stripe, so it was cancelled and the dates are open again.'];
  if (order.hold_status === 'active') {
    try {
      await stripe().paymentIntents.cancel(order.hold_intent_id);
      await updateOrder(order.order_number, { hold_status: 'released' });
      notes.push('Damage hold released.');
    } catch (err) {
      console.error(err);
      notes.push(`Could not release the damage hold. Check ${order.hold_intent_id} in Stripe.`);
    }
  }
  await setBookings(order.order_number, 'cancelled');
  await updateOrder(order.order_number, { status: 'cancelled', refund_cents: order.totals.total });
  await email.cancellation({ ...order, totals: { ...order.totals, buy: 0 } }, order.totals.total, notes).catch(console.error);
}

module.exports = { finalize, placeHold, release, releaseStale, cancelByRefund };
