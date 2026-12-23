/* ==========================================================
   TARZ — admin API (/api/admin/...)
   ========================================================== */
const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { db, tx, UPLOAD_DIR, getSettings, setSetting, getRaw, hashPassword, verifyPassword, adminProductOut, adjustStock } = require("./db");
const { HttpError, bad, str, int, normPhone, STATUSES, SOURCES, orderOut, createOrder, changeStatus } = require("./orders");

const router = express.Router();
const COOKIE = "tarz_admin";
const SESSION_DAYS = 7;
const LIVE = "status NOT IN ('cancelled','returned')";                 // orders that count as sales
const BD = "'+6 hours'";                                               // Bangladesh time

/* ---------------- auth ---------------- */
const hits = new Map();
function limit(name, max, windowMs) {
  return (req, res, next) => {
    const key = name + ":" + req.ip, now = Date.now();
    const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (arr.length >= max) return res.status(429).json({ error: "Too many attempts. Please wait a few minutes and try again." });
    arr.push(now); hits.set(key, arr); next();
  };
}
function readCookie(req, name) {
  const m = (req.headers.cookie || "").split(/;\s*/).find(c => c.startsWith(name + "="));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}
function isAdmin(req) {
  const t = readCookie(req, COOKIE);
  const s = t && db.prepare("SELECT expires FROM sessions WHERE token = ?").get(t);
  return !!s && s.expires > Date.now();
}

router.post("/login", limit("login", 8, 15 * 60e3), (req, res) => {
  if (!verifyPassword(str(req.body?.password, 200), getRaw("adminHash"))) return res.status(401).json({ error: "Wrong password." });
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions(token, expires) VALUES(?, ?)").run(token, Date.now() + SESSION_DAYS * 864e5);
  require("./admin-more").audit("login", "admin", req.ip);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "strict", secure: req.secure, maxAge: SESSION_DAYS * 864e5, path: "/" });
  res.json({ ok: true });
});
router.post("/logout", (req, res) => {
  const t = readCookie(req, COOKIE);
  if (t) db.prepare("DELETE FROM sessions WHERE token = ?").run(t);
  res.clearCookie(COOKIE, { path: "/" }).json({ ok: true });
});
router.get("/me", (req, res) => res.json({ loggedIn: isAdmin(req) }));

router.use((req, res, next) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please log in." });
  if (["POST", "PUT", "PATCH"].includes(req.method) && !req.is("application/json")) return res.status(415).json({ error: "JSON required" });
  next();
});

// Visitors, Analytics, Inbox, Canvas, Documents, returns, activity log
require("./admin-more")(router, { customerRows: () => customerRows(), sum: (r, k) => sum(r, k) });

/* ---------------- helpers ---------------- */
const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const cogsOf = "COALESCE((SELECT SUM(cost * qty) FROM order_items WHERE order_id = o.id), 0)";
function adByMonth() { return Object.fromEntries(all("SELECT month, SUM(amount) a FROM ad_spend GROUP BY month").map(r => [r.month, r.a])); }
function revByMonth() { return Object.fromEntries(all(`SELECT strftime('%Y-%m', created_at, ${BD}) m, SUM(total) r FROM orders WHERE ${LIVE} GROUP BY m`).map(r => [r.m, r.r])); }

