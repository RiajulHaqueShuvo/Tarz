/* ==========================================================
   TARZ — web server + public API
   Start with:  npm start      (then open http://localhost:3000)
   Admin API lives in admin.js, order logic in orders.js
   ========================================================== */
const express = require("express");
const compression = require("compression");
const fs = require("fs");
const path = require("path");
const { db, UPLOAD_DIR, DATA_DIR, getSettings, productOut, seed } = require("./db");
const { HttpError, str, normPhone, orderOut, createOrder } = require("./orders");
const admin = require("./admin");
const { recordVisit, purgeOld } = require("./visitors");

seed();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, "..", "public");

app.disable("x-powered-by");
// How many proxies (Railway, Render, Nginx, Cloudflare…) sit in front of the app. Used to find the visitor's real IP for rate limits.
// 1 is right on most hosts. Set TRUST_PROXY=0 if people reach this server directly with no proxy in front.
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));
app.use(compression());
app.use(express.json({ limit: "8mb" }));
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join("; ");
app.use((req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy": CSP, "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()" });
  if (req.secure) res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");   // only once the site is on HTTPS
  next();
});

// Simple in-memory rate limiter
const hits = new Map();
function limit(name, max, windowMs) {
  return (req, res, next) => {
    const key = name + ":" + req.ip;
    const now = Date.now();
    const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (arr.length >= max) return res.status(429).json({ error: "Too many attempts. Please wait a few minutes and try again." });
    arr.push(now); hits.set(key, arr); next();
  };
}

function publicSettings() {
  const s = getSettings();
  return {
    freeShippingOver: s.freeShippingOver,
    shipping: { inside: s.shippingInside, outside: s.shippingOutside },
    bkashNumber: s.bkashNumber, nagadNumber: s.nagadNumber, whatsappNumber: s.whatsappNumber,
    sizes: s.sizes, collections: s.collections, colors: s.colors,
    shopName: s.shopName, shopPhone: s.shopPhone, shopEmail: s.shopEmail, shopAddress: s.shopAddress, facebookUrl: s.facebookUrl, instagramUrl: s.instagramUrl
  };
}

/* ==========================================================
   PUBLIC API
   ========================================================== */
app.get("/api/bootstrap", (req, res) => {
  const products = db.prepare("SELECT * FROM products WHERE active = 1 ORDER BY id").all().map(productOut);
  res.set("Cache-Control", "no-store").json({ products, settings: publicSettings() });
});

app.post("/api/coupons/check", limit("coupon", 30, 10 * 60e3), (req, res) => {
  const code = str(req.body?.code, 30).toUpperCase();
  const c = db.prepare("SELECT code, percent FROM coupons WHERE code = ? AND active = 1").get(code);
  if (!c) return res.status(404).json({ error: "That code isn't valid." });
  res.json(c);
});

app.post("/api/orders", limit("order", 10, 10 * 60e3), (req, res) => {
  const order = createOrder(req.body);
  console.log(`🛍  New order ${order.id} — ${order.name}, ৳${order.total}`);
  res.status(201).json(orderOut(order));
});

// Website visitor tracking (Admin → Visitors / Analytics). Never breaks the shop: always answers 202.
// sendBeacon posts text/plain, so the body is parsed here.
app.post("/api/visit", express.text({ type: "*/*", limit: "8kb" }), limit("visit", 90, 60e3), (req, res) => {
  try { if (typeof req.body === "string") req.body = JSON.parse(req.body || "{}"); } catch { req.body = {}; }
  let id = null;
  try { id = recordVisit(req); } catch (e) { console.error("visit:", e.message); }
  res.status(202).json({ ok: !!id, vid: id || undefined });
});
setTimeout(function purge() {
  try { const n = purgeOld(getSettings().visitorRetentionDays); if (n) console.log(`Removed ${n} old visitors`); } catch (e) { console.error(e.message); }
  setTimeout(purge, 864e5).unref();
}, 5000).unref();

app.get("/api/orders/track", limit("track", 30, 10 * 60e3), (req, res) => {
  const id = str(req.query.id, 30).toUpperCase();
  const phone = normPhone(req.query.phone);
  const o = db.prepare("SELECT * FROM orders WHERE id = ? AND phone = ?").get(id, phone);
  if (!o) return res.status(404).json({ error: "We couldn't find an order with that number and phone. Please check and try again." });
  res.json(orderOut(o));
});

/* ==========================================================
   ADMIN
   ========================================================== */
