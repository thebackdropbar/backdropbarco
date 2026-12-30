/* Engagement tracking for The Backdrop Bar.
   Records anonymous visits (pages, clicks, scrolling, time on page, where visitors came from) so the owner can
   see them on analytics.html. No names, emails, phone numbers or IP addresses are collected.
   Optional: paste a Google Analytics 4 Measurement ID (looks like G-XXXXXXXXXX) between the quotes to turn it on. */
(function () {
  var GA_ID = '';

  // Skip the owner's own visits (switched on from analytics.html) and anyone sending Do Not Track / Global Privacy Control
  try { if (localStorage.getItem('tbb_owner') === '1') return; } catch (e) {}
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;

  var ENDPOINT = '/.netlify/functions/track';
  var SESSION_GAP = 30 * 60 * 1000;

  function rid() {
    var a = new Uint8Array(12), s = '';
    try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < 12; i++) a[i] = Math.floor(Math.random() * 256); }
    for (var j = 0; j < a.length; j++) s += (a[j] % 36).toString(36);
    return s;
  }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // Where did this visit come from?
  function attribution() {
    var p = new URLSearchParams(location.search);
    var src = p.get('utm_source'), med = p.get('utm_medium');
    var a = { s: src || '', m: med || '', c: p.get('utm_campaign') || '', x: p.get('utm_content') || '' };
    if (!a.s) {
      var host = '';
      try { host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; } catch (e) {}
      if (host === location.hostname.replace(/^www\./, '')) host = '';
      if (p.get('fbclid')) { a.s = /instagram/.test(host) ? 'instagram' : 'facebook'; a.m = 'social'; }
      else if (/(^|\.)instagram\.com$/.test(host)) { a.s = 'instagram'; a.m = 'social'; }
      else if (/(^|\.)facebook\.com$|^fb\.com$/.test(host)) { a.s = 'facebook'; a.m = 'social'; }
      else if (/google\.|bing\.|duckduckgo\.|yahoo\./.test(host)) { a.s = host.split('.').slice(-2, -1)[0]; a.m = 'organic'; }
      else if (host) { a.s = host; a.m = 'referral'; }
      else { a.s = 'direct'; a.m = 'none'; }
    }
    if (!a.m) a.m = 'none';
    return a;
  }

  var now = Date.now();
  var vid = get('tbb_v'), returning = !!vid;
  if (!vid) { vid = rid(); set('tbb_v', vid); }
  var S = null;
  try { S = JSON.parse(get('tbb_s') || 'null'); } catch (e) {}
  if (!S || !S.id || now - S.last > SESSION_GAP) S = { id: rid(), a: attribution(), last: now };
  S.last = now; set('tbb_s', JSON.stringify(S));

  var ua = navigator.userAgent || '';
  var device = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop';
  var browser = /Instagram/i.test(ua) ? 'Instagram app' : /FBAN|FBAV/i.test(ua) ? 'Facebook app' : /Edg\//.test(ua) ? 'Edge' :
    /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
  var path = location.pathname;

  var queue = [], timer = null;
  function send(type, extra) {
    var e = { t: type, sid: S.id, vid: vid, p: path, s: S.a.s, m: S.a.m, c: S.a.c, x: S.a.x, d: device, b: browser, w: screen.width };
    for (var k in extra) e[k] = extra[k];
    queue.push(e);
    S.last = Date.now(); set('tbb_s', JSON.stringify(S));
    if (queue.length >= 8) flush(); else if (!timer) timer = setTimeout(flush, 2500);
  }
  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!queue.length) return;
    var body = JSON.stringify({ events: queue.splice(0, 20) });
    try {
      if (!(navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain' })))) {
        fetch(ENDPOINT, { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'text/plain' } });
      }
    } catch (e) {}
  }

  // Page view (product pages also record which backdrop)
  var pv = { ref: document.referrer || '', k: returning ? { ret: 1 } : null };
  if (/product\.html$/.test(path)) pv.l = new URLSearchParams(location.search).get('product') || '';
  send('pageview', pv);

  // Active time on the page: counts only while the tab is visible and the visitor has done something in the last 30 seconds
  var active = 0, lastInput = Date.now(), reported = 0;
  ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'].forEach(function (n) {
    addEventListener(n, function () { lastInput = Date.now(); }, { passive: true });
  });
  setInterval(function () { if (document.visibilityState === 'visible' && Date.now() - lastInput < 30000) active++; }, 1000);
  function reportTime() {
    var d = active - reported;
    if (d > 0) { reported = active; send('engage', { v: d }); }
    flush();
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') reportTime(); });
  addEventListener('pagehide', reportTime);

  // How far down the page they scroll
  var marks = { 25: 0, 50: 0, 75: 0, 100: 0 };
  function onScroll() {
    var el = document.documentElement, h = el.scrollHeight - innerHeight;
    var pct = h <= 0 ? 100 : Math.round(((scrollY || el.scrollTop) / h) * 100);
    [25, 50, 75, 100].forEach(function (m) { if (!marks[m] && pct >= m - (m === 100 ? 3 : 0)) { marks[m] = 1; send('scroll', { l: String(m) }); } });
  }
  addEventListener('scroll', onScroll, { passive: true });
  setTimeout(onScroll, 1200);

  // What they click: buttons, links and anything marked as clickable. Text typed into forms is never recorded.
  document.addEventListener('click', function (ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest('a,button,[role=button],input[type=submit],input[type=button],summary,[data-track]') : null;
    if (!el) return;
    var label = el.getAttribute('data-track') || el.getAttribute('aria-label') || el.id || '';
    if (!label && el.tagName !== 'INPUT') label = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!label && el.tagName === 'A') label = el.getAttribute('href') || '';
    label = label.slice(0, 50);
    if (!label) return;
    var href = el.tagName === 'A' ? (el.getAttribute('href') || '') : '';
    var k = null;
    if (href) { k = { href: href.split('?')[0].split('#')[0].slice(0, 100) }; if (/^(tel|mailto):/.test(href)) label = href.split(':')[0] + ' link'; }
    send('click', { l: label, k: k });
  }, true);

  // Business events from the site's own code (add to cart, purchase and so on).
  // Items added to the cart and the order number of a booking are kept so the dashboard can show abandoned carts and revenue per ad.
  var prior = window.tbbTrack;
  function track(name, data, eventId) {
    try {
      var k = null;
      if (name === 'AddToCart' && data) k = { n: String(data.content_name || '').slice(0, 80), id: String((data.content_ids && data.content_ids[0]) || '').slice(0, 60) };
      else if (name === 'Purchase' && eventId) k = { oid: String(eventId).slice(0, 40) };
      send('event', { l: String(name), v: data && data.value, k: k });
    } catch (e) {}
    if (typeof prior === 'function') return prior.apply(this, arguments);
  }
  try {
    // If the pixel file sets window.tbbTrack later, keep ours in front of it
    Object.defineProperty(window, 'tbbTrack', { configurable: true, get: function () { return track; }, set: function (fn) { if (fn !== track) prior = fn; } });
  } catch (e) { window.tbbTrack = track; }

  // What the site's server says: which dates people check, whether they were free, and anything that fails at checkout
  var seenChecks = {};
  var realFetch = window.fetch;
  if (typeof realFetch === 'function') {
    window.fetch = function (input, init) {
      var req = realFetch.apply(this, arguments);
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var m = /\/\.netlify\/functions\/([a-z0-9-]+)/.exec(url);
        if (m && m[1] !== 'track') {
          var fn = m[1], body = null;
          try { body = init && typeof init.body === 'string' ? JSON.parse(init.body) : null; } catch (e) {}
          req.then(function (res) {
            return res.clone().json().catch(function () { return null; }).then(function (j) {
              // The page also asks about "now to two years out" to cross off booked days: that is not a visitor choosing a date
              if (fn === 'check-availability' && body && body.product_id && body.pickup_datetime && (!body.return_datetime || new Date(body.return_datetime) - new Date(body.pickup_datetime) < 45 * 86400000)) {
                var key = body.product_id + '|' + body.pickup_datetime + '|' + body.return_datetime + '|' + (res.ok && j && j.available ? 1 : 0);
                if (!seenChecks[key]) {
                  seenChecks[key] = 1;
                  send('event', { l: 'DateCheck', k: { p: String(body.product_id).slice(0, 60), f: String(body.pickup_datetime).slice(0, 40), t: String(body.return_datetime || '').slice(0, 40), a: res.ok && j && j.available ? 1 : 0 } });
                }
              } else if (!res.ok) {
                send('event', { l: 'SiteError', k: { fn: fn, st: res.status, m: String((j && j.error) || '').slice(0, 120) } });
              }
            });
          }).catch(function () {});
        }
      } catch (e) {}
      return req;
    };
  }

  // Delivery ZIP codes people type: inside the delivery area or not (shows where to expand). Only the 5 digits are kept.
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || t.id !== 'zip') return;
    var z = String(t.value || '').replace(/\D/g, '').slice(0, 5);
    if (z.length !== 5 || typeof VALID_ZIPS === 'undefined' || !VALID_ZIPS.has) return;
    send('event', { l: VALID_ZIPS.has(z) ? 'ZipInArea' : 'ZipOutOfArea', k: { z: z } });
  }, true);

  // Optional Google Analytics 4
  if (GA_ID) {
    var g = document.createElement('script'); g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
    document.head.appendChild(g);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date()); gtag('config', GA_ID, { anonymize_ip: true });
  }
})();
