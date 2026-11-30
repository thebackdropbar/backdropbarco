const { authorizedOrder, post } = require('../lib/core');
const { refundFor } = require('../lib/refunds');

exports.handler = post(async ({ orderNumber, token }) => {
  const order = await authorizedOrder(orderNumber, token);
  const hasRentals = order.items.some(i => i.mode === 'rent');
  const refund = hasRentals ? refundFor(order) : null;
  return {
    orderNumber: order.order_number,
    status: order.status,
    items: order.items.map(({ title, variant, qty, mode, pickup, ret }) => ({ title, variant, qty, mode, pickup, ret })),
    total: order.totals.total,
    canCancel: hasRentals && ['confirmed', 'cancelling'].includes(order.status) && !refund.started,
    refund: refund && { percent: refund.percent, cents: refund.cents }
  };
});
