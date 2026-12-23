/* ==========================================================
   TARZ — order logic (shared by the website checkout and the admin "New Order")
   ========================================================== */
const crypto = require("crypto");
const { db, tx, getSettings, adjustStock } = require("./db");

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = msg => { throw new HttpError(400, msg); };
const str = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const int = v => (Number.isInteger(Number(v)) && String(v).trim() !== "" ? Number(v) : NaN);
const normPhone = v => str(v, 20).replace(/[\s-]/g, "").replace(/^\+?88/, "");

const STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "returned", "cancelled"];
const RESTOCKED = ["cancelled", "returned"];          // in these states the items are back in stock
const PAYMENTS = ["cod", "bkash", "nagad"];
const SOURCES = ["website", "phone", "whatsapp", "facebook", "instagram", "shop"];

function orderOut(o, withPrivate = false) {
  const items = db.prepare("SELECT product_id AS id, name, img, price, cost, size, qty FROM order_items WHERE order_id = ?").all(o.id);
  const events = db.prepare("SELECT status, note, at FROM order_events WHERE order_id = ? ORDER BY id").all(o.id);
  const out = {
    id: o.id, date: o.created_at, status: o.status,
    customer: { name: o.name, phone: o.phone, email: o.email, district: o.district, area: o.area, address: o.address, note: o.note },
    zone: o.zone, payment: o.payment, trx: o.trx, code: o.coupon, subtotal: o.subtotal, discount: o.discount,
    shipping: o.shipping, total: o.total,
    items: items.map(({ cost, ...i }) => (withPrivate ? { ...i, cost } : i)),
    events: events.map(e => ({ ...e, note: withPrivate ? e.note : undefined }))
  };
  if (withPrivate) Object.assign(out, { admin_note: o.admin_note, updated_at: o.updated_at, courier_cost: o.courier_cost, source: o.source, on_hold: !!o.on_hold });
  return out;
}

/**
 * Validate and save an order. Prices, discount, delivery and stock are always
 * worked out here from the database — nothing from the browser is trusted.
 * staff = true for orders typed in by you in the admin panel.
 */
