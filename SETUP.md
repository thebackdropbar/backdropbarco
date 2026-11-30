# Putting the update live

Do these in order. Stay on Stripe **test** keys until the test order at the end works.

## 1. Database (Supabase)
SQL Editor > New query > paste all of `supabase-setup.sql` > Run.
If it reports an error about conflicting rows, there are overlapping test bookings: delete them and run it again.

## 2. Stripe webhook (test mode)
Developers > Webhooks > Add endpoint
- URL: `https://backdropbarco.com/.netlify/functions/stripe-webhook`
- Events: `payment_intent.succeeded` and `charge.refunded`

Copy the signing secret (starts `whsec_`).

## 3. Netlify environment variables
Add `STRIPE_WEBHOOK_SECRET` with that value.
Check that `STRIPE_SECRET_KEY`, `SUPABASE_SECRET_KEY` and `RESEND_API_KEY` are still there.

## 4. GitHub
a. Unzip the update. In the repo: Add file > Upload files, drag in everything **inside** the folder
   (including the `netlify` folder), then commit.
b. Delete these old files (open the file > ... menu > Delete file). They stay open to the public until you do.
- netlify/functions/create-booking.js
- netlify/functions/cancel-booking.js
- netlify/functions/create-payment-intent.js
- netlify/functions/send-confirmation.js
- netlify/functions/send-cancellation.js
- netlify/functions/send-change-request.js
- send-confirmation.js
- email-confirmation-mockup.html

## 5. Test order (card 4242 4242 4242 4242, any future expiry and CVC)
- [ ] Order a wall about 2 weeks out. The confirmation email arrives.
- [ ] Stripe shows two payments: the rental (Succeeded) and the damage hold (Uncaptured).
- [ ] Supabase `bookings` has a row with status `confirmed`.
- [ ] Try the same wall and dates again: it is refused.
- [ ] Use the link in the email to cancel: refund appears, hold is canceled, dates open up.
- [ ] Netlify > Functions lists `scheduled-holds` as scheduled.
- [ ] https://backdropbarco.com/netlify/lib/core.js shows "not found" or the home page, not code.

## 6. Go live
- Replace the `pk_test_...` key in `checkout.html` with your `pk_live_...` key.
- Set `STRIPE_SECRET_KEY` to the live secret key.
- Create the webhook again in live mode and update `STRIPE_WEBHOOK_SECRET`. Redeploy.

## Day to day
- **Rental agreement.** The text is in `rental-agreement.html`. If you change it, also change `AGREEMENT_VERSION` in `booking-rules.js`. Phone customers sign a printed copy.
- **Opening date.** The website takes no delivery dates before `OPENS_ON` in `booking-rules.js`. Phone bookings on admin.html are not limited.
- **Selling is switched off.** To turn it on, change `SALES_OPEN = false` to `true` in `booking-rules.js`. Settle the purchase cancellation terms first.
- **Phone bookings and blocked dates:** open `/admin.html` and sign in with the `ADMIN_PASSWORD` you set in Netlify (12 or more characters). The site does not take payment, place a hold or send email for these.
- **To cancel an order yourself:** refund the rental payment **in full** in Stripe. The site then frees the dates, releases the hold and emails the customer.
- **After each return:** in Stripe, open "Damage hold — TBB-..." and Cancel it (release) or Capture (for damage).
  It is not released automatically when items come back; left alone it only expires.
- **"ACTION NEEDED" emails:** a hold failed; contact the customer before delivery.
- **Purchases** are never refunded automatically.
- **Own more than one of an item?** Add `inventory: 2` to it in `products.js`.
- **Delivery ZIP codes** are in `zips.js`.
