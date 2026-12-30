// Owner only: the numbers for analytics.html. Protected by the same ADMIN_PASSWORD as the phone-booking page.
const crypto = require('crypto');
const { PRODUCTS, UserError, db, q, post } = require('../lib/core');
const { compute } = require('../lib/analytics-calc');

const hash = v => crypto.createHash('sha256').update(String(v)).digest();
async function checkPassword(given) {
  const real = process.env.ADMIN_PASSWORD || '';
  if (real.length < 12) throw new UserError('Set ADMIN_PASSWORD (12 or more characters) in Netlify, then redeploy.', 503);
  if (!crypto.timingSafeEqual(hash(given || ''), hash(real))) {
    await new Promise(done => setTimeout(done, 1000));
    throw new UserError('Wrong password.', 401);
  }
}

exports.handler = post(async input => {
  await checkPassword(input.password);
  const days = Math.min(Math.max(parseInt(input.days, 10) || 30, 1), 180);
  const since = new Date(Date.now() - (days + 1) * 86400000).toISOString();
  const cols = 'created_at,visitor_id,session_id,type,path,source,medium,campaign,content,device,browser,country,region,city,label,value,data';
  let rows = [];
  for (let page = 0; page < 60; page++) { // up to 60,000 events
    const chunk = await db(`events?created_at=gte.${q(since)}&select=${cols}&order=created_at.asc&limit=1000&offset=${page * 1000}`);
    rows = rows.concat(chunk);
    if (chunk.length < 1000) break;
  }
  const titles = Object.fromEntries(Object.values(PRODUCTS).map(p => [p.id, p.title]));
  const result = compute(rows, { days, products: titles });
  result.truncated = rows.length >= 60000;
  result.days = days;
  return result;
});
