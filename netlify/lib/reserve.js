// Used by website checkout and by phone bookings, so both follow the same no-double-booking rules.
const { PRODUCTS, Rules, UserError, db, q } = require('./core');

// One row per physical unit. The database refuses overlapping rows, so two buyers cannot get the same unit.
async function reserve(orderNumber, email, items, status = 'pending') {
  const rows = [];
  for (const item of items.filter(i => i.mode === 'rent')) {
    const taken = await db(`bookings?product_id=eq.${q(item.productId)}&status=in.(pending,confirmed)&select=unit,pickup_datetime,return_datetime`);
    const clash = b => Rules.clashes(b.pickup_datetime, b.return_datetime, item.from, item.to);
    const used = new Set(taken.filter(clash).map(b => b.unit));
    rows.filter(r => r.product_id === item.productId && clash(r)).forEach(r => used.add(r.unit));
    let unit = 1;
    for (let n = 0; n < item.qty; n++) {
      while (used.has(unit)) unit++;
      if (unit > Rules.inventory(PRODUCTS[item.productId])) throw new UserError(`Sorry, ${item.title} is already booked for those dates.`, 409);
      used.add(unit);
      rows.push({ product_id: item.productId, unit, order_number: orderNumber, pickup_datetime: item.from, return_datetime: item.to, customer_email: email, status });
    }
  }
  if (!rows.length) return;
  try {
    await db('bookings', { method: 'POST', body: rows });
  } catch (err) {
    if (err.conflict) throw new UserError('Sorry, one of your items was just booked for those dates.', 409);
    throw err;
  }
}

module.exports = { reserve };
