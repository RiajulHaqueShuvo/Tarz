# Tarz — online store

Handcrafted silk thread bangles shop with its own backend:
products, orders, stock, coupons and settings are stored in a database,
and you manage everything from the admin panel.

## Run it on your computer

Needs **Node.js 22.13 or newer** (you have Node 24).

```powershell
cd tarz
npm install
npm start
```

- Store: http://localhost:3000
- Admin panel: http://localhost:3000/admin

**First start:** the database is created with the 9 starter products, and an
admin password is generated and saved in `data/admin-password.txt`.
Log in, change the password in **Settings**, then delete that file.

## Admin panel (`/admin`)

Same look and layout as the Bornoayan admin: dark and light themes (☀ / ☾ button, remembered), Bangla menu labels, works on a phone.

| Screen | What you can do |
|---|---|
| Dashboard | Net revenue, net profit and margin this month, cost of goods, customers, repeat rate, shipped-within-48h, today's sales, orders to verify, on hold, low stock, order pipeline, 7-day sales chart, revenue by collection, sales by channel, district coverage, recent orders, best sellers |
| Orders | **Grid** or **Kanban** (drag a card to the next step), status tabs, search (order, name, phone, TrxID), *needs review* and *on hold* filters, CSV. Open an order to: move it to the next step, call or WhatsApp the customer, edit the address, hold it, add the courier cost (shows profit), print an **invoice** or **shipping label**, private note, full history |
| + New Order | Type in orders that came by phone, WhatsApp, Facebook, Instagram or in the shop. Stock is taken off like a website order |
| Products (Product Manager) | Add, edit, hide or delete products (one or many), photo upload, SKU, **cost price** (private, never sent to the website) with live discount and profit, stock **±** with full stock history |
| Finance | Per-order profit: revenue − cost of goods − courier − ad spend. Period and payment-method filters, sort by profit / revenue / margin, add monthly ad spend, CSV |
| Customers (360 Hub) | Every customer by phone number: segments (Champion, Loyal, At Risk, Hibernating, One-Time), lifetime spend, loyalty points, tags, private notes, **block** (stops website orders from that number), their orders and favourite products, WhatsApp, CSV |
| Inbox | Every customer with their chat log. Pick a template, **Send via WhatsApp** (opens WhatsApp with the text ready and logs it), or **Log reply** to save what the customer said. Messages are not received automatically |
| Canvas | Message templates with {name} {order} {total} {district}, and an audience builder (segment, district, tag, spend, days idle) with one-click WhatsApp and CSV |
| Documents | Numbered invoices, shipping labels, return slips (RMA) and supplier purchase orders. Preview, print / save as PDF, status Pending → Sent → Signed |
| Visitors | Everyone who opens the website: new/returning, pages, device, browser, approximate place, IP, and a 0–100 **bot score** with reasons. Auto-refreshes, CSV, delete one visitor's data |
| Analytics | Visitor funnel, revenue by channel per week, cohort retention, RFM segments, district sales with growth, volume vs margin, most viewed products, live activity |
| Coupons | Create discount codes (e.g. EID20 = 20% off), turn them on/off, see how often they were used |
| Settings | Shop details (printed on documents), delivery charges, free-delivery amount, bKash / Nagad / WhatsApp numbers, collections, visitor data retention, change password, **activity log** of every admin change |

Also: **returns (RMA)** from a shipped/delivered order (stock goes back, return slip made), **pre-order** products (can be ordered at 0 stock, show "ships by" date, listed on the Orders screen), up to **9 extra photos** per product, and each customer's chat and website visits in Customer 360.

**Visitor privacy:** the Visitors screen stores IP address, approximate place (looked up from the IP through ipwho.is, or ip-api.com with `GEO_PROVIDER=ipapi`, or turned off with `GEO_PROVIDER=none`) and device details. Data is deleted after the number of days set in Settings (default 90). Say this on a privacy page of the website.

