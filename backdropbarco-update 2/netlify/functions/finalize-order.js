// Called by the checkout page right after the card payment succeeds.
const { UserError, authorizedOrder, post } = require('../lib/core');
const { finalize } = require('../lib/orders');

exports.handler = post(async ({ orderNumber, token }) => {
  await authorizedOrder(orderNumber, token);
  const order = await finalize(orderNumber);
  if (order.status !== 'confirmed') throw new UserError('Payment is not complete yet.', 409);
  return { orderNumber, emailSent: !!order.email_sent, hold: order.totals.hold, holdStatus: order.hold_status };
});
