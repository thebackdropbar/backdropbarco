// Turns raw website events into the numbers shown on the analytics page.
const TZ = 'America/Los_Angeles';
const fmt = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...opts });
const dayFmt = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = fmt({ hour: 'numeric', hourCycle: 'h23' });
const wdFmt = fmt({ weekday: 'short' });
const dayKey = d => { const p = Object.fromEntries(dayFmt.formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const hourOf = d => Number(hourFmt.format(d)) % 24;

const normPath = p => { p = (p || '/').replace(/\/+$/, '') || '/'; return p === '/index.html' ? '/' : p; };
const pageName = p => ({ '/': 'Home page', '/product.html': 'Product page', '/cart.html': 'Cart', '/checkout.html': 'Checkout', '/privacy-policy.html': 'Privacy policy', '/rental-agreement.html': 'Rental agreement', '/manage.html': 'Manage booking' }[p] || p);
const top = (map, n) => Object.entries(map).map(([k, v]) => ({ name: k, ...v })).sort((a, b) => b.count - a.count).slice(0, n);
const inc = (m, k, extra) => { (m[k] = m[k] || { count: 0, ...(extra || {}) }).count++; return m[k]; };

function compute(rows, { days = 30, products = {}, now = new Date(), dayEnd = null } = {}) {
  rows = rows.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const sessions = new Map();
  for (const r of rows) {
    let s = sessions.get(r.session_id);
    if (!s) sessions.set(r.session_id, s = { id: r.session_id, visitor: r.visitor_id, start: new Date(r.created_at), pages: [], secs: 0, clicks: 0, ev: new Set(), ret: false, src: null });
    const p = normPath(r.path);
    if (r.type === 'pageview') {
      s.pages.push(p);
      if (!s.src) s.src = { source: r.source || 'direct', medium: r.medium || 'none', campaign: r.campaign || '', content: r.content || '', device: r.device || 'unknown', browser: r.browser || 'unknown', country: r.country, region: r.region, city: r.city };
      if (r.data && r.data.ret) s.ret = true;
    } else if (r.type === 'engage') s.secs += Math.min(Number(r.value) || 0, 1800);
    else if (r.type === 'click') s.clicks++;
    else if (r.type === 'event') s.ev.add(r.label);
  }
  const all = [...sessions.values()].filter(s => s.pages.length);
  const visitors = new Set(all.map(s => s.visitor));
  const returning = new Set(all.filter(s => s.ret).map(s => s.visitor));
  const pageviews = rows.filter(r => r.type === 'pageview');
  const conv = s => s.ev.has('Purchase');
  const engaged = s => s.secs >= 10 || s.pages.length >= 2 || s.clicks > 0 || s.ev.size > 0;
  const hasPage = (s, p) => s.pages.includes(p);
  const flags = s => ({ product: hasPage(s, '/product.html'), atc: s.ev.has('AddToCart'), checkout: hasPage(s, '/checkout.html'), purchase: conv(s) });

  // per day
  const perDay = {}; const dayVisitors = {};
  for (let i = days - 1; i >= 0; i--) { const k = dayKey(new Date((dayEnd || now) - i * 86400000)); perDay[k] = { day: k, visitors: 0, sessions: 0, pageviews: 0 }; dayVisitors[k] = new Set(); }
  for (const s of all) { const k = dayKey(s.start); if (perDay[k]) { perDay[k].sessions++; dayVisitors[k].add(s.visitor); } }
  for (const r of pageviews) { const k = dayKey(new Date(r.created_at)); if (perDay[k]) perDay[k].pageviews++; }
  for (const k in perDay) perDay[k].visitors = dayVisitors[k].size;

  // time of day / weekday (sessions by start time, pageviews by view time)
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, sessions: 0, pageviews: 0 }));
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => ({ day: d, sessions: 0, pageviews: 0 }));
  for (const s of all) { hours[hourOf(s.start)].sessions++; wd.find(x => x.day === wdFmt.format(s.start)).sessions++; }
  for (const r of pageviews) { const d = new Date(r.created_at); hours[hourOf(d)].pageviews++; wd.find(x => x.day === wdFmt.format(d)).pageviews++; }

  // pages
  const pages = {};
  const pageSessions = {};
  for (const r of pageviews) { const p = normPath(r.path); const o = pages[p] = pages[p] || { count: 0, visitors: new Set(), secs: 0, exits: 0, entries: 0 }; o.count++; o.visitors.add(r.visitor_id); (pageSessions[p] = pageSessions[p] || new Set()).add(r.session_id); }
  for (const r of rows) if (r.type === 'engage') { const p = normPath(r.path); if (pages[p]) pages[p].secs += Math.min(Number(r.value) || 0, 1800); }
  for (const s of all) { const last = s.pages[s.pages.length - 1], first = s.pages[0]; if (pages[last]) pages[last].exits++; if (pages[first]) pages[first].entries++; }
  const pageList = Object.entries(pages).map(([p, o]) => ({ path: p, name: pageName(p), views: o.count, visitors: o.visitors.size, avgSecs: o.count ? Math.round(o.secs / o.count) : 0, exits: o.exits, exitRate: o.count ? o.exits / o.count : 0, entries: o.entries })).sort((a, b) => b.views - a.views);

  // products viewed
  const prod = {};
  for (const r of pageviews) if (normPath(r.path) === '/product.html' && r.label) inc(prod, products[r.label] || r.label);
  const topProducts = top(prod, 10).map(x => ({ name: x.name, views: x.count }));

  // sources and ads
  const srcMap = {}, adMap = {};
  for (const s of all) {
    if (!s.src) continue; const f = flags(s);
    const add = (m, key) => { const o = m[key] = m[key] || { sessions: 0, visitors: new Set(), product: 0, atc: 0, checkout: 0, purchase: 0, engaged: 0 }; o.sessions++; o.visitors.add(s.visitor); o.product += f.product; o.atc += f.atc; o.checkout += f.checkout; o.purchase += f.purchase; o.engaged += engaged(s) ? 1 : 0; };
    add(srcMap, `${s.src.source} / ${s.src.medium}`);
    if (s.src.campaign || s.src.content) add(adMap, `${s.src.campaign || '(no campaign)'} | ${s.src.content || '(no ad)'}`);
  }
  const shapeSrc = m => Object.entries(m).map(([name, o]) => ({ name, sessions: o.sessions, visitors: o.visitors.size, engagedRate: o.sessions ? o.engaged / o.sessions : 0, viewedProduct: o.product, addToCart: o.atc, checkout: o.checkout, purchases: o.purchase })).sort((a, b) => b.sessions - a.sessions).slice(0, 15);

  // clicks
  const clicks = {};
  for (const r of rows) if (r.type === 'click' && r.label) { const o = inc(clicks, r.label, { visitors: new Set(), pages: {} }); o.visitors.add(r.visitor_id); o.pages[pageName(normPath(r.path))] = 1; }
  const topClicks = Object.entries(clicks).map(([name, o]) => ({ name, clicks: o.count, visitors: o.visitors.size, pages: Object.keys(o.pages).join(', ') })).sort((a, b) => b.clicks - a.clicks).slice(0, 20);

  // scroll depth
  const scroll = {};
  for (const r of rows) if (r.type === 'scroll') { const p = normPath(r.path); const o = scroll[p] = scroll[p] || {}; (o[r.label] = o[r.label] || new Set()).add(r.session_id); }
  const scrollList = Object.entries(scroll).map(([p, o]) => { const base = (pageSessions[p] || new Set()).size || 1; const g = k => Math.min(1, (o[k] ? o[k].size : 0) / base); return { path: p, name: pageName(p), d25: g('25'), d50: g('50'), d75: g('75'), d100: g('100') }; }).filter(x => pages[x.path]).sort((a, b) => (pages[b.path].count) - (pages[a.path].count)).slice(0, 6);

  // audience
  const dev = {}, br = {}, loc = {}, entry = {};
  for (const s of all) { if (!s.src) continue; inc(dev, s.src.device); inc(br, s.src.browser); if (s.src.city) inc(loc, `${s.src.city}, ${s.src.region || s.src.country || ''}`.replace(/, $/, '')); }
  const list = (m, n) => top(m, n).map(x => ({ name: x.name, sessions: x.count }));

  // funnel + headline numbers
  const F = all.map(flags);
  const funnel = [
    { step: 'Visited the site', count: all.length },
    { step: 'Looked at a backdrop', count: F.filter(f => f.product).length },
    { step: 'Added to cart', count: F.filter(f => f.atc).length },
    { step: 'Started checkout', count: F.filter(f => f.checkout).length },
    { step: 'Booked', count: F.filter(f => f.purchase).length }
  ];
  const totalSecs = all.reduce((a, s) => a + s.secs, 0);
  const recent = new Set(rows.filter(r => now - new Date(r.created_at) <= 30 * 60000).map(r => r.visitor_id));
  return {
    summary: {
      visitors: visitors.size, returningVisitors: returning.size, sessions: all.length, pageviews: pageviews.length,
      pagesPerSession: all.length ? pageviews.length / all.length : 0,
      avgSessionSecs: all.length ? Math.round(totalSecs / all.length) : 0,
      bounceRate: all.length ? all.filter(s => !engaged(s)).length / all.length : 0,
      checkouts: funnel[3].count, purchases: funnel[4].count, activeNow: recent.size
    },
    daily: Object.values(perDay), hours, weekdays: wd, funnel, pages: pageList.slice(0, 15), topProducts,
    sources: shapeSrc(srcMap), ads: shapeSrc(adMap), clicks: topClicks, scroll: scrollList,
    devices: list(dev, 5), browsers: list(br, 6), locations: list(loc, 10),
    entryPages: pageList.slice().sort((a, b) => b.entries - a.entries).slice(0, 5).map(p => ({ name: p.name, entries: p.entries })),
    exitPages: pageList.slice().sort((a, b) => b.exits - a.exits).slice(0, 5).map(p => ({ name: p.name, exits: p.exits, exitRate: p.exitRate }))
  };
}
module.exports = { compute };
