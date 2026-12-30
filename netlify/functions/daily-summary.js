// Runs every morning (schedule in netlify.toml) and emails the daily analytics summary.
const { sendSummary } = require('../lib/daily-summary');
exports.handler = async () => {
  try { const r = await sendSummary(); console.log('daily summary', r.subject || 'sent'); } catch (e) { console.error('daily summary failed', e.message); }
  return { statusCode: 200, body: 'ok' };
};