app.use("/api/admin", admin.router);

/* ==========================================================
   SEO: robots.txt, sitemap.xml, product share previews
   ========================================================== */
const origin = req => `${req.protocol}://${req.get("host")}`;
const PAGES = ["tarz.html", "tarz-shop.html", "tarz-track.html", "tarz-privacy.html", "tarz-terms.html", "tarz-refund.html"];
app.get("/robots.txt", (req, res) => {
  res.type("text/plain").send(`User-agent: *\nDisallow: /admin/\nDisallow: /api/\nDisallow: /tarz-cart.html\nDisallow: /tarz-checkout.html\n\nSitemap: ${origin(req)}/sitemap.xml\n`);
});
app.get("/sitemap.xml", (req, res) => {
  const o = origin(req);
  const urls = [...PAGES.map(p => `${o}/${p}`), ...db.prepare("SELECT id FROM products WHERE active = 1 ORDER BY id").all().map(p => `${o}/tarz-product.html?id=${p.id}`)];
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${u.replace(/&/g, "&amp;")}</loc></url>`).join("\n")}\n</urlset>\n`);
});
// Facebook / WhatsApp read the page without running its JavaScript, so the product's name, text and photo are put in the HTML here.
const escAttr = v => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const PAGE_RE = /^\/(tarz[\w-]*\.html)$/;
app.get(PAGE_RE, (req, res, next) => {
  const name = PAGE_RE.exec(req.path)[1], file = path.join(PUBLIC, name);
  if (!fs.existsSync(file)) return next();
  const o = origin(req);
  let html = fs.readFileSync(file, "utf8")
    .replace(/<meta property="og:image" content="\/([^"]*)">/, (m, img) => `<meta property="og:image" content="${escAttr(o + "/" + img)}">\n<meta property="og:url" content="${escAttr(o + req.originalUrl)}">`);
  const p = name === "tarz-product.html" && db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(Number(req.query.id) || 0);
  if (p) {
  const title = `${p.name} — Tarz`, desc = String(p.desc || "").slice(0, 200);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escAttr(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escAttr(desc)}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${escAttr(title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${escAttr(desc)}">`)
    .replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${escAttr(o + "/" + p.img)}">`)
    .replace(/<meta property="og:type" content="[^"]*">/, `<meta property="og:type" content="product">`);
  }
  res.set("Cache-Control", "no-cache").type("html").send(html);
});

/* ==========================================================
   STATIC FILES
   ========================================================== */
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "30d", immutable: true }));
// Pages are always checked for a newer version; CSS/JS for 1 hour; photos for 7 days.
app.use(express.static(PUBLIC, {
  extensions: ["html"],
  setHeaders(res, file) {
    if (/\.html$/.test(file)) res.set("Cache-Control", "no-cache");
    else if (/\.(jpe?g|png|webp|svg|ico)$/i.test(file)) res.set("Cache-Control", "public, max-age=604800");
    else res.set("Cache-Control", "public, max-age=3600");
  }
}));
app.get("/admin", (req, res) => res.redirect("/admin/"));
app.use((req, res) => res.status(404).set("Cache-Control", "no-cache").sendFile(path.join(PUBLIC, "tarz-404.html")));

// Errors → JSON
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Upload is too large." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid request." });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
});

/* ==========================================================
   AUTOMATIC BACKUP: a copy of the database every day in data/backups (last 14 kept)
   Copy the backups folder (and data/uploads) to Google Drive or your computer now and then.
   ========================================================== */
const BACKUP_DIR = path.join(DATA_DIR, "backups");
function backup() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const day = new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10);       // Bangladesh date
    const file = path.join(BACKUP_DIR, `tarz-${day}.db`);
    if (!fs.existsSync(file)) {
      db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
      console.log("Backup saved:", path.basename(file));
    }
    const old = fs.readdirSync(BACKUP_DIR).filter(n => /^tarz-\d{4}-\d{2}-\d{2}\.db$/.test(n)).sort().slice(0, -14);
    for (const n of old) fs.unlinkSync(path.join(BACKUP_DIR, n));
  } catch (e) { console.error("Backup failed:", e.message); }
}
setTimeout(function daily() { backup(); setTimeout(daily, 36e5).unref(); }, 10e3).unref();   // checks every hour, makes one per day

app.listen(PORT, () => console.log(`\n✦ Tarz is running → http://localhost:${PORT}\n  Admin panel     → http://localhost:${PORT}/admin\n`));
