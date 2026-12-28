// All outgoing email. Every customer-supplied value is escaped.
const Rules = require('../../booking-rules.js');
const OWNER = 'info@backdropbarco.com';
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = cents => `$${(cents / 100).toFixed(2)}`;

async function send({ to, bcc, replyTo, subject, html, key }) {
  const headers = { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' };
  if (key) headers['Idempotency-Key'] = key; // stops duplicate emails if a step is retried
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers,
    body: JSON.stringify({ from: `The Backdrop Bar <${OWNER}>`, to: [to], bcc: bcc ? [bcc] : undefined, reply_to: replyTo, subject, html })
  });
  if (res.ok) return;
  const detail = await res.text();
  if (detail.includes('concurrent_idempotent_requests')) return; // the same email is already being sent
  throw new Error(`Resend error: ${detail}`);
}

const section = (label, inner) => `<tr><td style="background:#fdf8f3;padding:0 40px 28px;">
<div style="font-size:9px;letter-spacing:0.22em;text-transform:uppercase;color:#a99589;margin-bottom:12px;">${label}</div>
<div style="background:white;border:1px solid rgba(201,180,154,0.25);border-radius:10px;padding:18px 24px;font-size:12px;color:#7a6a60;line-height:2;">${inner}</div></td></tr>`;

const layout = (eyebrow, headline, intro, body) => `<!DOCTYPE html><html><head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#f0ebe4;font-family:'Helvetica Neue',Arial,sans-serif;font-weight:300;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0ebe4;padding:32px 0;"><tr><td align="center">
<table width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;">
<tr><td style="background:#3a2e28;padding:32px 40px;text-align:center;border-radius:14px 14px 0 0;">
<img src="https://backdropbarco.com/logo.png" alt="The Backdrop Bar Co." style="height:60px;width:auto;" />
<div style="font-size:10px;letter-spacing:0.24em;text-transform:uppercase;color:#c9b49a;margin-top:16px;">${eyebrow}</div></td></tr>
<tr><td style="background:#fdf8f3;padding:36px 40px 28px;text-align:center;">
<div style="font-family:Georgia,serif;font-size:24px;color:#3a2e28;margin-bottom:10px;">${headline}</div>
<div style="font-size:13px;color:#7a6a60;line-height:1.8;">${intro}</div></td></tr>
${body}
<tr><td style="background:#3a2e28;padding:26px 40px;text-align:center;border-radius:0 0 14px 14px;font-size:10px;color:#a99589;line-height:1.9;">
<a href="mailto:${OWNER}" style="color:#fdf8f3;">${OWNER}</a> · <a href="tel:+15105523621" style="color:#fdf8f3;">(510) 552-3621</a> · <a href="https://www.instagram.com/thebackdropbarco/" style="color:#fdf8f3;">@thebackdropbarco</a><br>
The Backdrop Bar · Bay Area, California · backdropbarco.com</td></tr>
</table></td></tr></table></body></html>`;

const itemsHtml = order => order.items.map(i => `<div style="margin-bottom:12px;">
<span style="font-family:Georgia,serif;font-size:15px;color:#3a2e28;">${esc(i.title)}</span><br>
${i.variant ? `${esc(i.variant)} · ` : ''}Qty ${esc(i.qty)}${i.mode === 'buy' ? ' · Purchase' : ''}
${i.notes ? `<br>Arrangement: ${esc(i.notes)}` : ''}
${i.mode === 'buy' ? '' : `<br>Needed: ${esc(i.pickup)}<br>Return: ${esc(i.ret)}<br>${esc(i.duration)}`}</div>`).join('');

const totalsHtml = t => `Subtotal: ${money(t.subtotal)}<br>Sales tax: ${money(t.tax)}<br>${t.shipping ? `Shipping: ${money(t.shipping)}<br>` : ''}<strong style="color:#3a2e28;">Total paid: ${money(t.total)}</strong>`;

