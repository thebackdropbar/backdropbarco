// Sales tax rate for a delivery address, from California's tax agency (CDTFA).
const { UserError } = require('./core');

const API = 'https://services.maps.cdtfa.ca.gov/api/taxrate/GetRateByAddress';
const HELP = "We couldn't work out the sales tax for that address. Please check the street, city and ZIP, or email info@backdropbarco.com.";

async function rateFor(address, city, zip) {
  const url = `${API}?address=${encodeURIComponent(address)}&city=${encodeURIComponent(city)}&zip=${encodeURIComponent(zip)}`;
  let data;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (res.status === 400) throw new UserError(HELP);
    if (!res.ok) throw new Error(`CDTFA ${res.status}`);
    data = await res.json();
  } catch (err) {
    if (err instanceof UserError) throw err;
    console.error('Tax lookup failed:', err.message);
    throw new UserError("We couldn't calculate sales tax just now. Please try again in a moment.", 503);
  }
  const rates = [...new Set((data.taxRateInfo || []).map(r => r.rate))];
  // Never guess: no match, several different rates, or a nonsense value all stop the order
  if (rates.length !== 1 || !(rates[0] >= 0.07 && rates[0] <= 0.15)) throw new UserError(HELP);
  return rates[0];
}

// Rentals are taxed where delivered. Purchases where shipped; no California tax if shipped out of state.
async function ratesForOrder(c, hasRentals, hasBuys) {
  const zip = v => String(v || '').trim().slice(0, 5);
  return {
    rent: hasRentals ? await rateFor(c.address, c.city, zip(c.zip)) : 0,
    buy: hasBuys && String(c.purchaseState).toUpperCase() === 'CA' ? await rateFor(c.purchaseAddress, c.purchaseCity, zip(c.purchaseZip)) : 0
  };
}

module.exports = { rateFor, ratesForOrder };
