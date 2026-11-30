// Pricing and date rules shared by the website and the server, so both always agree.
(function (root) {
  const TAX_RATE = 0.09875;
  const SHIPPING_CENTS = 10000; // purchases delivered outside the Bay Area
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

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

  const isBuy = item => item.purchaseType === 'buy' || item.mode === 'buy';
  const inventory = product => (product && product.inventory) || 1;
  const normalizeZip = zip => { const m = String(zip || '').trim().match(/^(\d{5})(-?\d{4})?$/); return m ? m[1] : ''; };

  // All money in cents. Prices always come from the catalogue, never from the cart.
  function quote(items, products, validZips, purchaseZip) {
    let rent = 0, buy = 0, hold = 0;
    const lines = items.map(item => {
      const p = products[item.productId];
      if (!p) throw new Error('An item in your cart is no longer available. Please remove it and add it again.');
      const buying = isBuy(item);
      const qty = Number(item.qty);
      const unit = Math.round((buying ? p.buyPrice : p.price) * 100);
      const days = buying ? 1 : rentalDays(item.pickup, item.ret);
      const cents = unit * qty * days;
      if (buying) buy += cents; else { rent += cents; hold += Math.round(p.damageHold * 100) * qty; }
      return { unit, qty, days, cents, buying };
    });
    const subtotal = rent + buy;
    const tax = Math.round(subtotal * TAX_RATE);
    const zip = normalizeZip(purchaseZip);
    const shipping = buy > 0 && zip && !validZips.has(zip) ? SHIPPING_CENTS : 0;
    return { lines, rent, buy, subtotal, tax, shipping, total: subtotal + tax + shipping, hold };
  }

  const api = { TAX_RATE, MONTHS, parts, toDate, rentalDays, durationLabel, isBuy, inventory, normalizeZip, quote };
  if (typeof module !== 'undefined') module.exports = api; else root.Rules = api;
})(this);
