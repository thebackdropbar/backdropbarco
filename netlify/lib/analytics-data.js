// Loads everything the analytics page and the daily email need: website events, orders and ad spend.
const { PRODUCTS, db, q } = require('./core');
const { compute } = require('./analytics-calc');
const { business } = require('./analytics-business');
const { classify } = require('./bots');

const titles = () => Object.fromEntries(Object.values(PRODUCTS).map(p => [p.id, p.title]));
const types = () => Object.fromEntries(Object.values(PRODUCTS).map(p => [p.id, p.type]));
const EVENT_COLS = 'created_at,visitor_id,session_id,type,path,source,medium,campaign,content,device,browser,country,region,city,label,value,data';

async function loadEvents(sinceIso) {
  let rows = [];
  for (let page = 0; page < 60; page++) { // up to 60,000 events
    const chunk = await db(`events?created_at=gte.${q(sinceIso)}&select=${EVENT_COLS}&order=created_at.asc&limit=1000&offset=${page * 1000}`);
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

async function loadReport(days, now = new Date()) {
  const since = new Date(now - (days + 1) * 86400000).toISOString();
  const [allRows, orders, spend] = await Promise.all([loadEvents(since), loadOrders(new Date(now - 130 * 86400000).toISOString()).catch(e => { console.error('orders', e.message); return []; }), loadSpend(since.slice(0, 10))]);
  const bot = classify(allRows);
  const rows = allRows.filter(r => !bot.ids.has(r.session_id));
  const result = compute(rows, { days, products: titles(), now });
  result.business = business({ rows, orders, spend, days, now, titles: titles(), types: types() });
  result.bots = bot.summary;
  result.truncated = allRows.length >= 60000;
  result.days = days;
  return result;
}
module.exports = { loadReport, loadEvents, loadOrders, loadSpend, titles, types };
