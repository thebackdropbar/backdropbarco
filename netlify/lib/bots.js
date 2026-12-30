// Sorts out visits that are almost certainly not customers, so they do not skew the analytics:
//  1. Visits from known data-center towns (Meta, Google, Amazon and other companies' servers that check links and ads).
//  2. Drive-by visits from outside California that did nothing at all: one page, no scrolling, no clicks, no time spent.
//     Real customers are in the Bay Area, and people who are not do not book, so these are noise either way.
const DATA_CENTER_CITIES = new Set(['prineville', 'clonee', 'forest city', 'altoona', 'los lunas', 'henrico', 'sandston', 'boardman', 'council bluffs',
  'the dalles', 'ashburn', 'manassas', 'dulles', 'reston', 'odense', 'lulea', 'luleå', 'papillion', 'eagle mountain', 'new albany', 'lenoir', 'moses lake',
  'quincy', 'mayes county', 'pryor', 'midlothian', 'de kalb']);

function classify(rows) {
  const sessions = new Map();
  for (const r of rows) {
    let s = sessions.get(r.session_id);
    if (!s) sessions.set(r.session_id, s = { id: r.session_id, visitor: r.visitor_id, pages: 0, active: false, city: null, region: null, country: null, source: null });
    if (r.type === 'pageview') { s.pages++; s.city = s.city || r.city; s.region = s.region || r.region; s.country = s.country || r.country; s.source = s.source || `${r.source || 'direct'} / ${r.medium || 'none'}`; }
    else if (r.type === 'click' || r.type === 'scroll' || r.type === 'event' || (r.type === 'engage' && Number(r.value) > 0)) s.active = true;
  }
  const bots = new Map(); // session id -> reason
  for (const s of sessions.values()) {
    if (!s.pages) continue;
    const city = String(s.city || '').toLowerCase();
    if (city && DATA_CENTER_CITIES.has(city)) bots.set(s.id, 'data center');
    else if (!s.active && s.pages === 1 && s.country && (s.country !== 'US' || (s.region && s.region !== 'CA'))) bots.set(s.id, 'no activity, outside California');
  }
  const botSessions = [...sessions.values()].filter(s => bots.has(s.id));
  const reasons = {};
  for (const s of botSessions) reasons[bots.get(s.id)] = (reasons[bots.get(s.id)] || 0) + 1;
  return {
    ids: new Set(bots.keys()),
    summary: { sessions: botSessions.length, visitors: new Set(botSessions.map(s => s.visitor)).size, reasons, examples: botSessions.slice(0, 6).map(s => ({ place: [s.city, s.region || s.country].filter(Boolean).join(', '), source: s.source, why: bots.get(s.id) })) }
  };
}
module.exports = { classify };
