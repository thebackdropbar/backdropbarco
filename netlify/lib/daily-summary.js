// The morning email: how yesterday went, what to look at today. Sent by functions/daily-summary.js every day.
const { PRODUCTS, db, q } = require('./core');
const { compute } = require('./analytics-calc');
const { business, orderNet, isLive } = require('./analytics-business');
const { loadEvents, loadOrders, loadSpend, titles, types } = require('./analytics-data');

const TZ = 'America/Los_Angeles';
const OWNER = 'info@backdropbarco.com';
const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const dayKey = d => { const p = Object.fromEntries(dayFmt.formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const noonOf = day => new Date(`${day}T20:00:00Z`); // 12 or 1 pm Pacific on that date
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const pct = n => Math.round((n || 0) * 100) + '%';

function oneDay(rows, orders, spend, day) {
  const dayRows = rows.filter(r => dayKey(new Date(r.created_at)) === day);
  const dayOrders = orders.filter(o => dayKey(new Date(o.created_at)) === day);
  const now = noonOf(day);
  const c = compute(dayRows, { days: 1, products: titles(), now });
  const b = business({ rows: dayRows, orders: dayOrders, spend, days: 1, now, titles: titles(), types: types() });
  return { c, b, spend: spend.filter(x => x.day === day).reduce((a, x) => a + Number(x.amount || 0), 0) };
}

const delta = (now, before) => {
  if (before == null) return '';
  const d = now - before;
  if (!d) return ' <span style="color:#a99589">(same as the day before)</span>';
  return ` <span style="color:${d > 0 ? '#2f7d4a' : '#a32d2d'}">(${d > 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100) / 100)} vs the day before)</span>`;
};

async function build(now = new Date()) {
  const today = dayKey(now), yesterday = dayKey(new Date(now - 86400000)), before = dayKey(new Date(now - 2 * 86400000));
  const since = new Date(now - 9 * 86400000).toISOString();
  const [rows, orders, spend] = await Promise.all([loadEvents(since), loadOrders(since).catch(() => []), loadSpend(since.slice(0, 10))]);
  const y = oneDay(rows, orders, spend, yesterday), p = oneDay(rows, orders, spend, before);
  const week = compute(rows.filter(r => new Date(r.created_at) >= now - 7 * 86400000), { days: 7, products: titles(), now });
  const wb = business({ rows, orders, spend, days: 7, now, titles: titles(), types: types() });

  // Pickups and deliveries coming up in the next 7 days
  const upcoming = [];
  for (const o of orders.filter(isLive)) for (const i of (o.items || []).filter(i => i.mode === 'rent')) {
    const t = new Date(i.from).getTime();
    if (t >= now - 12 * 3600000 && t <= now.getTime() + 7 * 86400000) upcoming.push({ t, order: o.order_number, title: i.title, qty: i.qty, pickup: i.pickup });
  }
  upcoming.sort((a, b) => a.t - b.t);
  return { today, yesterday, y, p, week, wb, upcoming: upcoming.slice(0, 12) };
}

function render(d) {
  const ys = d.y.c.summary, ps = d.p.c.summary, yb = d.y.b.money, pb = d.p.b.money;
  const pretty = new Date(`${d.yesterday}T20:00:00Z`).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric' });
  const row = (label, value, extra) => `<tr><td style="padding:6px 0;color:#7a6a60">${label}</td><td style="padding:6px 0;text-align:right;color:#3a2e28;font-weight:600">${value}${extra || ''}</td></tr>`;
  const h = t => `<div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#a99589;margin:22px 0 6px">${t}</div>`;
  const card = inner => `<div style="background:#fff;border:1px solid #e8dccd;border-radius:10px;padding:10px 16px">${inner}</div>`;
  const fun = d.y.c.funnel;
  const ads = d.y.b.adRevenue.slice(0, 4);
  const trouble = d.y.b.trouble;
  const lines = [];
  if (d.y.b.abandoned.total) lines.push(`${d.y.b.abandoned.total} cart${d.y.b.abandoned.total === 1 ? '' : 's'} left behind: ` + d.y.b.abandoned.recent.slice(0, 4).map(a => esc(a.items.join(' + ')) + (a.reachedCheckout ? ' (got to checkout)' : '')).join('; '));
  for (const e of trouble.errors.slice(0, 3)) lines.push(`Checkout error: ${esc(e.name)} (${e.count}×)`);
  if (trouble.outOfArea.length) lines.push('Outside the delivery area: ' + trouble.outOfArea.slice(0, 5).map(z => esc(z.zip)).join(', '));
  if (trouble.dateTaken) lines.push(`${trouble.dateTaken} date search${trouble.dateTaken === 1 ? '' : 'es'} came up taken`);
  const soon = d.wb.wantedDates.filter(x => x.upcoming && x.people).slice(0, 3).map(x => `${esc(x.weekday)} ${esc(x.day)} (${x.people} looked)`);

  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f0ebe4;font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;color:#3a2e28">
<div style="max-width:560px;margin:0 auto;padding:24px 14px">
<div style="background:#3a2e28;color:#fdf8f3;border-radius:12px 12px 0 0;padding:22px 24px"><div style="font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#c9b49a">The Backdrop Bar · Daily summary</div><div style="font-size:22px;margin-top:6px;font-family:Georgia,serif">${esc(pretty)}</div></div>
<div style="background:#fdf8f3;border-radius:0 0 12px 12px;padding:6px 24px 24px">
${h('Yesterday')}${card(`<table width="100%" cellspacing="0">
${row('Visitors', ys.visitors, delta(ys.visitors, ps.visitors))}
${row('Added to cart', fun[2].count, delta(fun[2].count, d.p.c.funnel[2].count))}
${row('Started checkout', fun[3].count, delta(fun[3].count, d.p.c.funnel[3].count))}
${row('Bookings', yb.bookings, delta(yb.bookings, pb.bookings))}
${row('Revenue (before tax)', usd(yb.revenue), delta(yb.revenue, pb.revenue))}
${d.y.spend ? row('Ad spend', usd(d.y.spend)) : ''}${d.y.spend && yb.adBookings ? row('Cost per ad booking', usd(d.y.spend / yb.adBookings)) : ''}
</table>`)}
${lines.length || soon.length ? h('Look at today') + card(`<ul style="margin:6px 0;padding-left:18px;line-height:1.7;font-size:14px">${lines.map(l => `<li>${l}</li>`).join('')}${soon.length ? `<li>Dates people are checking: ${soon.join(', ')}</li>` : ''}</ul>`) : ''}
${h('Where yesterday’s visitors came from')}${card(d.y.c.sources.length ? `<table width="100%" cellspacing="0">${d.y.c.sources.slice(0, 5).map(s => row(esc(s.name), s.sessions + ' visits', s.purchases ? ` · ${s.purchases} booked` : '')).join('')}</table>` : '<p style="font-size:14px;color:#7a6a60">No visits yesterday.</p>')}
${ads.length ? h('Ads') + card(`<table width="100%" cellspacing="0">${ads.map(a => row(esc(a.name.split('|').pop().trim()), a.sessions + ' visits', a.bookings ? ` · ${a.bookings} booked · ${usd(a.revenue)}` : '')).join('')}</table>`) : ''}
${h('Last 7 days')}${card(`<table width="100%" cellspacing="0">
${row('Visitors', d.week.summary.visitors)}${row('Bookings', d.wb.money.bookings)}${row('Revenue (before tax)', usd(d.wb.money.revenue))}
${d.wb.money.spend ? row('Ad spend', usd(d.wb.money.spend)) + (d.wb.money.costPerBooking != null ? row('Cost per ad booking', usd(d.wb.money.costPerBooking)) : '') : ''}
${row('Carts left behind', d.wb.abandoned.total)}</table>`)}
${d.upcoming.length ? h('Coming up (next 7 days)') + card(`<div style="font-size:14px;line-height:1.7">${d.upcoming.map(u => `<div>${esc(u.pickup || new Date(u.t).toLocaleString('en-US', { timeZone: TZ }))} · ${esc(u.title)}${u.qty > 1 ? ' ×' + esc(u.qty) : ''} <span style="color:#a99589">${esc(u.order)}</span></div>`).join('')}</div>`) : ''}
<p style="text-align:center;margin:24px 0 0"><a href="https://backdropbarco.com/analytics.html" style="background:#3a2e28;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-size:14px">Open the live dashboard</a></p>
<p style="font-size:11px;color:#a99589;text-align:center;margin-top:16px">Days are Pacific time. Sent every morning around 8.</p>
</div></div></body></html>`;
  const subject = `Backdrop Bar · ${new Date(`${d.yesterday}T20:00:00Z`).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })}: ${ys.visitors} visitor${ys.visitors === 1 ? '' : 's'}, ${yb.bookings} booking${yb.bookings === 1 ? '' : 's'}${yb.revenue ? ', ' + usd(yb.revenue) : ''}`;
  return { subject, html };
}

async function sendSummary({ manual = false } = {}) {
  const d = await build();
  const { subject, html } = render(d);
  const to = process.env.DAILY_SUMMARY_TO || OWNER;
  const headers = { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' };
  if (!manual) headers['Idempotency-Key'] = `daily-summary-${d.today}`; // a retry can never send two
  const res = await fetch('https://api.resend.com/emails', { method: 'POST', headers, body: JSON.stringify({ from: `The Backdrop Bar <${OWNER}>`, to: [to], subject: manual ? subject + ' (sent on request)' : subject, html }) });
  if (!res.ok) {
    const detail = await res.text();
    if (detail.includes('concurrent_idempotent_requests')) return { sent: true };
    throw new Error(`Resend error: ${detail}`);
  }
  return { sent: true, to, subject };
}
module.exports = { sendSummary, build, render };
