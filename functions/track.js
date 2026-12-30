// Receives anonymous website activity from analytics.js and stores it in the "events" table.
// Stores no names, emails or IP addresses. Always answers quickly with "no content".
const { db } = require('../lib/core');

const TYPES = new Set(['pageview', 'click', 'scroll', 'engage', 'event']);
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|facebot|headless|lighthouse|monitor|uptime|curl|python|wget|node-fetch|go-http/i;

const clip = (v, n) => (v == null || v === '' ? null : String(v).slice(0, n));
const id = v => (/^[a-z0-9]{8,40}$/.test(String(v || '')) ? String(v) : null);
const noQuery = v => clip(String(v || '').split('?')[0].split('#')[0], 200);

function geoFrom(headers) {
  try {
    const g = JSON.parse(Buffer.from(headers['x-nf-geo'] || '', 'base64').toString('utf8'));
    return { country: clip(g.country && g.country.code, 4), region: clip(g.subdivision && g.subdivision.code, 8), city: clip(g.city, 60) };
  } catch (e) { return { country: null, region: null, city: null }; }
}

function clean(e, geo) {
  if (!e || typeof e !== 'object' || !TYPES.has(e.t)) return null;
  const vid = id(e.vid), sid = id(e.sid);
  if (!vid || !sid) return null;
  let data = null;
  if (e.k && typeof e.k === 'object') { const s = JSON.stringify(e.k); if (s.length <= 400) data = e.k; }
  const num = Number(e.v);
  return {
    visitor_id: vid, session_id: sid, type: e.t,
    path: noQuery(e.p), referrer: e.t === 'pageview' ? noQuery(e.ref) : null,
    source: clip(e.s, 60), medium: clip(e.m, 40), campaign: clip(e.c, 100), content: clip(e.x, 100),
    device: ['mobile', 'tablet', 'desktop'].includes(e.d) ? e.d : null, browser: clip(e.b, 30),
    screen_w: Number.isFinite(Number(e.w)) ? Math.min(Math.max(Math.round(Number(e.w)), 0), 10000) : null,
    ...geo, label: clip(e.l, 80), value: Number.isFinite(num) ? num : null, data
  };
}

exports.handler = async event => {
  const done = { statusCode: 204, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: '' };
  try {
    const h = event.headers || {};
    if (BOT.test(h['user-agent'] || '') || (event.body || '').length > 20000) return done;
    const input = JSON.parse(event.body || '{}');
    const geo = geoFrom(h);
    const rows = (Array.isArray(input.events) ? input.events : []).slice(0, 20).map(e => clean(e, geo)).filter(Boolean);
    if (rows.length) await db('events', { method: 'POST', body: rows });
  } catch (err) { console.error('track failed', err.message); }
  return done;
};
exports.clean = clean;
