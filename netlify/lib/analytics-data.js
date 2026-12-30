// Loads everything the analytics page needs for any date range: website events, orders and ad spend.
const { PRODUCTS, db, q } = require('./core');
const { compute } = require('./analytics-calc');
const { business, isLive } = require('./analytics-business');
const { classify } = require('./bots');
const { buildSessions, story, dayKey, hourOf } = require('./analytics-story');

const titles = () => Object.fromEntries(Object.values(PRODUCTS).map(p => [p.id, p.title]));
const types = () => Object.fromEntries(Object.values(PRODUCTS).map(p => [p.id, p.type]));
const EVENT_COLS = 'created_at,visitor_id,session_id,type,path,source,medium,campaign,content,device,browser,country,region,city,label,value,data';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 180;

async function loadEvents(sinceIso, untilIso) {
  let rows = [];
  const upper = untilIso ? `&created_at=lt.${q(untilIso)}` : '';
  for (let page = 0; page < 60; page++) { // up to 60,000 events
    const chunk = await db(`events?created_at=gte.${q(sinceIso)}${upper}&select=${EVENT_COLS}&order=created_at.asc&limit=1000&offset=${page * 1000}`);
    rows = rows.concat(chunk);
    if (chunk.length < 1000) break;
  }
  return rows;
}
// Orders: only money and items. No names, emails or addresses are read here.
async function loadOrders(sinceIso) {
  let rows = [];
  for (let page = 0; page < 10; page++) {
    const chunk = await db(`orders?created_at=gte.${q(sinceIso)}&select=order_number,created_at,status,items,totals,refund_cents&order=created_at.asc&limit=1000&offset=${page * 1000}`);
    rows = rows.concat(chunk);
    if (chunk.length < 1000) break;
  }
  return rows;
}
// Ad spend you typed in on the analytics page. If the table is not set up yet, this is simply empty.
async function loadSpend(sinceDay) {
  try { return await db(`ad_spend?day=gte.${q(sinceDay)}&select=day,amount,note&order=day.desc&limit=400`); } catch (e) { return []; }
}

// Midnight (start) of a Pacific-time day, as milliseconds
function ptStart(day) {
  const [y, m, d] = day.split('-').map(Number);
  for (const h of [7, 8]) { const t = Date.UTC(y, m - 1, d, h); if (dayKey(new Date(t)) === day && hourOf(new Date(t)) === 0) return t; }
  return Date.UTC(y, m - 1, d, 8);
}
const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const dayList = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };

// Accepts { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' } (Pacific days) or { days: N } ending today
function parseRange(input = {}, now = new Date()) {
  let from, to;
  if (DAY.test(String(input.from || '')) && DAY.test(String(input.to || ''))) { from = input.from; to = input.to; if (from > to) [from, to] = [to, from]; }
  else { const n = Math.min(Math.max(parseInt(input.days, 10) || 30, 1), MAX_DAYS); to = dayKey(now); from = addDays(to, -(n - 1)); }
  if (dayList(from, to).length > MAX_DAYS) from = addDays(to, -(MAX_DAYS - 1));
  return { from, to, start: ptStart(from), end: ptStart(addDays(to, 1)) - 1 };
}
const pretty = day => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
function rangeLabel(from, to, today) {
  if (from === to) return from === today ? 'today' : from === addDays(today, -1) ? 'yesterday' : 'on ' + pretty(from);
  if (to === today && from === addDays(today, -1)) return 'today and yesterday';
  return `from ${pretty(from)} to ${pretty(to)}`;
}

// Pure: everything the page shows, from raw rows. Tests call this directly.
function buildReport({ allRows, orders = [], spend = [], range, now = new Date(), products = titles(), kinds = types() }) {
  const bot = classify(allRows);
  const rows = allRows.filter(r => !bot.ids.has(r.session_id));
  const list = dayList(range.from, range.to);
  const dayEnd = range.start + 12 * 3600000 + (list.length - 1) * 86400000; // noon of the last day: safe against clock changes
  const result = compute(rows, { days: list.length, products, now, dayEnd });
  result.business = business({ rows, orders, spend, days: list.length, now, titles: products, types: kinds, since: range.start, until: range.end, dayEnd });
  const orderByNo = new Map(orders.map(o => [o.order_number, o]));
  const sessions = buildSessions(rows, { titles: products, orderByNo });
  const liveInRange = orders.filter(o => isLive(o) && new Date(o.created_at) >= range.start && new Date(o.created_at) <= range.end);
  result.story = story({ rows, sessions, orders: liveInRange, titles: products, types: kinds, isLive, rangeLabel: rangeLabel(range.from, range.to, dayKey(now)), from: range.from, to: range.to, days: list, summary: result.summary, business: result.business, pageList: result.pages });
  result.story.money = { revenue: result.business.money.revenue, bookings: result.business.money.bookings };
  const LOG = 1000;
  result.visits = sessions.slice(0, LOG).map(({ _looked, _revenue, _orders, visitor, ...s }) => s);
  result.visitsShown = result.visits.length; result.visitsTotal = sessions.length;
  result.bots = bot.summary;
  result.truncated = allRows.length >= 60000;
  result.range = { from: range.from, to: range.to, days: list.length };
  return result;
}

async function loadReport(input, now = new Date()) {
  const range = parseRange(input, now);
  const [allRows, orders, spend] = await Promise.all([
    loadEvents(new Date(range.start).toISOString(), new Date(range.end + 1).toISOString()),
    loadOrders(new Date(Math.min(range.start, now - 400 * 86400000)).toISOString()).catch(e => { console.error('orders', e.message); return []; }),
    loadSpend(range.from)
  ]);
  return buildReport({ allRows, orders, spend, range, now });
}
module.exports = { loadReport, buildReport, parseRange, ptStart, loadEvents, loadOrders, loadSpend, titles, types };
