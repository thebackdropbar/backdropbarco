// Shared server helpers: database (Supabase), Stripe, request/response handling.
const PRODUCTS = require('../../products.js');
const VALID_ZIPS = require('../../zips.js');
const Rules = require('../../booking-rules.js');

const SUPABASE_URL = 'https://bedfyhwhkhsrxbtzpowq.supabase.co';

class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const stripe = () => require('stripe')(process.env.STRIPE_SECRET_KEY);

async function db(path, { method = 'GET', body } = {}) {
  const key = process.env.SUPABASE_SECRET_KEY;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`Database error ${res.status}: ${text}`);
    err.conflict = res.status === 409 || text.includes('23P01'); // dates already taken
    throw err;
  }
  return text ? JSON.parse(text) : [];
}

const q = encodeURIComponent;
const getOrder = async orderNumber => (await db(`orders?order_number=eq.${q(orderNumber)}`))[0];
const updateOrder = (orderNumber, fields, extraFilter = '') =>
  db(`orders?order_number=eq.${q(orderNumber)}${extraFilter}`, { method: 'PATCH', body: fields });
const setBookings = (orderNumber, status) =>
  db(`bookings?order_number=eq.${q(orderNumber)}`, { method: 'PATCH', body: { status } });

// Only someone holding the secret link from the confirmation email can see or cancel an order
async function authorizedOrder(orderNumber, token) {
  const crypto = require('crypto');
  const order = orderNumber && token ? await getOrder(String(orderNumber)) : null;
  const a = Buffer.from(String(token || '')), b = Buffer.from(String((order && order.token) || ''));
  if (!order || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new UserError('We could not find that reservation. Please use the link in your confirmation email, or email info@backdropbarco.com.', 404);
  }
  return order;
}

// Wraps a function: POST only, JSON in and out, no internal error details sent to visitors
const post = fn => async event => {
  const reply = (statusCode, data) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
  try {
    let input;
    try { input = JSON.parse(event.body || '{}') || {}; } catch (e) { throw new UserError('Invalid request.'); }
    return reply(200, await fn(input, event));
  } catch (err) {
    if (err instanceof UserError) return reply(err.status, { error: err.message });
    console.error(err);
    return reply(500, { error: 'Something went wrong on our end. Please try again, or email info@backdropbarco.com.' });
  }
};

module.exports = { PRODUCTS, VALID_ZIPS, Rules, UserError, stripe, db, q, getOrder, updateOrder, setBookings, authorizedOrder, post };
