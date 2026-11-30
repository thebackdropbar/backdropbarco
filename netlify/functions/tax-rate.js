// Lets checkout show the right sales tax before the customer pays.
const { UserError, post } = require('../lib/core');
const { ratesForOrder } = require('../lib/tax');

exports.handler = post(async ({ customer, hasRentals, hasBuys }) => {
  const c = {};
  ['address', 'city', 'zip', 'purchaseAddress', 'purchaseCity', 'purchaseState', 'purchaseZip']
    .forEach(k => { c[k] = String((customer && customer[k]) || '').trim().slice(0, 200); });
  if (hasRentals && !(c.address && c.city && c.zip)) throw new UserError('Please enter your delivery address.');
  if (hasBuys && !(c.purchaseAddress && c.purchaseCity && c.purchaseState && c.purchaseZip)) throw new UserError('Please enter your shipping address.');
  return ratesForOrder(c, !!hasRentals, !!hasBuys);
});
