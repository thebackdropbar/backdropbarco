/* Meta Pixel for The Backdrop Bar ads.
   Paste your Pixel ID between the quotes on the next line. While it is empty, this file does nothing. */
(function () {
  var PIXEL_ID = '2204175687137614';

  // Safe no-op so pages can always call tbbTrack(...)
  window.tbbTrack = function () {};
  if (!PIXEL_ID) return;
  // Respect Global Privacy Control and Do Not Track: do not load the Pixel at all
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;

  !function (f, b, e, v, n, t, s) {
    if (f.fbq) return;
    n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    if (!f._fbq) f._fbq = n;
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
    t = b.createElement(e); t.async = true; t.src = v;
    s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
  }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');

  // Do not let Meta scrape names, emails or phone numbers from our forms
  fbq('set', 'autoConfig', false, PIXEL_ID);
  fbq('init', PIXEL_ID);
  fbq('track', 'PageView');

  window.tbbTrack = function (eventName, data, eventId) {
    try {
      if (eventId) fbq('track', eventName, data || {}, { eventID: String(eventId) });
      else fbq('track', eventName, data || {});
    } catch (e) {}
  };

  var path = location.pathname;
  try {
    if (/product\.html$/.test(path)) {
      var pid = new URLSearchParams(location.search).get('product');
      if (pid) tbbTrack('ViewContent', { content_ids: [pid], content_type: 'product' });
    }
    if (/checkout\.html$/.test(path)) {
      var cart = JSON.parse(localStorage.getItem('tbb_cart') || '[]');
      if (cart.length) {
        var value = cart.reduce(function (sum, i) { return sum + (Number(i.price) || 0) * (Number(i.qty) || 1); }, 0);
        tbbTrack('InitiateCheckout', {
          content_ids: cart.map(function (i) { return i.productId; }),
          content_type: 'product', num_items: cart.length, value: value, currency: 'USD'
        });
      }
    }
  } catch (e) {}
})();
