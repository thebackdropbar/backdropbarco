// The "business" side of the analytics page: money, wanted dates, backdrop performance, checkout trouble,
// abandoned carts, ad placements, new vs returning, mobile vs desktop. Pure functions: events, orders and ad spend in, numbers out.
const TZ = 'America/Los_Angeles';
const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const wdFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
const dayKey = d => { const p = Object.fromEntries(dayFmt.formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const normPath = p => { p = (p || '/').replace(/\/+$/, '') || '/'; return p === '/index.html' ? '/' : p; };
const dollars = cents => Math.round(cents) / 100;
const share = (a, b) => (b ? a / b : 0);

// Money the business actually kept from an order: before sales tax, minus refunds
const orderNet = o => Math.max(0, ((o.totals && o.totals.subtotal) || 0) + ((o.totals && o.totals.shipping) || 0) - (o.refund_cents ? Math.max(0, o.refund_cents - ((o.totals && o.totals.tax) || 0)) : 0));
const isLive = o => o && !['pending', 'expired', 'cancelled', 'canceled', 'failed'].includes(o.status);

function sessionize(rows) {
  const map = new Map();
  for (const r of rows.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at))) {
    let s = map.get(r.session_id);
    if (!s) map.set(r.session_id, s = { id: r.session_id, visitor: r.visitor_id, start: new Date(r.created_at), pages: [], src: null, ret: false, carts: [], orders: [], purchased: false, purchaseValue: 0, checkout: false });
    const p = normPath(r.path);
    if (r.type === 'pageview') {
      s.pages.push(p);
      if (p === '/checkout.html') s.checkout = true;
      if (!s.src) s.src = { source: r.source || 'direct', medium: r.medium || 'none', campaign: r.campaign || '', content: r.content || '', device: r.device || 'unknown', browser: r.browser || 'unknown' };
      if (r.data && r.data.ret) s.ret = true;
    } else if (r.type === 'event') {
      if (r.label === 'AddToCart') s.carts.push((r.data && r.data.n) || (r.data && r.data.id) || 'an item');
      if (r.label === 'Purchase') { s.purchased = true; s.purchaseValue += Number(r.value) || 0; if (r.data && r.data.oid) s.orders.push(r.data.oid); }
    }
  }
  return [...map.values()].filter(s => s.pages.length && s.src);
}

