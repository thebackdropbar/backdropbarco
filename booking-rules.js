// Pricing and date rules shared by the website and the server, so both always agree.
(function (root) {
  // Selling switch. false = the Buy button shows "Coming soon" and purchases are refused. true = selling is on.
  const SALES_OPEN = false;
  const SHIPPING_CENTS = 10000; // purchases delivered outside the Bay Area
  const TURNAROUND_MS = 24 * 3600000; // time needed between two rentals of the same item
  const MAX_MONTHS_AHEAD = 12;
  const SHIP_NOTICE = 'Purchased items: shipment takes up to 15 weeks.'; // change the lead time here
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  // First date a customer can book on the website. The notices disappear by themselves on this day.
  const OPENS_ON = 'January 20, 2027';
  const OPEN_NOTICE = `Now booking for ${OPENS_ON} onward. Earlier dates are unavailable.`;

  // Change this date whenever you change the wording of rental-agreement.html. Each order records it.
  const AGREEMENT_VERSION = '2026-11-30';

  // "December 10, 2026 at 10:00 AM" (always Pacific time) -> parts
  function parts(display) {
    const m = String(display || '').match(/^(\w+) (\d{1,2}), (\d{4}) at (\d{1,2}):(\d{2}) (AM|PM)$/);
    if (!m || MONTHS.indexOf(m[1]) < 0) return null;
    let h = Number(m[4]) % 12;
    if (m[6] === 'PM') h += 12;
    return { y: Number(m[3]), m: MONTHS.indexOf(m[1]), d: Number(m[2]), h, min: Number(m[5]) };
  }

  // Pacific wall-clock time -> real instant, whatever timezone the visitor is in
  function toDate(display) {
    const p = parts(display);
    if (!p) return null;
    const wanted = Date.UTC(p.y, p.m, p.d, p.h, p.min);
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    let t = wanted;
    for (let i = 0; i < 2; i++) {
      const o = {};
      fmt.formatToParts(new Date(t)).forEach(x => { o[x.type] = Number(x.value); });
      t += wanted - Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute);
    }
    return new Date(t);
  }

  const opensAt = () => toDate(`${OPENS_ON} at 12:00 AM`);
  const beforeOpening = instant => instant < opensAt();
  // Same test for a calendar square (year, month 0-11, day)
  const dayBeforeOpening = (y, m, d) => {
    const o = parts(`${OPENS_ON} at 12:00 AM`);
    return Date.UTC(y, m, d) < Date.UTC(o.y, o.m, o.d);
  };

  // Calendar days between the two dates; same-day counts as 1
  function rentalDays(pickup, ret) {
    const a = parts(pickup), b = parts(ret);
    if (!a || !b) return 1;
    return Math.max(1, Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / 86400000));
  }

  function durationLabel(pickup, ret) {
    const a = parts(pickup), b = parts(ret);
    if (!a || !b) return '';
    if (a.y === b.y && a.m === b.m && a.d === b.d) return 'Same-day rental';
    const n = rentalDays(pickup, ret);
    return `Rental duration: ${n} day${n > 1 ? 's' : ''}`;
  }

  // Latest delivery date that can be booked
  function latestPickup() {
    const d = new Date();
    d.setMonth(d.getMonth() + MAX_MONTHS_AHEAD);
    return d;
  }

  // Do two rentals of one item clash, counting the turnaround time between them?
  const clashes = (from1, to1, from2, to2) =>
    new Date(from1) - 0 < new Date(to2) - 0 + TURNAROUND_MS && new Date(from2) - 0 < new Date(to1) - 0 + TURNAROUND_MS;

  // Every rented neon sign must fall within the dates of a rented wall
  function neonDatesOk(items, products) {
    const day = d => { const p = parts(d); return p ? Date.UTC(p.y, p.m, p.d) : NaN; };
    const rentals = items.filter(i => !isBuy(i));
    const isNeon = i => (products[i.productId] || {}).type === 'neon';
    return rentals.filter(isNeon).every(n => rentals.some(w => !isNeon(w) && day(w.pickup) <= day(n.pickup) && day(w.ret) >= day(n.ret)));
  }

  const isBuy = item => item.purchaseType === 'buy' || item.mode === 'buy';
  const inventory = product => (product && product.inventory) || 1;
  const normalizeZip = zip => { const m = String(zip || '').trim().match(/^(\d{5})(-?\d{4})?$/); return m ? m[1] : ''; };

  // All money in cents. Prices always come from the catalogue, never from the cart.
  // rates = { rent, buy } as decimals for the delivery addresses; tax is null until they are known
  function quote(items, products, validZips, purchaseZip, rates) {
    let rent = 0, taxableRent = 0, buy = 0, hold = 0;
    const lines = items.map(item => {
      const p = products[item.productId];
      if (!p) throw new Error('An item in your cart is no longer available. Please remove it and add it again.');
      const buying = isBuy(item);
      const qty = Number(item.qty);
      const unit = Math.round((buying ? p.buyPrice : p.price) * 100);
      const days = buying ? 1 : rentalDays(item.pickup, item.ret);
      const cents = unit * qty * days;
      if (buying) buy += cents; else { rent += cents; if (p.rentTaxed !== false) taxableRent += cents; hold += Math.round(p.damageHold * 100) * qty; }
      return { unit, qty, days, cents, buying };
    });
    const subtotal = rent + buy;
    const rentTax = rates ? Math.round(taxableRent * rates.rent) : null;
    const tax = rates ? rentTax + Math.round(buy * rates.buy) : null;
    const zip = normalizeZip(purchaseZip);
    const shipping = buy > 0 && zip && !validZips.has(zip) ? SHIPPING_CENTS : 0;
    return { lines, rent, buy, subtotal, rentTax, tax, shipping, total: subtotal + (tax || 0) + shipping, hold };
  }

  const api = { AGREEMENT_VERSION, OPENS_ON, OPEN_NOTICE, beforeOpening, dayBeforeOpening, SALES_OPEN, SHIP_NOTICE, MONTHS, TURNAROUND_MS, MAX_MONTHS_AHEAD, latestPickup, clashes, neonDatesOk, parts, toDate, rentalDays, durationLabel, isBuy, inventory, normalizeZip, quote };
  if (typeof module !== 'undefined') module.exports = api; else root.Rules = api;

  // Anything marked data-selling-only shows only while selling is switched on
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
    if (SALES_OPEN) document.querySelectorAll('[data-selling-only]').forEach(el => { el.style.display = ''; });
  });

  // Fill in every <div class="open-notice"> until the opening date
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
    if (!beforeOpening(new Date())) return;
    document.querySelectorAll('.open-notice').forEach(el => {
      el.textContent = OPEN_NOTICE;
      el.style.cssText = 'background:#f1e4d6;color:#3a2e28;border:1px solid #c9b49a;border-radius:8px;padding:10px 14px;margin:0 0 12px;text-align:center;font:400 0.75rem/1.6 Jost,sans-serif;letter-spacing:0.04em;';
      if (el.dataset.banner !== undefined) el.style.cssText += 'margin:0;border-radius:0;border-width:1px 0;';
      el.hidden = false;
    });
  });
})(this);