How the numbers are made:
- *Net revenue* = what the customer pays. Cancelled and returned orders count as 0 and their stock goes back.
- *Cost of goods* = the product's cost price, copied onto the order when it is placed (changing a cost later never rewrites old orders).
- *Ad spend* is entered per month in Finance and shared across that month's orders by value.
- *Segments*: Champion = 3+ orders, last within 60 days · Loyal = 2+ orders · At Risk = 91–180 days since last order · Hibernating = longer · One-Time = one recent order. *Points* = 1 per ৳100.

Tips:
- Add a cost price to every product, otherwise profit looks higher than it is.
- Leave bKash or Nagad empty in Settings to hide that payment option at checkout.
- Fill in the WhatsApp number to turn on the WhatsApp chat button and order messages.
- To try every screen with fake data, use a separate data folder, never your real one:
  `DATA_DIR=./demo-data node server/seed-demo.js` then start with the same `DATA_DIR`.

## How orders work

1. The customer checks out; the server re-checks every price, discount and stock
   level (nothing from the browser is trusted), saves the order and reduces stock.
2. If a WhatsApp number is set, WhatsApp opens with the order text so the customer can send it to you.
3. The order appears in **Admin → Orders** as *Pending*. Call the customer and move it along.
4. Customers can follow their order at `/tarz-track.html` with their order number and phone.

## Files

```
tarz/
├─ server/
│  ├─ server.js     web server + public API
│  ├─ admin.js      admin API (dashboard, orders, products, finance, customers…)
│  ├─ admin-more.js admin API part 2 (visitors, analytics, inbox, templates, documents, activity)
│  ├─ visitors.js   website visitor tracking and bot score
│  ├─ documents.js  printable invoice, label, return slip, purchase order
│  ├─ orders.js     order rules (prices, stock, status changes)
│  ├─ db.js         database tables and helpers
│  ├─ seed.js       starter products (used only when the database is empty)
│  └─ seed-demo.js  fake orders for trying the admin (only on an empty demo database)
├─ public/          the website (HTML, CSS, JS, images) + admin panel
├─ data/            created on first start: tarz.db (database) + uploads/ (photos)
├─ .env.example     copy to .env to set PORT or ADMIN_PASSWORD
└─ package.json
```

**Backups:** the server saves a copy of the database every day in `data/backups/` (the last 14 days are kept). That copy is on the same computer, so now and then copy `data/backups/` and `data/uploads/` (your photos) somewhere else, like Google Drive. To restore, stop the server, copy a backup over `data/tarz.db`, and start it again.

**Before launch:** see `LAUNCH-TEST-RESULT.md`. The Privacy, Terms and Refund pages (`public/tarz-privacy.html`, `tarz-terms.html`, `tarz-refund.html`) are drafts: read them and change anything that isn't how you work.

## Putting it online

This needs a host that runs Node.js and keeps files on disk (for the database):

- **A VPS** (e.g. DigitalOcean, Hostinger VPS, or a Bangladeshi VPS): install Node 22+,
  copy the folder, run `npm install` and `npm start` (use `pm2` to keep it running),
  and put Nginx or Caddy in front for HTTPS.
- **Railway / Render / Fly.io**: deploy the folder and attach a *persistent volume*,
  then set the `DATA_DIR` environment variable to that volume's path.

Always use HTTPS in production so the admin login cookie is sent securely.

## Free preview on GitHub Pages

A copy of the website (without the server) can run on GitHub Pages, so anyone can look at the shop
at `https://riajulhaqueshuvo.github.io/Tarz/`.

- Products come from `preview/tarz-catalog.json`. After you change products or settings in the admin panel,
  run `npm run export-preview`, then commit and push — the preview updates by itself in about a minute.
- The bag works. Orders are sent **only by WhatsApp** (once the WhatsApp number is set in Settings and exported);
  nothing is saved, discount codes and order tracking are off, and there is no admin panel.
- Search engines are told not to list the preview, so it won't compete with the real store.
- The real store (orders, admin, stock) still needs Node.js hosting — see "Putting it online".
- One-time setup on GitHub: repo **Settings → Pages → Source: GitHub Actions**.
