# Website analytics: setup (about 10 minutes)

## 1. Create the table (once)
1. Open Supabase, then your project, then **SQL Editor** > **New query**.
2. Open `analytics-setup.sql` from this zip, copy everything in it, paste it in, click **Run**.

## 2. Upload the files
Go to github.com/thebackdropbar/backdropbarco/upload/main. Unzip, drag in ONLY these files (keep the two folders), then **Commit**:
- analytics.js, analytics.html, analytics-setup.sql, ANALYTICS-SETUP.md
- index.html, product.html, cart.html, checkout.html, privacy-policy.html, netlify.toml
- netlify/functions/track.js, netlify/functions/analytics-report.js, netlify/lib/analytics-calc.js

## 3. Open your dashboard
Go to backdropbarco.com/analytics.html and sign in with the same password as your phone-bookings page.

## 4. Leave your own visits out
On each phone and computer you use, open the dashboard, scroll to the bottom, tap **Don't count my visits on this device**.

## What you will see
Visitors, visits, pages viewed, time on site, people who left right away, a day/hour/weekday breakdown, the booking funnel (visit > backdrop > cart > checkout > booked), where visitors come from, each ad, per-page views, time and exit rate, what is clicked, scroll depth, devices, and city.

## Ad links
Add this to the end of every ad's website link so each ad shows separately:
`?utm_source=facebook&utm_medium=paid_social&utm_campaign=<campaign>&utm_content=<ad-name>`

## Optional: Google Analytics
Create a GA4 property, copy the Measurement ID (starts with G-), and put it in `GA_ID` at the top of `analytics.js`.
