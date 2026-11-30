const { Rules } = require('./core');

const firstPickup = order => Math.min(...order.items.filter(i => i.mode === 'rent').map(i => new Date(i.from).getTime()));

// 10+ days: 100%. 2–10 days: 50%. Within 48 hours: nothing. Applies to the rental portion and its tax.
function refundFor(order, at = Date.now()) {
  const hours = (firstPickup(order) - at) / 3600000;
  const percent = hours >= 240 ? 100 : hours >= 48 ? 50 : 0;
  const rental = order.totals.rent + Math.round(order.totals.rent * Rules.TAX_RATE);
  return { percent, cents: Math.min(order.totals.total, Math.round(rental * percent / 100)), started: hours <= 0 };
}

module.exports = { firstPickup, refundFor };
