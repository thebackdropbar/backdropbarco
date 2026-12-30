// The "story" side of the analytics page. Turns raw events into answers to six questions:
//   1. who visited and when, and what they did   2. what they clicked   3. where they left and why
//   4. which dates and items they want            5. what brought them    6. where they are and what they use
// Pure functions: events and orders in, plain numbers and sentences out.
const TZ = 'America/Los_Angeles';
const mk = o => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o });
const dayFmt = mk({ year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = mk({ hour: 'numeric', hourCycle: 'h23' });
const wdFmt = mk({ weekday: 'short' });
const monFmt = mk({ month: 'short', year: 'numeric' });
const prettyFmt = mk({ weekday: 'short', month: 'short', day: 'numeric' });
const dayKey = d => { const p = Object.fromEntries(dayFmt.formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const hourOf = d => Number(hourFmt.format(d)) % 24;
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WD_LONG = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
const hourLabel = h => (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? 'am' : 'pm');
const pct = n => Math.round(n * 100) + '%';
const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : (many || one + 's')}`;

const normPath = p => { p = (p || '/').replace(/\/+$/, '') || '/'; return p === '/index.html' ? '/' : p; };
const PAGES = { '/': 'Home page', '/product.html': 'Backdrop page', '/cart.html': 'Cart', '/checkout.html': 'Checkout', '/privacy-policy.html': 'Privacy policy', '/rental-agreement.html': 'Rental agreement', '/manage.html': 'Manage booking' };
const pageName = p => PAGES[p] || p;

// A date check made when a product page opens (to cross off booked days) is not a visitor choosing a date: it asks about "now" to two years out.
const isProbe = d => !d || !d.f || !d.t || (new Date(d.t) - new Date(d.f)) > 45 * 86400000 || isNaN(new Date(d.f));

// Plain-English names for the buttons and links people click
function friendlyName(n) {
  const t = String(n || '').trim(), l = t.toLowerCase();
  if (/^instagram/.test(l)) return 'Instagram link';
  if (/^text us/.test(l) || l === 'sms link') return 'Text us button';
  if (l === 'tel link' || /^call us/.test(l)) return 'Call us (phone number)';
  if (l === 'mailto link' || /^email us/.test(l)) return 'Email address link';
  if (l === '+') return 'Plus button (more quantity)';
  if (l === '-' || l === '\u2212' || l === '\u2013') return 'Minus button (less quantity)';
  if (l === 'confirm') return 'Confirm pickup / delivery time';
  if (l === 'addtocartbtn') return 'Add to cart';
  if (l === '/') return 'Unnamed link (no text)';
  if (/^[a-z]+[A-Z]/.test(t) && !/\s/.test(t)) return t.replace(/([A-Z])/g, ' $1').replace(/\bbtn\b/i, 'button').trim().replace(/^./, c => c.toUpperCase());
  const clean = t.replace(/\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}/g, '').replace(/\s+/g, ' ').trim() || t;
  return clean === clean.toUpperCase() ? clean.charAt(0) + clean.slice(1).toLowerCase() : clean;
}
const isContactClick = (label, href) => /^(tel|mailto|sms)/i.test(href || '') || /instagram\.com/i.test(href || '') || ['Instagram link', 'Text us button', 'Call us (phone number)', 'Email address link'].includes(friendlyName(label));

// What brought the visit, in words
const cap = s => String(s || '').replace(/^./, c => c.toUpperCase());
function channel(source, medium) {
  const s = String(source || 'direct').toLowerCase(), m = String(medium || 'none').toLowerCase();
  const meta = /facebook|instagram|^fb$|^ig$|meta/.test(s);
  if (['paid_social', 'cpc', 'paid', 'ppc'].includes(m)) return meta ? 'Facebook / Instagram ad' : 'Paid ad: ' + s;
  if (m === 'organic') return 'Search: ' + cap(s);
  if (m === 'social') return (/instagram/.test(s) ? 'Instagram' : /facebook/.test(s) ? 'Facebook' : cap(s)) + ' (not an ad)';
  if (m === 'referral') return 'Link from ' + s;
  if (m === 'email') return 'Email';
  if (s === 'direct') return 'Direct (typed in, saved link or text)';
  return cap(s) + (m && m !== 'none' ? ' / ' + m : '');
}
const DEVICE = { mobile: 'Phone', tablet: 'Tablet', desktop: 'Computer' };

// How a visit ended. "good" endings are not leaks.
const OUTCOMES = {
  booked: { label: 'Booked', good: true },
  contact: { label: 'Reached out to you (call, text, email or Instagram)', good: true },
  error: { label: 'Hit an error', short: 'hit an error' },
  checkout: { label: 'Left at checkout', short: 'left at checkout' },
  cart: { label: 'Left with items in the cart', short: 'left with items in the cart' },
  taken: { label: 'The date was already taken', short: 'date already taken' },
  zipout: { label: 'Typed a ZIP outside the delivery area', short: 'ZIP outside delivery area' },
  datefree: { label: 'Found a free date but did not add to the cart', short: 'found a date, no cart' },
  product: { label: 'Looked at a backdrop and left', short: 'looked at a backdrop, left' },
  browsed: { label: 'Browsed the site and left', short: 'browsed and left' },
  bounce: { label: 'Left right away (under 10 seconds, no clicks)', short: 'left within seconds' }
};
const LEAK_ORDER = ['error', 'checkout', 'cart', 'taken', 'zipout', 'datefree', 'product', 'browsed', 'bounce'];

// One entry per visit: who, when, what they did, and how it ended
function buildSessions(rows, { titles = {}, orderByNo = new Map() } = {}) {
  const map = new Map();
  const sorted = rows.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  for (const r of sorted) {
    const t = new Date(r.created_at).getTime();
    let s = map.get(r.session_id);
    if (!s) map.set(r.session_id, s = { id: r.session_id, visitor: r.visitor_id, t0: t, steps: [], pages: [], secs: 0, clicks: 0, ret: false, src: null, level: 0, blocker: null, contact: false, purchased: false, revenue: 0, carts: [], checks: [], looked: new Set(), orders: [] });
    const off = Math.max(0, Math.round((t - s.t0) / 1000));
    const step = (kind, text) => { if (s.steps.length < 60) s.steps.push([off, kind, text]); };
    const rise = (lvl) => { if (lvl > s.level) { s.level = lvl; if (s.blocker && lvl > s.blocker.level) s.blocker = null; } };
    const block = (code, detail) => { s.blocker = { code, level: s.level, detail }; };
    const p = normPath(r.path);
    if (r.type === 'pageview') {
      const product = p === '/product.html' && r.label ? (titles[r.label] || r.label) : null;
      s.pages.push(product ? 'Backdrop: ' + product : pageName(p));
      if (product) s.looked.add(r.label);
      if (!s.src) s.src = { source: r.source || 'direct', medium: r.medium || 'none', campaign: r.campaign || '', content: r.content || '', device: r.device || 'unknown', browser: r.browser || 'unknown', country: r.country, region: r.region, city: r.city };
      if (r.data && r.data.ret) s.ret = true;
      step('p', product ? 'Looked at ' + product : 'Opened the ' + pageName(p).toLowerCase());
      if (product) rise(1); else if (p === '/cart.html') rise(3); else if (p === '/checkout.html') rise(4);
    } else if (r.type === 'engage') s.secs += Math.min(Number(r.value) || 0, 1800);
    else if (r.type === 'click' && r.label) {
      s.clicks++;
      const name = friendlyName(r.label);
      if (isContactClick(r.label, r.data && r.data.href)) { s.contact = true; step('k', 'Tapped: ' + name); }
      else step('c', 'Clicked: ' + name);
    } else if (r.type === 'event') {
      const d = r.data || {};
      if (r.label === 'AddToCart') { const nm = d.n || titles[d.id] || d.id || 'an item'; s.carts.push(nm); step('a', 'Added to cart: ' + nm); rise(3); }
      else if (r.label === 'DateCheck') {
        if (isProbe(d)) continue;
        const nm = titles[d.p] || d.p || 'a backdrop', when = prettyFmt.format(new Date(d.f));
        s.checks.push({ f: d.f, a: d.a ? 1 : 0, p: d.p });
        if (d.a) { step('d', `Checked ${when} for ${nm}: free`); rise(2); } else { step('x', `Checked ${when} for ${nm}: already taken`); block('taken', `${when}, ${nm}`); }
      } else if (r.label === 'SiteError') { const msg = String(d.m || '').trim(); step('e', 'Error: ' + (msg || String(d.fn || 'something failed').replace(/-/g, ' '))); block('error', msg || String(d.fn || '').replace(/-/g, ' ')); }
      else if (r.label === 'ZipOutOfArea') { step('z', 'Typed ZIP ' + d.z + ': outside the delivery area'); block('zipout', d.z); }
      else if (r.label === 'ZipInArea') step('z', 'Typed ZIP ' + d.z + ': inside the delivery area');
      else if (r.label === 'Purchase') { s.purchased = true; s.revenue += Number(r.value) || 0; if (d.oid) s.orders.push(d.oid); step('b', 'Booked' + (Number(r.value) ? ' ($' + Math.round(Number(r.value)) + ')' : '')); }
    }
  }
  const out = [];
  for (const s of map.values()) {
    if (!s.pages.length || !s.src) continue;
    const engaged = s.secs >= 10 || s.pages.length >= 2 || s.clicks > 0;
    let code, detail = '';
    if (s.purchased) code = 'booked';
    else if (s.contact) code = 'contact';
    else if (s.blocker) { code = s.blocker.code; detail = s.blocker.detail || ''; }
    else code = ({ 4: 'checkout', 3: 'cart', 2: 'datefree', 1: 'product' })[s.level] || (engaged ? 'browsed' : 'bounce');
    const start = new Date(s.t0);
    const place = [s.src.city, s.src.country === 'US' || !s.src.country ? s.src.region : s.src.country].filter(Boolean).join(', ');
    out.push({
      id: s.id, visitor: s.visitor, t: s.t0, day: dayKey(start), hour: hourOf(start), wd: wdFmt.format(start),
      who: 'Visitor ' + String(s.visitor).slice(-4).toUpperCase(), ret: s.ret, place: place || 'Unknown place',
      device: DEVICE[s.src.device] || 'Other', browser: s.src.browser, channel: channel(s.src.source, s.src.medium),
      source: s.src.source, medium: s.src.medium, campaign: s.src.campaign, ad: s.src.content,
      secs: s.secs, pages: s.pages.length, level: s.level, carts: s.carts.length, checks: s.checks.length, clicks: s.clicks,
      out: code, detail, last: s.pages[s.pages.length - 1], first: s.pages[0], steps: s.steps, state: s.src.region || s.src.country || '',
      _looked: [...s.looked], _revenue: s.revenue, _orders: s.orders
    });
  }
  return out.sort((a, b) => b.t - a.t);
}

const byCount = (m, key = 'count') => Object.values(m).sort((a, b) => b[key] - a[key]);
const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), h = Math.floor(s.length / 2); return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

function story({ rows, sessions, orders = [], titles = {}, types = {}, isLive, rangeLabel = '', from, to, days = [], summary = {}, business = {}, pageList = [] }) {
  const total = sessions.length;
  const people = new Set(sessions.map(s => s.visitor));

  // ---- 1. When people visit (all by Pacific time)
  const heat = WD.map(() => Array(24).fill(0)), hours = Array(24).fill(0), wdays = Object.fromEntries(WD.map(d => [d, 0])), dayHours = {}, perDay = {};
  for (const s of sessions) {
    heat[WD.indexOf(s.wd)][s.hour]++; hours[s.hour]++; wdays[s.wd]++;
    (dayHours[s.day] = dayHours[s.day] || Array(24).fill(0))[s.hour]++;
    const o = perDay[s.day] = perDay[s.day] || { visits: 0, people: new Set(), booked: 0 }; o.visits++; o.people.add(s.visitor); if (s.out === 'booked') o.booked++;
  }
  const daily = days.map(day => ({ day, visits: perDay[day] ? perDay[day].visits : 0, people: perDay[day] ? perDay[day].people.size : 0, booked: perDay[day] ? perDay[day].booked : 0 }));

  // ---- Journey
  const funnel = [
    { step: 'Visited the site', count: total },
    { step: 'Looked at a backdrop', count: sessions.filter(s => s.level >= 1 || s._looked.length).length },
    { step: 'Found a free date', count: sessions.filter(s => s.level >= 2).length },
    { step: 'Added to the cart', count: sessions.filter(s => s.level >= 3).length },
    { step: 'Started checkout', count: sessions.filter(s => s.level >= 4).length },
    { step: 'Booked', count: sessions.filter(s => s.out === 'booked').length }
  ];

  // ---- 2. Clicks
  const clickMap = {}, pageClicks = {};
  let contactTaps = 0;
  for (const r of rows) {
    if (r.type !== 'click' || !r.label) continue;
    const name = friendlyName(r.label), pg = pageName(normPath(r.path));
    const c = clickMap[name] = clickMap[name] || { name, clicks: 0, visitors: new Set(), pages: {}, contact: isContactClick(r.label, r.data && r.data.href) };
    c.clicks++; c.visitors.add(r.visitor_id); c.pages[pg] = (c.pages[pg] || 0) + 1;
    if (c.contact) contactTaps++;
    const pc = pageClicks[pg] = pageClicks[pg] || { page: pg, clicks: 0, items: {} };
    pc.clicks++;
    const it = pc.items[name] = pc.items[name] || { name, clicks: 0, visitors: new Set() }; it.clicks++; it.visitors.add(r.visitor_id);
  }
  const clicks = {
    total: Object.values(clickMap).reduce((a, c) => a + c.clicks, 0), contactTaps,
    top: byCount(clickMap, 'clicks').slice(0, 25).map(c => ({ name: c.name, clicks: c.clicks, people: c.visitors.size, contact: c.contact, pages: Object.keys(c.pages).join(', ') })),
    byPage: byCount(pageClicks, 'clicks').slice(0, 6).map(p => ({ page: p.page, clicks: p.clicks, items: byCount(p.items, 'clicks').slice(0, 8).map(i => ({ name: i.name, clicks: i.clicks, people: i.visitors.size })) }))
  };

  // ---- 3. Where people left, and why
  const counts = {};
  for (const s of sessions) counts[s.out] = (counts[s.out] || 0) + 1;
  const left = sessions.filter(s => !OUTCOMES[s.out].good).length;
  const reasons = LEAK_ORDER.filter(k => counts[k]).map(k => ({ code: k, label: OUTCOMES[k].label, count: counts[k], share: left ? counts[k] / left : 0 })).sort((a, b) => b.count - a.count);
  const good = ['booked', 'contact'].filter(k => counts[k]).map(k => ({ code: k, label: OUTCOMES[k].label, count: counts[k] }));
  const detailMap = {};
  for (const s of sessions) if (s.detail && ['error', 'taken', 'zipout'].includes(s.out)) { const k = s.out + '|' + s.detail; const o = detailMap[k] = detailMap[k] || { code: s.out, text: s.detail, count: 0 }; o.count++; }
  const reasonDetails = byCount(detailMap).slice(0, 12).map(o => ({ code: o.code, label: OUTCOMES[o.code].label, text: o.text, count: o.count }));
  const exits = { reasons, good, left, details: reasonDetails, pages: pageList.slice(0, 8).map(p => ({ name: p.name, views: p.views, exits: p.exits, exitRate: p.exitRate, avgSecs: p.avgSecs })) };

  // ---- 4. Dates and items people want
  const rentals = o => (o.items || []).filter(i => i.mode === 'rent');
  const dates = {}, perProduct = {};
  const dslot = k => dates[k] = dates[k] || { day: k, people: new Set(), taken: new Set(), booked: 0, products: {} };
  const slot = id => perProduct[id] = perProduct[id] || { id, name: titles[id] || id, type: types[id] || 'backdrop', views: new Set(), checks: 0, turnedAway: 0, carts: 0, booked: 0 };
  const leads = [];
  for (const r of rows) {
    if (r.type === 'pageview' && normPath(r.path) === '/product.html' && r.label) slot(r.label).views.add(r.visitor_id);
    if (r.type !== 'event' || !r.data) continue;
    if (r.label === 'AddToCart' && r.data.id) slot(r.data.id).carts++;
    if (r.label === 'DateCheck' && !isProbe(r.data)) {
      const d = new Date(r.data.f), k = dayKey(d), o = dslot(k), nm = titles[r.data.p] || r.data.p || 'a backdrop';
      o.people.add(r.visitor_id); if (!r.data.a) o.taken.add(r.visitor_id);
      o.products[nm] = (o.products[nm] || 0) + 1;
      if (r.data.p) { const ps = slot(r.data.p); ps.checks++; if (!r.data.a) ps.turnedAway++; }
      leads.push(Math.round((new Date(k + 'T12:00:00Z') - new Date(dayKey(new Date(r.created_at)) + 'T12:00:00Z')) / 86400000));
    }
  }
  const live = orders.filter(o => isLive(o));
  for (const o of live) for (const i of rentals(o)) {
    const d = new Date(i.from); if (isNaN(d)) continue;
    const k = dayKey(d), ds = dslot(k), nm = titles[i.productId] || i.title || i.productId;
    ds.booked++; ds.products[nm] = (ds.products[nm] || 0) + 1;
    slot(i.productId).booked += Number(i.qty) || 1;
  }
  const dateList = Object.values(dates).map(o => ({ day: o.day, weekday: wdFmt.format(new Date(o.day + 'T12:00:00Z')), month: monFmt.format(new Date(o.day + 'T12:00:00Z')), people: o.people.size, turnedAway: o.taken.size, booked: o.booked, score: o.people.size + o.booked * 2, products: Object.entries(o.products).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 3) }));
  const wdDemand = Object.fromEntries(WD.map(d => [d, 0])), monDemand = {};
  for (const o of dateList) { wdDemand[o.weekday] = (wdDemand[o.weekday] || 0) + o.score; monDemand[o.day.slice(0, 7)] = monDemand[o.day.slice(0, 7)] || { key: o.day.slice(0, 7), month: o.month, score: 0, booked: 0 }; monDemand[o.day.slice(0, 7)].score += o.score; monDemand[o.day.slice(0, 7)].booked += o.booked; }
  const items = Object.values(perProduct).map(o => ({ name: o.name, type: o.type, views: o.views.size, checks: o.checks, turnedAway: o.turnedAway, carts: o.carts, booked: o.booked, bookRate: o.views.size ? o.booked / o.views.size : 0 }))
    .filter(o => o.views || o.checks || o.carts || o.booked).sort((a, b) => b.booked - a.booked || b.carts - a.carts || b.checks - a.checks || b.views - a.views).slice(0, 20);
  const dateDemand = {
    dates: dateList.sort((a, b) => (a.day < b.day ? -1 : 1)).slice(0, 400), top: dateList.slice().sort((a, b) => b.score - a.score || (a.day < b.day ? -1 : 1)).slice(0, 10),
    weekdays: WD.map(d => ({ day: d, score: wdDemand[d] || 0 })), months: Object.values(monDemand).sort((a, b) => (a.key < b.key ? -1 : 1)),
    leadDays: median(leads), searches: leads.length, items
  };
  const withWall = live.filter(o => rentals(o).some(i => (types[i.productId] || 'backdrop') !== 'neon'));
  const withNeon = withWall.filter(o => rentals(o).some(i => types[i.productId] === 'neon'));
  dateDemand.neon = { bookings: withWall.length, withNeon: withNeon.length, rate: withWall.length ? withNeon.length / withWall.length : 0 };

  // ---- 5. What brought them
  const bump = (m, k, s, extra) => { const o = m[k] = m[k] || { name: k, sessions: 0, people: new Set(), looked: 0, carts: 0, checkout: 0, booked: 0, ...(extra || {}) }; o.sessions++; o.people.add(s.visitor); if (s.level >= 1) o.looked++; if (s.level >= 3) o.carts++; if (s.level >= 4) o.checkout++; if (s.out === 'booked') o.booked++; return o; };
  const chMap = {}, adMap = {};
  for (const s of sessions) { bump(chMap, s.channel, s); if (s.campaign || s.ad) bump(adMap, `${s.campaign || '(no campaign)'}\u0001${s.ad || '(no ad)'}`, s, { campaign: s.campaign || '(no campaign)', ad: s.ad || '(no ad)' }); }
  const shape = o => ({ name: o.name, campaign: o.campaign, ad: o.ad, visits: o.sessions, people: o.people.size, looked: o.looked, carts: o.carts, checkout: o.checkout, booked: o.booked });
  const sources = { channels: byCount(chMap, 'sessions').map(shape).slice(0, 12), ads: byCount(adMap, 'sessions').map(shape).slice(0, 15) };

  // ---- 6. Who and where
  const grp = (keyFn) => { const m = {}; for (const s of sessions) bump(m, keyFn(s), s); return byCount(m, 'sessions').map(shape); };
  const place = {}; for (const s of sessions) bump(place, s.place, s);
  const where = { California: 0, 'Elsewhere in the US': 0, 'Outside the US': 0, Unknown: 0 };
  for (const s of sessions) { if (s.place === 'Unknown place') where.Unknown++; else if (/, CA$/.test(s.place)) where.California++; else if (/, [A-Z]{2}$/.test(s.place) && s.state && s.state.length <= 3) where['Elsewhere in the US']++; else where['Outside the US']++; }
  const audience = {
    devices: grp(s => s.device), browsers: grp(s => s.browser).slice(0, 8), places: byCount(place, 'sessions').map(shape).slice(0, 15),
    regions: Object.entries(where).filter(([, n]) => n).map(([name, n]) => ({ name, visits: n })),
    newVsReturning: grp(s => (s.ret ? 'Came back' : 'First visit'))
  };

  // ---- Plain-English summary
  const lines = [];
  if (!total) lines.push({ tag: 'Traffic', text: `No visits recorded ${rangeLabel}.` });
  else {
    const rets = new Set(sessions.filter(s => s.ret).map(s => s.visitor)).size;
    lines.push({ tag: 'Traffic', text: `${plural(people.size, 'person', 'people')} visited ${rangeLabel}, making ${plural(total, 'visit')}.` + (rets ? ` ${rets} of them had been here before.` : '') });
    const topCh = sources.channels[0];
    if (topCh) {
      const bk = sources.channels.filter(c => c.booked).sort((a, b) => b.booked - a.booked)[0];
      lines.push({ tag: 'Source', text: `Most visits came from ${topCh.name} (${topCh.visits} of ${total}).` + (bk ? ` ${bk.booked === 1 ? 'The booking' : 'Most bookings'} came from ${bk.name}.` : '') });
    }
    const f = funnel;
    let drop = null;
    for (let i = 1; i < f.length; i++) { const lost = f[i - 1].count - f[i].count; if (f[i - 1].count && (!drop || lost > drop.lost)) drop = { lost, from: f[i - 1].step, to: f[i].step, i }; }
    lines.push({ tag: 'Journey', text: `${f[1].count} of ${total} visits (${pct(f[1].count / total)}) looked at a backdrop, ${f[3].count} added one to the cart, ${f[4].count} reached checkout and ${f[5].count} booked.` + (drop && drop.lost > 0 ? ` The biggest drop is between "${drop.from.toLowerCase()}" and "${drop.to.toLowerCase()}" (${drop.lost} visits).` : '') });
    if (reasons.length) {
      const r0 = reasons[0], plain = c => OUTCOMES[c].label.charAt(0).toLowerCase() + OUTCOMES[c].label.slice(1);
      let t = `Of the ${left} visits that did not book, the most common ending was "${plain(r0.code)}" (${r0.count}, ${pct(r0.share)}).`;
      const keen = reasons.filter(r => !['bounce', 'browsed'].includes(r.code))[0];
      if (keen && keen.code !== r0.code) t += ` Among people who showed real interest, the most common was "${plain(keen.code)}" (${keen.count}).`;
      if (contactTaps) t += ` ${contactTaps} ${contactTaps === 1 ? 'tap' : 'taps'} on call, text, email or Instagram.`;
      lines.push({ tag: 'Leaving', text: t });
    }
    if (total >= 8) {
      const bd = Object.entries(wdays).sort((a, b) => b[1] - a[1])[0], bh = hours.indexOf(Math.max(...hours));
      lines.push({ tag: 'When', text: `Busiest day: ${WD_LONG[bd[0]]}s. Busiest hour: ${hourLabel(bh)} to ${hourLabel((bh + 1) % 24)} (Pacific time).` });
    }
    const topItem = items.find(i => i.views || i.booked), topDate = dateDemand.top[0];
    const demand = [];
    if (topItem) demand.push(`Most looked-at item: ${topItem.name} (${topItem.views} ${topItem.views === 1 ? 'person' : 'people'}).`);
    if (topDate && topDate.score) demand.push(`Most wanted date: ${prettyFmt.format(new Date(topDate.day + 'T12:00:00Z'))} (${topDate.people} searched${topDate.booked ? ', ' + topDate.booked + ' booked' : ''}).`);
    const turned = dateList.reduce((a, d) => a + d.turnedAway, 0);
    if (turned) demand.push(`${turned} ${turned === 1 ? 'person' : 'people'} hit a date that was already taken.`);
    if (demand.length) lines.push({ tag: 'Demand', text: demand.join(' ') });
    const phone = audience.devices.find(d => d.name === 'Phone'), topPlace = audience.places.find(p => p.name !== 'Unknown place');
    lines.push({ tag: 'Who', text: (phone ? `${pct(phone.visits / total)} of visits were on a phone. ` : '') + (topPlace ? `Top place: ${topPlace.name} (${topPlace.visits}).` : '') });
  }

  // Short tiles for the top of the page: a big value and a few words
  const hl = [];
  if (total) {
    const short = n => String(n || '').replace(/\s*\([^)]*ft\)/, '').replace(/\s*Flower Wall/, '');
    const topCh = sources.channels[0];
    if (topCh) hl.push({ tag: 'Top source', big: topCh.name.replace(' (typed in, saved link or text)', ''), sub: `${topCh.visits} of ${total} visits` });
    let drop = null;
    for (let i = 1; i < funnel.length; i++) { const lost = funnel[i - 1].count - funnel[i].count; if (funnel[i - 1].count && lost > 0 && (!drop || lost > drop.lost)) drop = { lost, a: funnel[i - 1].step, b: funnel[i].step }; }
    if (drop) hl.push({ tag: 'Biggest drop', big: drop.lost + ' lost', sub: drop.a.toLowerCase() + ' → ' + drop.b.toLowerCase() });
    if (reasons.length) {
      const r0 = reasons[0];
      hl.push({ tag: 'Most common ending', big: pct(r0.share), sub: OUTCOMES[r0.code].short + ' (of those who did not book)' });
      const keen = reasons.filter(r => !['bounce', 'browsed'].includes(r.code))[0];
      if (keen) hl.push({ tag: 'Showed interest, then', big: String(keen.count), sub: OUTCOMES[keen.code].short });
    }
    if (contactTaps) hl.push({ tag: 'Reached out', big: String(contactTaps), sub: contactTaps === 1 ? 'tap to call, text, email or Instagram' : 'taps to call, text, email or Instagram' });
    if (total >= 8) { const bd = Object.entries(wdays).sort((a, b) => b[1] - a[1])[0], bh = hours.indexOf(Math.max(...hours)); hl.push({ tag: 'Busiest time', big: bd[0] + ' ' + hourLabel(bh), sub: 'Pacific time' }); }
    const td = dateDemand.top[0];
    if (td && td.score) hl.push({ tag: 'Most wanted date', big: prettyFmt.format(new Date(td.day + 'T12:00:00Z')), sub: `${td.people} searched` + (td.booked ? `, ${td.booked} booked` : '') });
    const ti = items.find(i => i.views);
    if (ti) hl.push({ tag: 'Most viewed item', big: short(ti.name), sub: `${ti.views} ${ti.views === 1 ? 'person' : 'people'} looked` });
    const turnedAll = dateList.reduce((a, d) => a + d.turnedAway, 0);
    if (turnedAll) hl.push({ tag: 'Turned away', big: String(turnedAll), sub: 'hit a date that was already taken' });
    const ph = audience.devices.find(d => d.name === 'Phone'), tp = audience.places.find(p => p.name !== 'Unknown place');
    if (ph) hl.push({ tag: 'On phones', big: pct(ph.visits / total), sub: tp ? 'top place: ' + tp.name : 'of visits' });
  }

  return { range: { from, to, label: rangeLabel }, headlines: lines, highlights: hl, funnel, activity: { daily, heat, hours, weekdays: WD.map(d => ({ day: d, visits: wdays[d] })), dayHours }, clicks, exits, dates: dateDemand, sources, audience, outcomes: Object.fromEntries(Object.entries(OUTCOMES).map(([k, v]) => [k, v.label])), outcomesShort: Object.fromEntries(Object.entries(OUTCOMES).map(([k, v]) => [k, v.short || (k === 'booked' ? 'Booked' : 'Contacted you')])) };
}

module.exports = { buildSessions, story, friendlyName, channel, isProbe, dayKey, hourOf, OUTCOMES };
