// Owner only: the numbers for analytics.html. Protected by the same ADMIN_PASSWORD as the phone-booking page.
const crypto = require('crypto');
const { UserError, post } = require('../lib/core');
const { loadReport } = require('../lib/analytics-data');
const { sendSummary } = require('../lib/daily-summary');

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
  if (input.action === 'email') return sendSummary({ manual: true }); // "Email me the summary now" button
  const days = Math.min(Math.max(parseInt(input.days, 10) || 30, 1), 180);
  return loadReport(days);
});