const detailsHtml = c => `<strong style="color:#3a2e28;">${esc(c.firstName)} ${esc(c.lastName)}</strong><br>
${c.address ? `Delivery: ${esc(c.address)}, ${esc(c.city)}, CA ${esc(c.zip)}<br>` : ''}
${c.purchaseAddress ? `Ship purchases to: ${esc(c.purchaseAddress)}, ${esc(c.purchaseCity)}, ${esc(c.purchaseState)} ${esc(c.purchaseZip)}<br>` : ''}
${esc(c.phone)}<br>${esc(c.email)}`;

function confirmation(order) {
  const t = order.totals, c = order.customer;
  const manage = `https://backdropbarco.com/manage.html?order=${encodeURIComponent(order.order_number)}&t=${encodeURIComponent(order.token)}`;
  const hold = !t.hold ? '' : order.hold_status === 'active'
    ? section('Damage Hold', `A ${money(t.hold)} damage hold has been placed on your card. This is not a charge. It will be released within 5–7 days after your items are returned in good condition. Card holds expire after a few days, so if your event is further out we will place it again about 2 days before delivery.`)
    : section('Damage Hold', `We could not place the ${money(t.hold)} damage hold on your card. We will contact you to arrange it before delivery.`);
  return send({
    to: c.email, bcc: OWNER, key: `confirm-${order.order_number}`,
    subject: `✨ Booking Confirmed — ${order.order_number}`,
    html: layout('Booking Confirmation', `You're all set, ${esc(c.firstName)}!`,
      `Your order <strong>${esc(order.order_number)}</strong> is confirmed and your payment has been processed.`,
      (order.items.some(i => i.mode === 'buy') ? section('Shipping Time', Rules.SHIP_NOTICE) : '') +
      section('Your Order', itemsHtml(order)) + section('Payment', totalsHtml(t)) + hold +
      section('Details', detailsHtml(c)) +
      section('Cancellation Policy', `10+ days before event — full refund<br>2–10 days before event — 50% refund<br>Within 48 hours — no refund<br>${t.rent ? '<a href="https://backdropbarco.com/rental-agreement.html" style="color:#a32d2d;">Read the Rental Agreement you accepted</a><br>' : ''}${t.rent ? `<a href="${manage}" style="color:#a32d2d;">View or cancel your reservation</a>` : 'Questions about a purchase? Reply to this email.'}`))
  });
}

async function cancellation(order, refundCents, notes) {
  const c = order.customer;
  const body = section('Cancelled Reservation', `Order ${esc(order.order_number)}<br>${itemsHtml(order)}`) +
    section('Refund', `${refundCents ? `${money(refundCents)} has been refunded to your original card. It typically appears within 5–10 business days.` : 'No refund is due under the cancellation policy.'}${order.totals.buy ? '<br>Purchased items are not included. We will contact you about them.' : ''}`);
  await send({ to: c.email, key: `cancel-${order.order_number}`, subject: `Cancellation Confirmed — ${order.order_number}`,
    html: layout('Cancellation Confirmation', `Your reservation has been cancelled, ${esc(c.firstName)}.`, "We're sorry to see you go.", body) });
  await send({ to: OWNER, replyTo: c.email, key: `cancel-owner-${order.order_number}`, subject: `Reservation Cancelled — ${order.order_number}`,
    html: layout('Owner Notice', 'A reservation was cancelled', notes.map(esc).join('<br>'), body + section('Customer', detailsHtml(c))) });
}

const alertOwner = (order, message, key) => send({
  to: OWNER, replyTo: order.customer.email, key, subject: `ACTION NEEDED — ${order.order_number}`,
  html: layout('Owner Notice', 'Action needed', esc(message), section('Order', itemsHtml(order)) + section('Customer', detailsHtml(order.customer)))
});

module.exports = { confirmation, cancellation, alertOwner, esc };
