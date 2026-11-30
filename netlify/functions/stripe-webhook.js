// Stripe calls this after a payment, so orders are confirmed even if the customer closes the tab.
const { stripe } = require('../lib/core');
const { finalize, cancelByRefund } = require('../lib/orders');

exports.handler = async event => {
  let message;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
    message = stripe().webhooks.constructEvent(raw, event.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return { statusCode: 400, body: 'Invalid signature' };
  }
  try {
    const pi = message.data.object;
    if (message.type === 'payment_intent.succeeded' && pi.metadata.type === 'rental_payment') {
      await finalize(pi.metadata.order_number);
    }
    // charge.refunded: "refunded" is true only when the whole amount has been returned
    if (message.type === 'charge.refunded' && pi.refunded && pi.payment_intent) {
      await cancelByRefund(pi.payment_intent);
    }
    return { statusCode: 200, body: 'ok' };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, body: 'retry' }; // Stripe will try again
  }
};
