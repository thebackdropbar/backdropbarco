// Owner only: save or remove the ad spend you type in on the analytics page (Meta does not send it to the site).
const crypto = require('crypto');
const { UserError, db, q, post } = require('../lib/core');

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
  const day = String(input.day || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(new Date(day + 'T12:00:00Z'))) throw new UserError('Pick a valid date.');
  try {
    if (input.action === 'remove') {
      await db(`ad_spend?day=eq.${q(day)}`, { method: 'DELETE' });
      return { ok: true };
    }
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) throw new UserError('Enter the amount in dollars, for example 24.50.');
    const note = String(input.note || '').slice(0, 80);
    // One entry per day: saving a day again replaces it
    await db(`ad_spend?day=eq.${q(day)}`, { method: 'DELETE' });
    await db('ad_spend', { method: 'POST', body: { day, amount: Math.round(amount * 100) / 100, note } });
    return { ok: true };
  } catch (e) {
    if (e instanceof UserError) throw e;
    if (String(e.message).includes('ad_spend')) throw new UserError('The ad spend table is not set up yet. Run analytics-setup-2.sql in Supabase first.', 503);
    throw e;
  }
});
