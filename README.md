# CardLedger

**Know your profit on every card.** CardLedger is a web app for side-hustle sports card sellers. It tracks what you paid for every card, tells you the list price you need to hit your margin after platform fees and shipping, and shows real profit and the stock that's sitting too long.

**Live app:** https://cardledger-app.netlify.app

## Features

- **Dashboard:** money tied up in inventory, profit for the last 30 days, return on cost, stuck stock, profit by month, best flips, and underpriced listings
- **Inventory:** add, edit, search, filter and sort raw and graded cards; mark cards sold with fees filled in automatically and profit shown before saving
- **Price calculator:** the list price needed for a target return, and what you actually keep on any offer
- **Settings:** your own fee rates, shipping cost, target return and aging threshold
- **CSV import and export**, plus a one-click sample inventory for demos
- **Accounts:** email and password sign-in; each seller's data is private (Postgres row-level security)

## Tech stack

- Plain HTML, CSS and JavaScript (no build step)
- [Supabase](https://supabase.com) for authentication and the Postgres database
- Hosted on [Netlify](https://netlify.com)

## Project structure

```
index.html            page markup
styles.css            styles
app.js                app logic (auth, dashboard, inventory, pricing, CSV)
supabase-schema.sql   database tables and row-level security policies
netlify.toml          Netlify settings
```

## Run it yourself

1. Create a Supabase project and run `supabase-schema.sql` in its SQL editor.
2. Put your project URL and publishable key at the top of `app.js`.
3. Serve the folder with any static host, or deploy it to Netlify.

The publishable key is meant to be public; row-level security keeps each user's data private.

## Author

Joseph Lozoraitis, Florida Atlantic University (ISM 4421)