function createOrder(b, { staff = false } = {}) {
  b = b || {};
  const c = b.customer || {};
  const s = getSettings();

  const name = str(c.name, 80);
  const phone = normPhone(c.phone);
  const email = str(c.email, 120);
  const district = str(c.district, 40);
  const area = str(c.area, 80);
  const address = str(c.address, 300);
  const note = str(c.note, 500);
  const zone = b.zone === "outside" ? "outside" : b.zone === "inside" ? "inside" : bad("Choose a delivery method.");
  const payment = PAYMENTS.includes(b.payment) ? b.payment : bad("Choose a payment method.");
  const trx = payment === "cod" ? "" : str(b.trx, 30);
  const source = staff ? (SOURCES.includes(b.source) ? b.source : "phone") : "website";
  if (name.length < 3) bad("Please enter the full name.");
  if (!/^01[3-9]\d{8}$/.test(phone)) bad("Please enter a valid Bangladeshi mobile number (01XXXXXXXXX).");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad("Please enter a valid email address.");
  if (!district) bad("Please choose the district.");
  if (area.length < 2) bad("Please enter the area.");
  if (address.length < 6) bad("Please enter the full address.");
  if (!staff && payment !== "cod" && !/^[A-Za-z0-9]{6,30}$/.test(trx)) bad("Please enter the transaction ID from your payment SMS.");
  if (!staff && db.prepare("SELECT blocked FROM customer_notes WHERE phone = ?").get(phone)?.blocked) bad("We couldn't place this order. Please contact us on WhatsApp or by phone.");

  if (!Array.isArray(b.items) || !b.items.length) bad("The bag is empty.");
  if (b.items.length > 30) bad("Too many items in one order.");
  const lines = new Map();
  for (const it of b.items) {
    const id = int(it.id), qty = int(it.qty), size = str(it.size, 10);
    if (!id || !qty || qty < 1 || qty > 50) bad("Invalid item in the order.");
    if (!s.sizes.includes(size)) bad("Invalid size selected.");
    const key = id + "|" + size;
    lines.set(key, { id, size, qty: (lines.get(key)?.qty || 0) + qty });
  }

  return tx(() => {
    const need = new Map();
    for (const l of lines.values()) need.set(l.id, (need.get(l.id) || 0) + l.qty);
    const products = new Map();
    for (const [id, qty] of need) {
      const p = db.prepare(`SELECT * FROM products WHERE id = ? ${staff ? "" : "AND active = 1"}`).get(id);
      if (!p) bad("One of the products is no longer available. Please remove it and try again.");
      if (p.stock < qty && !p.preorder) bad(p.stock ? `Only ${p.stock} of “${p.name}” left in stock. Please reduce the quantity.` : `“${p.name}” is sold out. Please remove it.`);
      products.set(id, p);
    }
    const subtotal = [...lines.values()].reduce((sum, l) => sum + products.get(l.id).price * l.qty, 0);
    let coupon = null, discount = 0;
    if (b.coupon) {
      coupon = db.prepare("SELECT * FROM coupons WHERE code = ? AND active = 1").get(str(b.coupon, 30).toUpperCase());
      if (coupon) discount = Math.round(subtotal * coupon.percent / 100);
      else if (staff) bad("That coupon code isn't valid.");
    }
    const after = subtotal - discount;
    let shipping = after >= s.freeShippingOver ? 0 : zone === "inside" ? s.shippingInside : s.shippingOutside;
    if (staff && b.shipping !== undefined && b.shipping !== "" && b.shipping !== null) {
      shipping = int(b.shipping);
      if (!(shipping >= 0)) bad("Delivery charge must be 0 or more.");
    }
    const total = after + shipping;

    const day = new Date(Date.now() + 6 * 36e5).toISOString().slice(2, 10).replace(/-/g, "");   // Bangladesh date
    let id;
    do { id = `TZ${day}-${crypto.randomInt(1000, 10000)}`; } while (db.prepare("SELECT 1 FROM orders WHERE id = ?").get(id));

    const vid = !staff && /^[a-z0-9]{8,64}$/.test(String(b.vid || "")) && db.prepare("SELECT 1 FROM visitors WHERE id = ?").get(b.vid) ? b.vid : null;
    db.prepare(`INSERT INTO orders(id, name, phone, email, district, area, address, note, zone, payment, trx, coupon, subtotal, discount, shipping, total, source, visitor_id)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, name, phone, email || null, district, area, address, note || null, zone, payment, trx || null, coupon?.code ?? null, subtotal, discount, shipping, total, source, vid);
    const insItem = db.prepare("INSERT INTO order_items(order_id, product_id, name, img, price, cost, size, qty) VALUES(?,?,?,?,?,?,?,?)");
    for (const l of lines.values()) { const p = products.get(l.id); insItem.run(id, p.id, p.name, p.img, p.price, p.cost_price || 0, l.size, l.qty); }
    for (const [pid, qty] of need) adjustStock(pid, -qty, `Order ${id}`);
    if (coupon) db.prepare("UPDATE coupons SET uses = uses + 1 WHERE code = ?").run(coupon.code);
    db.prepare("INSERT INTO order_events(order_id, status, note) VALUES(?, 'pending', ?)").run(id, staff ? `Order added by admin (${source})` : "Order placed");
    return db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
  });
}

/** Move an order to another status. Cancelled/returned put the items back in stock. */
function changeStatus(id, status, note) {
  return tx(() => {
    const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
    if (!o) throw new HttpError(404, "Order not found");
    if (!STATUSES.includes(status)) bad("Unknown status");
    if (status === o.status) return o;
    const items = db.prepare("SELECT product_id, name, qty FROM order_items WHERE order_id = ?").all(o.id);
    const wasBack = RESTOCKED.includes(o.status), nowBack = RESTOCKED.includes(status);
    if (!wasBack && nowBack) for (const i of items) adjustStock(i.product_id, i.qty, `Order ${o.id} ${status}`);
    if (wasBack && !nowBack) {
      for (const i of items) {
        const p = db.prepare("SELECT stock FROM products WHERE id = ?").get(i.product_id);
        if (p && p.stock < i.qty && !db.prepare("SELECT preorder FROM products WHERE id = ?").get(i.product_id)?.preorder) bad(`Not enough stock of “${i.name}” to restore this order (${p.stock} left).`);
      }
      for (const i of items) adjustStock(i.product_id, -i.qty, `Order ${o.id} restored`);
    }
    db.prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, o.id);
    db.prepare("INSERT INTO order_events(order_id, status, note) VALUES(?,?,?)").run(o.id, status, str(note, 300) || null);
    return db.prepare("SELECT * FROM orders WHERE id = ?").get(o.id);
  });
}

module.exports = { HttpError, bad, str, int, normPhone, STATUSES, RESTOCKED, PAYMENTS, SOURCES, orderOut, createOrder, changeStatus };