function business({ rows, orders = [], spend = [], days = 30, now = new Date(), titles = {}, types = {}, since: rangeStart = null, until = Infinity, dayEnd = null }) {
  const since = rangeStart != null ? rangeStart : now - days * 86400000;
  const sessions = sessionize(rows);
  const liveOrders = orders.filter(o => isLive(o) && new Date(o.created_at) >= since && new Date(o.created_at) <= until);
  const orderByNo = new Map(orders.map(o => [o.order_number, o]));
  const rentals = o => (o.items || []).filter(i => i.mode === 'rent');

  // ---- Money
  const revenueCents = liveOrders.reduce((a, o) => a + orderNet(o), 0);
  const spendList = spend.filter(x => new Date(x.day + 'T12:00:00Z') >= since - 86400000 && new Date(x.day + 'T12:00:00Z') <= until).sort((a, b) => (a.day < b.day ? 1 : -1));
  const spendTotal = spendList.reduce((a, x) => a + Number(x.amount || 0), 0);
  const paid = s => s.src.medium === 'paid_social' || s.src.medium === 'cpc' || s.src.medium === 'paid';
  const paidSessions = sessions.filter(paid);
  // Revenue of a session = the real order totals when the order number is known, otherwise what the site reported at purchase
  const sessionRevenue = s => s.orders.length ? s.orders.reduce((a, no) => a + (orderByNo.get(no) && isLive(orderByNo.get(no)) ? orderNet(orderByNo.get(no)) / 100 : 0), 0) : s.purchaseValue;
  const adBookings = paidSessions.filter(s => s.purchased).length;
  const adRevenue = paidSessions.reduce((a, s) => a + (s.purchased ? sessionRevenue(s) : 0), 0);
  const perDay = {};
  for (let i = days - 1; i >= 0; i--) perDay[dayKey(new Date((dayEnd || now) - i * 86400000))] = { day: dayKey(new Date((dayEnd || now) - i * 86400000)), revenue: 0, bookings: 0 };
  for (const o of liveOrders) { const k = dayKey(new Date(o.created_at)); if (perDay[k]) { perDay[k].revenue += orderNet(o) / 100; perDay[k].bookings++; } }
  const money = {
    revenue: dollars(revenueCents), bookings: liveOrders.length, avgBooking: liveOrders.length ? dollars(revenueCents / liveOrders.length) : 0,
    spend: Math.round(spendTotal * 100) / 100, adBookings, adRevenue: Math.round(adRevenue * 100) / 100,
    costPerBooking: adBookings ? Math.round(spendTotal / adBookings * 100) / 100 : null,
    costPerVisit: paidSessions.length && spendTotal ? Math.round(spendTotal / paidSessions.length * 100) / 100 : null,
    returnOnSpend: spendTotal && adRevenue ? Math.round(adRevenue / spendTotal * 100) / 100 : null,
    daily: Object.values(perDay), spendEntries: spendList.slice(0, 30)
  };

  // Revenue per ad
  const adMap = {};
  for (const s of sessions) {
    if (!(s.src.campaign || s.src.content)) continue;
    const key = `${s.src.campaign || '(no campaign)'} | ${s.src.content || '(no ad)'}`;
    const o = adMap[key] = adMap[key] || { name: key, sessions: 0, carts: 0, bookings: 0, revenue: 0 };
    o.sessions++; if (s.carts.length) o.carts++; if (s.purchased) { o.bookings++; o.revenue += sessionRevenue(s); }
  }
  const adRevenueTable = Object.values(adMap).map(o => ({ ...o, revenue: Math.round(o.revenue * 100) / 100 })).sort((a, b) => b.revenue - a.revenue || b.sessions - a.sessions).slice(0, 12);

  // ---- Pickups and deliveries in the next 7 days (from every live order, not just this period)
  const upcoming = [];
  for (const o of orders.filter(isLive)) for (const i of rentals(o)) {
    const t = new Date(i.from).getTime();
    if (t >= now - 12 * 3600000 && t <= now.getTime() + 7 * 86400000) upcoming.push({ t, when: i.pickup || new Date(t).toISOString(), title: i.title || i.productId, qty: Number(i.qty) || 1, order: o.order_number });
  }
  upcoming.sort((a, b) => a.t - b.t);

  // ---- Dates people ask for (and the ones that were taken)
  const dates = {};
  const upcomingFrom = dayKey(now);
  for (const r of rows) {
    if (r.type !== 'event' || r.label !== 'DateCheck' || !r.data) continue;
    const d = new Date(r.data.f); if (isNaN(d)) continue;
    const k = dayKey(d);
    const o = dates[k] = dates[k] || { day: k, weekday: wdFmt.format(d), visitors: new Set(), taken: new Set(), booked: 0 };
    o.visitors.add(r.visitor_id); if (!r.data.a) o.taken.add(r.visitor_id);
  }
  for (const o of liveOrders) for (const i of rentals(o)) { const d = new Date(i.from); if (isNaN(d)) continue; const k = dayKey(d); if (dates[k]) dates[k].booked++; else dates[k] = { day: k, weekday: wdFmt.format(d), visitors: new Set(), taken: new Set(), booked: 1 }; }
  const wantedDates = Object.values(dates).map(o => ({ day: o.day, weekday: o.weekday, people: o.visitors.size, turnedAway: o.taken.size, booked: o.booked, upcoming: o.day >= upcomingFrom }))
    .sort((a, b) => b.people - a.people || b.booked - a.booked).slice(0, 12);
  const wdTotals = {};
  for (const o of Object.values(dates)) { wdTotals[o.weekday] = (wdTotals[o.weekday] || 0) + o.visitors.size + o.booked; }
  const weekdayDemand = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => ({ day: d, count: wdTotals[d] || 0 }));

  // ---- Backdrop performance: views > carts > bookings
  const perProduct = {};
  const slot = id => perProduct[id] = perProduct[id] || { id, name: titles[id] || id, views: new Set(), carts: 0, booked: 0 };
  for (const r of rows) {
    if (r.type === 'pageview' && normPath(r.path) === '/product.html' && r.label) slot(r.label).views.add(r.visitor_id);
    if (r.type === 'event' && r.label === 'AddToCart' && r.data && r.data.id) slot(r.data.id).carts++;
  }
  for (const o of liveOrders) for (const i of rentals(o)) slot(i.productId).booked += Number(i.qty) || 1;
  const products = Object.values(perProduct).map(o => ({ name: o.name, views: o.views.size, carts: o.carts, booked: o.booked, bookRate: share(o.booked, o.views.size) }))
    .filter(o => o.views || o.carts || o.booked).sort((a, b) => b.booked - a.booked || b.carts - a.carts || b.views - a.views).slice(0, 15);

  // ---- Neon sign add-on
  const withWall = liveOrders.filter(o => rentals(o).some(i => (types[i.productId] || 'backdrop') !== 'neon'));
  const withNeon = withWall.filter(o => rentals(o).some(i => types[i.productId] === 'neon'));
  const signs = {};
  for (const o of liveOrders) for (const i of rentals(o)) if (types[i.productId] === 'neon') signs[i.title || i.productId] = (signs[i.title || i.productId] || 0) + (Number(i.qty) || 1);
  const neon = { bookingsWithWall: withWall.length, withNeon: withNeon.length, rate: share(withNeon.length, withWall.length), signs: Object.entries(signs).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count) };

  // ---- Checkout trouble
  const errs = {}, zips = {};
  let zipIn = 0, taken = 0, checks = 0;
  for (const r of rows) {
    if (r.type !== 'event' || !r.data) continue;
    if (r.label === 'SiteError') { const key = `${r.data.fn}${r.data.m ? ': ' + r.data.m : ''}`; const o = errs[key] = errs[key] || { name: key, count: 0, visitors: new Set() }; o.count++; o.visitors.add(r.visitor_id); }
    else if (r.label === 'ZipOutOfArea') { const o = zips[r.data.z] = zips[r.data.z] || { zip: r.data.z, count: 0, visitors: new Set() }; o.count++; o.visitors.add(r.visitor_id); }
    else if (r.label === 'DateCheck') { checks++; if (!r.data.a) taken++; }
  }
  for (const r of rows) if (r.type === 'event' && r.label === 'ZipInArea') zipIn++;
  const trouble = {
    errors: Object.values(errs).map(o => ({ name: o.name, count: o.count, people: o.visitors.size })).sort((a, b) => b.count - a.count).slice(0, 10),
    outOfArea: Object.values(zips).map(o => ({ zip: o.zip, count: o.count, people: o.visitors.size })).sort((a, b) => b.people - a.people).slice(0, 10),
    zipInArea: zipIn, dateChecks: checks, dateTaken: taken
  };

  // ---- Abandoned carts: added something, never booked (this visitor never booked in the period either)
  const bookedVisitors = new Set(sessions.filter(s => s.purchased).map(s => s.visitor));
  const abandoned = sessions.filter(s => s.carts.length && !s.purchased && !bookedVisitors.has(s.visitor))
    .sort((a, b) => b.start - a.start).slice(0, 15)
    .map(s => ({ when: s.start.toISOString(), items: [...new Set(s.carts)], reachedCheckout: s.checkout, device: s.src.device, source: `${s.src.source} / ${s.src.medium}` }));
  const abandonedCount = sessions.filter(s => s.carts.length && !s.purchased && !bookedVisitors.has(s.visitor)).length;

  // ---- Instagram vs Facebook (in-app browsers tell us where a paid or social visit came from)
  const place = s => {
    if (!(paid(s) || /facebook|instagram|^fb$|^ig$/i.test(s.src.source))) return null;
    if (s.src.browser === 'Instagram app') return 'Instagram app';
    if (s.src.browser === 'Facebook app') return 'Facebook app';
    return /instagram/i.test(s.src.source) ? 'Instagram (in a browser)' : 'Facebook / other (in a browser)';
  };
  const placements = {};
  for (const s of sessions) { const p = place(s); if (!p) continue; const o = placements[p] = placements[p] || { name: p, sessions: 0, carts: 0, checkout: 0, bookings: 0 }; o.sessions++; if (s.carts.length) o.carts++; if (s.checkout) o.checkout++; if (s.purchased) o.bookings++; }

  // ---- New vs returning, mobile vs desktop
  const group = (keyFn, order) => {
    const m = {};
    for (const s of sessions) { const k = keyFn(s); const o = m[k] = m[k] || { name: k, sessions: 0, carts: 0, checkout: 0, bookings: 0 }; o.sessions++; if (s.carts.length) o.carts++; if (s.checkout) o.checkout++; if (s.purchased) o.bookings++; }
    return Object.values(m).map(o => ({ ...o, rate: share(o.bookings, o.sessions) })).sort((a, b) => (order ? order.indexOf(a.name) - order.indexOf(b.name) : b.sessions - a.sessions));
  };

  return {
    money, upcoming: upcoming.slice(0, 15), adRevenue: adRevenueTable, wantedDates, weekdayDemand, products, neon, trouble,
    abandoned: { total: abandonedCount, recent: abandoned },
    placements: Object.values(placements).sort((a, b) => b.sessions - a.sessions),
    newVsReturning: group(s => (s.ret ? 'Came back' : 'First visit'), ['First visit', 'Came back']),
    deviceConversion: group(s => ({ mobile: 'Phone', tablet: 'Tablet', desktop: 'Computer' }[s.src.device] || 'Other'), ['Phone', 'Computer', 'Tablet', 'Other'])
  };
}
module.exports = { business, orderNet, isLive };