// Per-order profit rows: revenue − cost of goods − courier − share of that month's ad spend
function financeRows(where = "", args = []) {
  const rows = all(`SELECT o.id, o.created_at, o.name, o.phone, o.payment, o.source, o.total, o.courier_cost, ${cogsOf} cogs,
                    strftime('%Y-%m', o.created_at, ${BD}) m FROM orders o WHERE ${LIVE} ${where} ORDER BY o.created_at DESC`, ...args);
  const ad = adByMonth(), rev = revByMonth();
  for (const r of rows) {
    r.ad = ad[r.m] && rev[r.m] ? Math.round(ad[r.m] * r.total / rev[r.m]) : 0;
    r.profit = r.total - r.cogs - r.courier_cost - r.ad;
  }
  return rows;
}
const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
function periodWhere(p) {
  return {
    today: `AND date(o.created_at, ${BD}) = date('now', ${BD})`,
    month: `AND strftime('%Y-%m', o.created_at, ${BD}) = strftime('%Y-%m', 'now', ${BD})`,
    last: `AND strftime('%Y-%m', o.created_at, ${BD}) = strftime('%Y-%m', 'now', ${BD}, 'start of month', '-1 month')`,
    "7": "AND o.created_at >= datetime('now', '-7 days')",
    "30": "AND o.created_at >= datetime('now', '-30 days')",
    "90": "AND o.created_at >= datetime('now', '-90 days')",
    all: ""
  }[p] ?? "";
}

/* ---------------- customers ---------------- */
function segment(c) {
  const days = c.days;
  if (c.orders === 0) return "Cancelled only";
  if (days > 180) return "Hibernating";
  if (days > 90) return "At Risk";
  if (c.orders >= 3 && days <= 60) return "Champion";
  if (c.orders >= 2) return "Loyal";
  return "One-Time";
}
function customerRows() {
  const rows = all(`
    SELECT o.phone,
      SUM(CASE WHEN ${LIVE} THEN 1 ELSE 0 END) orders,
      COUNT(*) all_orders,
      SUM(CASE WHEN ${LIVE} THEN total ELSE 0 END) spent,
      MAX(CASE WHEN ${LIVE} THEN created_at END) last,
      MIN(created_at) first,
      (SELECT name FROM orders x WHERE x.phone = o.phone ORDER BY created_at DESC LIMIT 1) name,
      (SELECT district FROM orders x WHERE x.phone = o.phone ORDER BY created_at DESC LIMIT 1) district,
      (SELECT email FROM orders x WHERE x.phone = o.phone AND email IS NOT NULL ORDER BY created_at DESC LIMIT 1) email,
      n.note, n.tags, COALESCE(n.blocked, 0) blocked
    FROM orders o LEFT JOIN customer_notes n ON n.phone = o.phone
    GROUP BY o.phone ORDER BY last DESC`);
  const now = Date.now();
  for (const c of rows) {
    c.days = c.last ? Math.floor((now - Date.parse(c.last.replace(" ", "T") + "Z")) / 864e5) : 9999;
    c.segment = segment(c);
    c.points = Math.floor(c.spent / 100);
    c.blocked = !!c.blocked;
    c.tags = c.tags || "";
  }
  return rows;
}

/* ==========================================================
   DASHBOARD
   ========================================================== */
