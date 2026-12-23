/* ==========================================================
   TARZ — database (SQLite, built into Node 22.13+)
   ========================================================== */
const { DatabaseSync } = require("node:sqlite");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, "data"));
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, "tarz.db"));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  old_price INTEGER,
  img TEXT NOT NULL,
  collection TEXT NOT NULL,
  color TEXT NOT NULL,
  tag TEXT,
  stock INTEGER NOT NULL DEFAULT 0,
  rating REAL NOT NULL DEFAULT 5,
  reviews INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'pending',
  name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT,
  district TEXT NOT NULL, area TEXT NOT NULL, address TEXT NOT NULL, note TEXT,
  zone TEXT NOT NULL, payment TEXT NOT NULL, trx TEXT,
  coupon TEXT, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0,
  shipping INTEGER NOT NULL, total INTEGER NOT NULL,
  admin_note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER,
  name TEXT NOT NULL, img TEXT, price INTEGER NOT NULL, size TEXT NOT NULL, qty INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY,
  percent INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);

CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_items_order    ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_events_order   ON order_events(order_id);
`);

/* ---------------- upgrades (safe to run every start) ---------------- */
function addColumn(table, col, def) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
addColumn("products", "cost_price", "INTEGER");                         // what one piece costs you (private)
addColumn("products", "sku", "TEXT");
addColumn("order_items", "cost", "INTEGER NOT NULL DEFAULT 0");          // cost copied onto the order when placed
addColumn("orders", "courier_cost", "INTEGER NOT NULL DEFAULT 0");       // what the courier charges you
addColumn("orders", "source", "TEXT NOT NULL DEFAULT 'website'");        // website / phone / whatsapp / facebook / instagram / shop
addColumn("orders", "on_hold", "INTEGER NOT NULL DEFAULT 0");
addColumn("orders", "visitor_id", "TEXT");                               // which website visitor placed it (for the funnel)
addColumn("products", "images", "TEXT NOT NULL DEFAULT '[]'");           // extra photos (the main one stays in img)
addColumn("products", "preorder", "INTEGER NOT NULL DEFAULT 0");         // can be ordered when stock is 0
addColumn("products", "eta", "TEXT");                                    // pre-order: expected ship date YYYY-MM-DD
db.exec(`
CREATE TABLE IF NOT EXISTS stock_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  change INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ad_spend (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month TEXT NOT NULL,              -- YYYY-MM
  amount INTEGER NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS customer_notes (
  phone TEXT PRIMARY KEY,
  note TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  blocked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS visitors (
  id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, browser_ids TEXT NOT NULL DEFAULT '[]',
  first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, visit_count INTEGER NOT NULL DEFAULT 1, pageviews INTEGER NOT NULL DEFAULT 0,
  ip TEXT, ips TEXT NOT NULL DEFAULT '[]', ip_checked TEXT, city TEXT, region TEXT, country TEXT, country_code TEXT, isp TEXT, ip_timezone TEXT,
  hosting INTEGER NOT NULL DEFAULT 0, proxy INTEGER NOT NULL DEFAULT 0,
  device_type TEXT, browser TEXT, os TEXT, bot_name TEXT, user_agent TEXT, screen TEXT, timezone TEXT, language TEXT, referrer TEXT,
  interacted INTEGER NOT NULL DEFAULT 0, bot_score INTEGER NOT NULL DEFAULT 0, bot_reasons TEXT NOT NULL DEFAULT '[]', signals TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS pageviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, visitor_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  visit_no INTEGER NOT NULL, path TEXT NOT NULL, title TEXT, referrer TEXT, ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS site_events (           -- add to bag, start checkout …
  id INTEGER PRIMARY KEY AUTOINCREMENT, visitor_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  type TEXT NOT NULL, product_id INTEGER, ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (              -- the Inbox: what you sent and the replies you logged
  id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL, dir TEXT NOT NULL, channel TEXT NOT NULL, text TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'whatsapp', body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, ref TEXT NOT NULL, recipient TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending',
  data TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (datetime('now')), action TEXT NOT NULL, what TEXT NOT NULL, details TEXT
);
CREATE INDEX IF NOT EXISTS idx_pv_visitor ON pageviews(visitor_id);
CREATE INDEX IF NOT EXISTS idx_pv_ts ON pageviews(ts);
CREATE INDEX IF NOT EXISTS idx_ev_ts ON site_events(ts);
CREATE INDEX IF NOT EXISTS idx_visitors_last ON visitors(last_seen);
CREATE INDEX IF NOT EXISTS idx_msg_phone ON messages(phone);
CREATE INDEX IF NOT EXISTS idx_stock_product ON stock_history(product_id);
CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(phone);
`);

/* ---------------- helpers ---------------- */
// Run fn in one transaction. A tx inside another tx just joins the outer one.
function tx(fn) {
  if (db.isTransaction) return fn();
  db.exec("BEGIN IMMEDIATE");
  try { const r = fn(); db.exec("COMMIT"); return r; }
  catch (e) { db.exec("ROLLBACK"); throw e; }
}

const SETTING_DEFAULTS = {
  freeShippingOver: 2000,
  shippingInside: 80,
  shippingOutside: 150,
  bkashNumber: "",
  nagadNumber: "",
  whatsappNumber: "",
  sizes: ["2.2", "2.4", "2.6", "2.8", "2.10"],
  collections: ["Heritage", "Bridal", "Festive", "Ocean", "Everyday"],
  colors: {},
  // shop details printed on invoices, labels and purchase orders
  shopName: "Tarz",
  shopTagline: "Handcrafted silk thread bangles",
  shopPhone: "",
  shopEmail: "",
  shopAddress: "",
  facebookUrl: "",
  instagramUrl: "",
  visitorRetentionDays: 90
};
function getSettings() {
  const out = { ...SETTING_DEFAULTS };
  for (const r of db.prepare("SELECT key, value FROM settings").all()) {
    if (r.key in SETTING_DEFAULTS) out[r.key] = JSON.parse(r.value);
  }
  return out;
}
function setSetting(key, value) {
  db.prepare("INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
}
function getRaw(key) { return db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value; }

/* ---------------- passwords ---------------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(pw, salt, 64).toString("hex");
}
function verifyPassword(pw, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  const a = Buffer.from(hash, "hex");
  const b = crypto.scryptSync(String(pw), salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------------- row → JSON ---------------- */
// Public view: never includes cost price
function productOut(r) {
  return {
    id: r.id, name: r.name, price: r.price, old: r.old_price || undefined, img: r.img,
    collection: r.collection, color: r.color, tag: r.tag || undefined, stock: Math.max(0, r.stock),
    rating: r.rating, reviews: r.reviews, desc: r.description, details: JSON.parse(r.details || "[]"),
    images: JSON.parse(r.images || "[]"), preorder: !!r.preorder || undefined, eta: r.preorder ? r.eta || undefined : undefined,
    active: !!r.active, created_at: r.created_at, updated_at: r.updated_at
  };
}
// Admin view: adds private fields
function adminProductOut(r) {
  return { ...productOut(r), stock: r.stock, cost: r.cost_price ?? null, sku: r.sku || "" };   // real stock (negative = pre-orders to make)
}

// Settings the website may see (no passwords, no private numbers)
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

/* ---------------- stock: every change goes through here and is logged ---------------- */
function adjustStock(productId, change, reason) {
  if (!change) return;
  const p = db.prepare("SELECT stock FROM products WHERE id = ?").get(productId);
  if (!p) return;                                   // product was deleted; nothing to adjust
  const after = p.stock + change;
  db.prepare("UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?").run(after, productId);
  db.prepare("INSERT INTO stock_history(product_id, change, stock_after, reason) VALUES(?,?,?,?)").run(productId, change, after, String(reason).slice(0, 200));
}

/* ---------------- first run: seed ---------------- */
function seed() {
  if (db.prepare("SELECT COUNT(*) n FROM products").get().n === 0) {
    const s = require("./seed");
    tx(() => {
      const ins = db.prepare(`INSERT INTO products(name, price, old_price, img, collection, color, tag, stock, rating, reviews, description, details)
                              VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const p of s.products) {
        const r = ins.run(p.name, p.price, p.old ?? null, p.img, p.collection, p.color, p.tag ?? null, p.stock, p.rating, p.reviews, p.desc, JSON.stringify(p.details || []));
        db.prepare("INSERT INTO stock_history(product_id, change, stock_after, reason) VALUES(?,?,?,?)").run(r.lastInsertRowid, p.stock, p.stock, "Starting stock");
      }
      for (const [code, pct] of Object.entries(s.settings.coupons || {})) db.prepare("INSERT OR IGNORE INTO coupons(code, percent) VALUES(?, ?)").run(code, Math.round(pct * 100));
      setSetting("freeShippingOver", s.settings.freeShippingOver);
      setSetting("shippingInside", s.settings.shipping.inside);
      setSetting("shippingOutside", s.settings.shipping.outside);
      const clean = v => (/^[0-9]+$/.test(v || "") ? v : "");
      setSetting("bkashNumber", clean(s.settings.bkashNumber));
      setSetting("nagadNumber", clean(s.settings.nagadNumber));
      setSetting("whatsappNumber", clean(s.settings.whatsappNumber));
      setSetting("sizes", s.sizes);
      setSetting("collections", s.collections);
      setSetting("colors", s.colors);
    });
    console.log(`✓ Database created with ${s.products.length} starter products`);
  }

  // Admin password: ADMIN_PASSWORD from .env wins; otherwise one is generated on first start.
  if (process.env.ADMIN_PASSWORD) {
    if (!verifyPassword(process.env.ADMIN_PASSWORD, getRaw("adminHash"))) db.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES('adminHash', ?)").run(hashPassword(process.env.ADMIN_PASSWORD));
  } else if (!getRaw("adminHash")) {
    const pw = crypto.randomBytes(9).toString("base64url");
    db.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES('adminHash', ?)").run(hashPassword(pw));
    const file = path.join(DATA_DIR, "admin-password.txt");
    fs.writeFileSync(file, `Tarz admin password: ${pw}\n\nLog in at /admin, then change it in Settings and delete this file.\n`);
    console.log(`✓ Admin password created — see ${file}`);
  }
  db.prepare("DELETE FROM sessions WHERE expires < ?").run(Date.now());
  // Give every product a SKU (TZ-001, TZ-002 …) if it has none
  db.exec("UPDATE products SET sku = 'TZ-' || printf('%03d', id) WHERE sku IS NULL OR sku = ''");
}

module.exports = { db, tx, DATA_DIR, UPLOAD_DIR, getSettings, setSetting, getRaw, hashPassword, verifyPassword, productOut, adminProductOut, publicSettings, adjustStock, seed };
