const { PRODUCTS, Rules, UserError, db, q, post } = require('../lib/core');

exports.handler = post(async ({ product_id, pickup_datetime, return_datetime, qty_requested }) => {
  const product = PRODUCTS[product_id];
  if (!product) throw new UserError('Unknown product.');
  const from = new Date(pickup_datetime), to = new Date(return_datetime);
  if (isNaN(from) || isNaN(to) || to <= from) throw new UserError('Please choose valid dates.');

  const bookings = await db(`bookings?product_id=eq.${q(product_id)}&status=in.(pending,confirmed)&return_datetime=gt.${q(new Date(Date.now() - Rules.TURNAROUND_MS).toISOString())}&select=pickup_datetime,return_datetime`);
  const overlapping = bookings.filter(b => Rules.clashes(b.pickup_datetime, b.return_datetime, from, to));
  const stock = Rules.inventory(product);
  const remaining = Math.max(0, stock - overlapping.length);

  return {
    available: (Number(qty_requested) || 1) <= remaining,
    remaining,
    // Calendar crosses out dates only when there is a single unit of the item
    bookedRanges: stock === 1 ? bookings.map(b => ({ pickup: b.pickup_datetime, return: b.return_datetime })) : []
  };
});