router.get("/stats", (req, res) => {
  const byStatus = Object.fromEntries(STATUSES.map(s => [s, 0]));
  for (const r of all("SELECT status, COUNT(*) n FROM orders GROUP BY status")) byStatus[r.status] = r.n;

  const mtdRows = financeRows(periodWhere("month"));
  const mtd = { revenue: sum(mtdRows, "total"), cogs: sum(mtdRows, "cogs"), courier: sum(mtdRows, "courier_cost"), ad: sum(mtdRows, "ad"), profit: sum(mtdRows, "profit"), orders: mtdRows.length };
  mtd.margin = mtd.revenue ? Math.round(mtd.profit / mtd.revenue * 1000) / 10 : 0;
  const todayRows = financeRows(periodWhere("today"));

  const customers = customerRows();
  const buyers = customers.filter(c => c.orders > 0);
  // Shipped within 48 hours (last 30 days)
  const shipped = all(`SELECT o.created_at c, (SELECT MIN(at) FROM order_events e WHERE e.order_id = o.id AND e.status = 'shipped') s
                       FROM orders o WHERE o.created_at >= datetime('now','-30 days')`).filter(r => r.s);
  const fast = shipped.filter(r => Date.parse(r.s.replace(" ", "T") + "Z") - Date.parse(r.c.replace(" ", "T") + "Z") <= 48 * 36e5).length;

  // Last 7 days, Bangladesh dates
  const days = all(`SELECT date(created_at, ${BD}) d, SUM(total) r, COUNT(*) n FROM orders WHERE ${LIVE} AND created_at >= datetime('now','-8 days') GROUP BY d`);
  const series = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() + 6 * 36e5 - i * 864e5).toISOString().slice(0, 10);
    const hit = days.find(x => x.d === d);
    series.push({ d, revenue: hit?.r || 0, orders: hit?.n || 0 });
  }
  const share = rows => { const t = rows.reduce((s, r) => s + r.v, 0) || 1; return rows.map(r => ({ ...r, pct: Math.round(r.v / t * 100) })); };

  res.json({
    byStatus, mtd,
    today: { revenue: sum(todayRows, "total"), orders: todayRows.length },
    customers: { total: buyers.length, active90: buyers.filter(c => c.days <= 90).length, repeatRate: buyers.length ? Math.round(buyers.filter(c => c.orders >= 2).length / buyers.length * 100) : 0 },
    shipped48: shipped.length ? Math.round(fast / shipped.length * 100) : null,
    toVerify: byStatus.pending,
    onHold: one("SELECT COUNT(*) n FROM orders WHERE on_hold = 1 AND status NOT IN ('delivered','cancelled','returned')").n,
    lowStock: all("SELECT id, name, stock, img, sku FROM products WHERE active = 1 AND stock < 5 ORDER BY stock"),
    series,
    byCollection: share(all(`SELECT COALESCE(p.collection, 'Other') k, SUM(i.price * i.qty) v FROM order_items i JOIN orders o ON o.id = i.order_id
                             LEFT JOIN products p ON p.id = i.product_id WHERE o.${LIVE} AND o.created_at >= datetime('now','-30 days') GROUP BY k ORDER BY v DESC`)),
    bySource: share(all(`SELECT source k, COUNT(*) v FROM orders o WHERE ${LIVE} AND created_at >= datetime('now','-30 days') GROUP BY k ORDER BY v DESC`)),
    byPayment: share(all(`SELECT payment k, COUNT(*) v FROM orders o WHERE ${LIVE} AND created_at >= datetime('now','-30 days') GROUP BY k ORDER BY v DESC`)),
    byDistrict: share(all(`SELECT district k, SUM(total) v FROM orders o WHERE ${LIVE} AND created_at >= datetime('now','-30 days') GROUP BY k ORDER BY v DESC`)).slice(0, 6),
    recent: all("SELECT id, name, total, status, payment, source, created_at FROM orders ORDER BY created_at DESC LIMIT 8"),
    topProducts: all(`SELECT i.name, SUM(i.qty) qty, SUM(i.qty * i.price) revenue FROM order_items i JOIN orders o ON o.id = i.order_id
                      WHERE o.${LIVE} GROUP BY i.product_id ORDER BY qty DESC LIMIT 5`)
  });
});

/* ==========================================================
   ORDERS
   ========================================================== */
function orderFilter(q) {
  const where = [], args = [];
  if (STATUSES.includes(q.status)) { where.push("status = ?"); args.push(q.status); }
  if (q.hold === "1") where.push("on_hold = 1");
  if (q.review === "1") where.push("(status = 'pending' AND (payment != 'cod' OR note IS NOT NULL))");
  if (SOURCES.includes(q.source)) { where.push("source = ?"); args.push(q.source); }
  const s = str(q.q, 60);
  if (s) { where.push("(id LIKE ? OR name LIKE ? OR phone LIKE ? OR district LIKE ? OR trx LIKE ?)"); args.push(...Array(5).fill(`%${s}%`)); }
  return { sql: where.length ? "WHERE " + where.join(" AND ") : "", args };
}
router.get("/orders", (req, res) => {
  const { sql, args } = orderFilter(req.query);
  const per = Math.min(500, Math.max(1, int(req.query.per) || 25));
  const page = Math.max(1, int(req.query.page) || 1);
  const total = one(`SELECT COUNT(*) n FROM orders ${sql}`, ...args).n;
  const rows = all(`SELECT o.*, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) items,
                    (SELECT name FROM order_items WHERE order_id = o.id ORDER BY id LIMIT 1) first_item,
                    (SELECT img FROM order_items WHERE order_id = o.id ORDER BY id LIMIT 1) first_img,
                    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) lines,
                    (SELECT MAX(at) FROM order_events WHERE order_id = o.id) last_event
                    FROM orders o ${sql} ORDER BY created_at DESC LIMIT ? OFFSET ?`, ...args, per, (page - 1) * per);
  res.json({
    total, page, pages: Math.max(1, Math.ceil(total / per)),
    orders: rows.map(o => ({ id: o.id, date: o.created_at, status: o.status, name: o.name, phone: o.phone, district: o.district, payment: o.payment,
      source: o.source, total: o.total, discount: o.discount, items: o.items, lines: o.lines, first_item: o.first_item, first_img: o.first_img,
      on_hold: !!o.on_hold, last_event: o.last_event }))
  });
});
router.get("/orders.csv", (req, res) => {
  const { sql, args } = orderFilter(req.query);
  const rows = all(`SELECT o.*, ${cogsOf} cogs FROM orders o ${sql} ORDER BY created_at DESC`, ...args);
  const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Order", "Date (UTC)", "Status", "Source", "Name", "Phone", "Email", "District", "Area", "Address", "Items", "Payment", "TrxID", "Coupon", "Subtotal", "Discount", "Delivery", "Total", "Cost of goods", "Courier cost"];
  const lines = rows.map(o => {
    const items = all("SELECT name, size, qty FROM order_items WHERE order_id = ?", o.id).map(i => `${i.name} (${i.size}) x${i.qty}`).join("; ");
    return [o.id, o.created_at, o.status, o.source, o.name, o.phone, o.email, o.district, o.area, o.address, items, o.payment, o.trx, o.coupon, o.subtotal, o.discount, o.shipping, o.total, o.cogs, o.courier_cost].map(cell).join(",");
  });
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="tarz-orders-${new Date().toISOString().slice(0, 10)}.csv"` });
  res.send("\uFEFF" + [head.map(cell).join(","), ...lines].join("\r\n"));
});
router.post("/orders", (req, res) => {
  const o = createOrder(req.body, { staff: true });
  res.status(201).json(orderOut(o, true));
});
router.get("/orders/:id", (req, res) => {
  const o = one("SELECT * FROM orders WHERE id = ?", req.params.id);
  if (!o) return res.status(404).json({ error: "Order not found" });
  res.json(orderOut(o, true));
});
router.patch("/orders/:id", (req, res) => {
  const o = one("SELECT * FROM orders WHERE id = ?", req.params.id);
  if (!o) return res.status(404).json({ error: "Order not found" });
  const b = req.body || {};
  tx(() => {
    if (b.status && b.status !== o.status) changeStatus(o.id, b.status, b.note);
    else if (b.note && !b.status) db.prepare("INSERT INTO order_events(order_id, status, note) VALUES(?,?,?)").run(o.id, o.status, str(b.note, 300));
    if (typeof b.admin_note === "string") db.prepare("UPDATE orders SET admin_note = ? WHERE id = ?").run(str(b.admin_note, 2000), o.id);
    if (b.courier_cost !== undefined) {
      const v = int(b.courier_cost); if (!(v >= 0)) bad("Courier cost must be 0 or more.");
      db.prepare("UPDATE orders SET courier_cost = ? WHERE id = ?").run(v, o.id);
    }
    if (b.on_hold !== undefined) {
      db.prepare("UPDATE orders SET on_hold = ? WHERE id = ?").run(b.on_hold ? 1 : 0, o.id);
      db.prepare("INSERT INTO order_events(order_id, status, note) VALUES(?,?,?)").run(o.id, o.status, b.on_hold ? "Put on hold" : "Hold removed");
    }
    if (b.customer) {
      const c = b.customer;
      const v = { name: str(c.name, 80), phone: normPhone(c.phone), district: str(c.district, 40), area: str(c.area, 80), address: str(c.address, 300) };
      if (v.name.length < 3) bad("Name is too short.");
      if (!/^01[3-9]\d{8}$/.test(v.phone)) bad("Enter a valid mobile number (01XXXXXXXXX).");
      if (!v.district || v.area.length < 2 || v.address.length < 6) bad("Please fill in district, area and full address.");
      db.prepare("UPDATE orders SET name=:name, phone=:phone, district=:district, area=:area, address=:address WHERE id=:id").run({ ...v, id: o.id });
      db.prepare("INSERT INTO order_events(order_id, status, note) VALUES(?,?,?)").run(o.id, o.status, "Customer details edited");
    }
    db.prepare("UPDATE orders SET updated_at = datetime('now') WHERE id = ?").run(o.id);
  });
  res.json(orderOut(one("SELECT * FROM orders WHERE id = ?", o.id), true));
});
router.delete("/orders/:id", (req, res) => {
  const o = one("SELECT status FROM orders WHERE id = ?", req.params.id);
  if (!o) return res.status(404).json({ error: "Order not found" });
  if (!["cancelled", "returned"].includes(o.status)) bad("Cancel the order first (this returns its stock), then delete it.");
  db.prepare("DELETE FROM orders WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

/* ==========================================================
   PRODUCTS
   ========================================================== */
function productInput(b) {
  const s = getSettings();
  const p = {
    name: str(b.name, 120), sku: str(b.sku, 30).toUpperCase(), price: int(b.price),
    old_price: b.old !== undefined && b.old !== null && b.old !== "" ? int(b.old) : null,
    cost_price: b.cost !== undefined && b.cost !== null && b.cost !== "" ? int(b.cost) : null,
    img: str(b.img, 200), collection: str(b.collection, 40), color: str(b.color, 30), tag: str(b.tag, 20) || null, stock: int(b.stock),
    rating: Math.min(5, Math.max(0, Number(b.rating) || 5)), reviews: Math.max(0, int(b.reviews) || 0),
    description: str(b.desc, 2000), details: JSON.stringify((Array.isArray(b.details) ? b.details : []).map(d => str(d, 200)).filter(Boolean).slice(0, 12)),
    active: b.active === false ? 0 : 1,
    images: JSON.stringify((Array.isArray(b.images) ? b.images : []).map(x => str(x, 200)).filter(x => /^(images|uploads)\/[\w.-]+\.(jpe?g|png|webp)$/i.test(x)).slice(0, 9)),
    preorder: b.preorder ? 1 : 0,
    eta: /^\d{4}-\d{2}-\d{2}$/.test(str(b.eta, 10)) ? str(b.eta, 10) : null
  };
  if (p.preorder && !p.eta) bad("Pre-order: choose the date it will ship.");
  if (p.name.length < 3) bad("Product name is too short.");
  if (!(p.price > 0)) bad("Price must be more than 0.");
  if (p.old_price !== null && !(p.old_price > p.price)) bad("“Old price” must be higher than the price (or left empty).");
  if (p.cost_price !== null && !(p.cost_price >= 0)) bad("Cost price must be 0 or more (or left empty).");
  if (!(p.stock >= 0)) bad("Stock must be 0 or more.");
  if (!/^(images|uploads)\/[\w.-]+\.(jpe?g|png|webp)$/i.test(p.img)) bad("Please upload a product photo.");
  if (!p.collection) bad("Choose a collection.");
  if (!p.color) bad("Choose a colour.");
  if (p.sku && !/^[A-Z0-9-]{2,30}$/.test(p.sku)) bad("SKU can only use letters, numbers and dashes.");
  if (!s.collections.includes(p.collection)) setSetting("collections", [...s.collections, p.collection]);
  return p;
}
const soldOf = "COALESCE((SELECT SUM(i.qty) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.product_id = p.id AND o.status NOT IN ('cancelled','returned')), 0)";
router.get("/products", (req, res) => {
  res.json(all(`SELECT p.*, ${soldOf} sold FROM products p ORDER BY p.id DESC`).map(r => ({ ...adminProductOut(r), sold: r.sold })));
});
router.post("/products", (req, res) => {
  const p = productInput(req.body || {});
  const id = tx(() => {
    const r = db.prepare(`INSERT INTO products(name, sku, price, old_price, cost_price, img, collection, color, tag, stock, rating, reviews, description, details, active, images, preorder, eta)
                          VALUES(:name, :sku, :price, :old_price, :cost_price, :img, :collection, :color, :tag, 0, :rating, :reviews, :description, :details, :active, :images, :preorder, :eta)`)
      .run({ ...p, stock: undefined, sku: p.sku || null });
    adjustStock(r.lastInsertRowid, p.stock, "Starting stock");
    if (!p.sku) db.prepare("UPDATE products SET sku = 'TZ-' || printf('%03d', id) WHERE id = ?").run(r.lastInsertRowid);
    return r.lastInsertRowid;
  });
  res.status(201).json(adminProductOut(one("SELECT * FROM products WHERE id = ?", id)));
});
router.put("/products/:id", (req, res) => {
  const id = int(req.params.id);
  const cur = one("SELECT * FROM products WHERE id = ?", id);
  if (!cur) return res.status(404).json({ error: "Product not found" });
  const p = productInput(req.body || {});
  tx(() => {
    db.prepare(`UPDATE products SET name=:name, sku=:sku, price=:price, old_price=:old_price, cost_price=:cost_price, img=:img, collection=:collection, color=:color,
                tag=:tag, rating=:rating, reviews=:reviews, description=:description, details=:details, active=:active, images=:images, preorder=:preorder, eta=:eta,
                updated_at=datetime('now') WHERE id=:id`)
      .run({ name: p.name, sku: p.sku || cur.sku, price: p.price, old_price: p.old_price, cost_price: p.cost_price, img: p.img, collection: p.collection, color: p.color,
             tag: p.tag, rating: p.rating, reviews: p.reviews, description: p.description, details: p.details, active: p.active, images: p.images, preorder: p.preorder, eta: p.eta, id });
    adjustStock(id, p.stock - cur.stock, "Edited in Product Manager");
  });
  res.json(adminProductOut(one("SELECT * FROM products WHERE id = ?", id)));
});
router.post("/products/:id/stock", (req, res) => {
  const id = int(req.params.id), change = int(req.body?.change);
  const p = one("SELECT stock FROM products WHERE id = ?", id);
  if (!p) return res.status(404).json({ error: "Product not found" });
  if (!change) bad("Enter how many to add (e.g. 5) or remove (e.g. -2).");
  if (p.stock + change < 0) bad(`Stock can't go below 0 (now ${p.stock}).`);
  tx(() => adjustStock(id, change, str(req.body?.reason, 120) || (change > 0 ? "Restocked" : "Removed")));
  res.json(adminProductOut(one("SELECT * FROM products WHERE id = ?", id)));
});
router.get("/products/:id/history", (req, res) => {
  res.json(all("SELECT change, stock_after, reason, at FROM stock_history WHERE product_id = ? ORDER BY id DESC LIMIT 100", int(req.params.id)));
});
router.delete("/products/:id", (req, res) => {
  db.prepare("DELETE FROM products WHERE id = ?").run(int(req.params.id));          // past orders keep their own copy of name/price/photo
  res.json({ ok: true });
});
router.post("/products/bulk-delete", (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(int).filter(Boolean);
  if (!ids.length) bad("Tick at least one product.");
  tx(() => ids.forEach(id => db.prepare("DELETE FROM products WHERE id = ?").run(id)));
  res.json({ ok: true, deleted: ids.length });
});
router.post("/upload", (req, res) => {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.dataUrl || ""));
  if (!m) bad("Please choose a JPG, PNG or WEBP image.");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 5 * 1024 * 1024) bad("Image is too large (max 5 MB).");
  const name = `tarz-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  res.status(201).json({ img: "uploads/" + name });
});

/* ==========================================================
   FINANCE
   ========================================================== */
router.get("/finance", (req, res) => {
  const period = String(req.query.period || "month");
  let rows = financeRows(periodWhere(period));
  if (["cod", "bkash", "nagad"].includes(req.query.method)) rows = rows.filter(r => r.payment === req.query.method);
  const t = { revenue: sum(rows, "total"), cogs: sum(rows, "cogs"), courier: sum(rows, "courier_cost"), ad: sum(rows, "ad"), profit: sum(rows, "profit"), orders: rows.length };
  t.margin = t.revenue ? Math.round(t.profit / t.revenue * 1000) / 10 : 0;
  const missingCost = one("SELECT COUNT(*) n FROM products WHERE active = 1 AND cost_price IS NULL").n;
  res.json({ totals: t, rows, adSpend: all("SELECT * FROM ad_spend ORDER BY month DESC, id DESC LIMIT 50"), missingCost });
});
router.post("/ad-spend", (req, res) => {
  const month = str(req.body?.month, 7), amount = int(req.body?.amount);
  if (!/^\d{4}-\d{2}$/.test(month)) bad("Choose a month.");
  if (!(amount > 0)) bad("Amount must be more than 0.");
  db.prepare("INSERT INTO ad_spend(month, amount, note) VALUES(?,?,?)").run(month, amount, str(req.body?.note, 120) || null);
  res.status(201).json({ ok: true });
});
router.delete("/ad-spend/:id", (req, res) => { db.prepare("DELETE FROM ad_spend WHERE id = ?").run(int(req.params.id)); res.json({ ok: true }); });

/* ==========================================================
   CUSTOMERS
   ========================================================== */
router.get("/customers", (req, res) => {
  const rows = customerRows();
  const buyers = rows.filter(c => c.orders > 0);
  res.json({
    kpis: {
      active: buyers.filter(c => c.days <= 90).length,
      avgSpend: buyers.length ? Math.round(sum(buyers, "spent") / buyers.length) : 0,
      repeatRate: buyers.length ? Math.round(buyers.filter(c => c.orders >= 2).length / buyers.length * 100) : 0,
      atRisk: buyers.filter(c => ["At Risk", "Hibernating"].includes(c.segment)).length
    },
    customers: rows
  });
});
router.get("/customers/:phone", (req, res) => {
  const phone = normPhone(req.params.phone);
  const c = customerRows().find(x => x.phone === phone);
  if (!c) return res.status(404).json({ error: "Customer not found" });
  c.orderList = all("SELECT id, created_at, status, total, payment FROM orders WHERE phone = ? ORDER BY created_at DESC", phone);
  c.favourites = all(`SELECT i.name, SUM(i.qty) qty FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.phone = ? AND o.${LIVE} GROUP BY i.name ORDER BY qty DESC LIMIT 5`, phone);
  res.json(c);
});
router.put("/customers/:phone", (req, res) => {
  const phone = normPhone(req.params.phone);
  if (!one("SELECT 1 FROM orders WHERE phone = ?", phone)) return res.status(404).json({ error: "Customer not found" });
  const b = req.body || {};
  db.prepare(`INSERT INTO customer_notes(phone, note, tags, blocked) VALUES(?,?,?,?)
              ON CONFLICT(phone) DO UPDATE SET note = excluded.note, tags = excluded.tags, blocked = excluded.blocked`)
    .run(phone, str(b.note, 2000), str(b.tags, 200), b.blocked ? 1 : 0);
  res.json({ ok: true });
});

/* ==========================================================
   COUPONS / SETTINGS / PASSWORD
   ========================================================== */
router.get("/coupons", (req, res) => res.json(all("SELECT * FROM coupons ORDER BY code")));
router.post("/coupons", (req, res) => {
  const code = str(req.body?.code, 30).toUpperCase(), percent = int(req.body?.percent);
  if (!/^[A-Z0-9]{3,30}$/.test(code)) bad("Code must be 3–30 letters or numbers.");
  if (!(percent >= 1 && percent <= 90)) bad("Discount must be between 1% and 90%.");
  db.prepare("INSERT INTO coupons(code, percent, active) VALUES(?, ?, ?) ON CONFLICT(code) DO UPDATE SET percent = excluded.percent, active = excluded.active")
    .run(code, percent, req.body?.active === false ? 0 : 1);
  res.json(one("SELECT * FROM coupons WHERE code = ?", code));
});
router.delete("/coupons/:code", (req, res) => { db.prepare("DELETE FROM coupons WHERE code = ?").run(req.params.code); res.json({ ok: true }); });

router.get("/settings", (req, res) => res.json(getSettings()));
router.put("/settings", (req, res) => {
  const b = req.body || {};
  const num = (k, min, max) => { if (k in b) { const v = int(b[k]); if (!(v >= min && v <= max)) bad(`Invalid value for ${k}`); setSetting(k, v); } };
  const phone = (k, re, msg) => { if (k in b) { const v = str(b[k], 20).replace(/\D/g, ""); if (v && !re.test(v)) bad(msg); setSetting(k, v); } };
  num("freeShippingOver", 0, 1e7); num("shippingInside", 0, 10000); num("shippingOutside", 0, 10000);
  phone("bkashNumber", /^01[3-9]\d{8}$/, "bKash number must look like 01XXXXXXXXX");
  phone("nagadNumber", /^01[3-9]\d{8}$/, "Nagad number must look like 01XXXXXXXXX");
  phone("whatsappNumber", /^8801[3-9]\d{8}$/, "WhatsApp number must look like 8801XXXXXXXXX");
  if (Array.isArray(b.collections)) setSetting("collections", b.collections.map(c => str(c, 40)).filter(Boolean));
  for (const [k, max] of [["shopName", 40], ["shopTagline", 80], ["shopPhone", 30], ["shopEmail", 80], ["shopAddress", 200], ["facebookUrl", 200], ["instagramUrl", 200]]) {
    if (!(k in b)) continue;
    const v = str(b[k], max);
    if (k === "shopName" && v.length < 2) bad("Shop name is too short.");
    if (k === "shopEmail" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) bad("Shop email doesn't look right.");
    if (/Url$/.test(k) && v && !/^https:\/\/[^\s]+$/.test(v)) bad("Social links must start with https://");
    setSetting(k, v);
  }
  num("visitorRetentionDays", 7, 730);
  res.json(getSettings());
});
router.post("/password", (req, res) => {
  const { current, next } = req.body || {};
  if (!verifyPassword(str(current, 200), getRaw("adminHash"))) bad("Current password is wrong.");
  if (str(next, 200).length < 8) bad("New password must be at least 8 characters.");
  db.prepare("UPDATE settings SET value = ? WHERE key = 'adminHash'").run(hashPassword(str(next, 200)));
  db.prepare("DELETE FROM sessions WHERE token != ?").run(readCookie(req, COOKIE));
  res.json({ ok: true, note: process.env.ADMIN_PASSWORD ? "Note: ADMIN_PASSWORD in .env will reset this on the next restart." : undefined });
});

module.exports = { router, HttpError };
