/* ==========================================================
   TARZ — admin API, part 2: Visitors, Analytics, Inbox, Canvas
   (templates + audience), Documents, returns (RMA), Activity log.
   Mounted by admin.js after the login check.
   ========================================================== */
const { db, tx, getSettings } = require("./db");
const { bad, str, int, normPhone, orderOut, changeStatus, HttpError } = require("./orders");
const { level, load } = require("./visitors");
const render = require("./documents");

const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const LIVE = "status NOT IN ('cancelled','returned')";
const DAY = 864e5;
const ms = s => Date.parse(String(s).replace(" ", "T") + "Z");
const csvCell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
function sendCsv(res, name, head, rows) {
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` });
  res.send("\uFEFF" + [head, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n"));
}

/** Write one line to the activity log. */
function audit(action, what, details) {
  db.prepare("INSERT INTO activity(action, what, details) VALUES(?,?,?)").run(String(action).slice(0, 40), String(what).slice(0, 120), details ? String(details).slice(0, 300) : null);
}

const TEMPLATE_DEFAULTS = [
  ["Order confirmed", "Assalamu alaikum {name}! Apnar Tarz order {order} confirm hoyeche. Total: {total}. 2-3 diner moddhe delivery. Dhonnobad!"],
  ["Shipped", "{name}, apnar order {order} courier-e deya hoyeche. Shighroi pouche jabe. — Tarz"],
  ["Payment check", "{name}, order {order} confirm korte bKash/Nagad payment-er Transaction ID pathan, please."],
  ["Return photo", "{name}, return-er jonno churi-r chobi pathan (size shoho). Order: {order}"],
  ["Sorry for delay", "{name}, deri-r jonno dukkhito. Apnar order {order} niye kaj cholche, kal-er moddhe update dibo."],
  ["Come back offer", "{name}, onek din Tarz-e asen ni! Code WELCOME10 diye 10% off pan. tarz.com.bd"]
];
function seedTemplates() {
  if (!one("SELECT COUNT(*) n FROM templates").n) for (const [n, b] of TEMPLATE_DEFAULTS) db.prepare("INSERT INTO templates(name, channel, body) VALUES(?, 'whatsapp', ?)").run(n, b);
}

module.exports = function mount(router, { customerRows, sum }) {
  seedTemplates();

  /* ---------- activity log: every successful change made in the admin ---------- */
  const NAMES = { orders: "order", products: "product", coupons: "coupon", settings: "settings", customers: "customer", "ad-spend": "ad spend", templates: "template",
    documents: "document", messages: "message", visitors: "visitor", upload: "photo", password: "password" };
  router.use((req, res, next) => {
    if (req.method === "GET") return next();
    res.on("finish", () => {
      if (res.statusCode >= 400) return;
      const parts = req.path.split("/").filter(Boolean);
      const kind = NAMES[parts[0]] || parts[0];
      const verb = { POST: "create", PUT: "update", PATCH: "update", DELETE: "delete" }[req.method];
      const b = req.body || {};
      let action = verb, detail = parts.slice(1).join(" ");
      if (parts[0] === "orders" && req.method === "PATCH") { action = b.status ? "status" : "update"; detail = parts[1] + (b.status ? " → " + b.status : b.courier_cost !== undefined ? " courier cost ৳" + b.courier_cost : b.on_hold !== undefined ? (b.on_hold ? " put on hold" : " hold removed") : b.customer ? " address edited" : " note"); }
      else if (parts[0] === "orders" && parts[2] === "rma") { action = "return"; detail = parts[1] + " — " + str(b.reason, 80); }
      else if (parts[0] === "orders" && req.method === "POST") { detail = "typed-in order (" + (b.source || "phone") + ") for " + str(b.customer?.name, 40); }
      else if (parts[0] === "products" && parts[2] === "stock") { action = "stock"; detail = "#" + parts[1] + " " + (b.change > 0 ? "+" : "") + b.change + (b.reason ? " · " + str(b.reason, 60) : ""); }
      else if (parts[0] === "products" && b.name) detail = str(b.name, 60) + (parts[1] ? " (#" + parts[1] + ")" : "");
      else if (parts[0] === "coupons" && b.code) detail = str(b.code, 30).toUpperCase() + " " + b.percent + "%" + (b.active === false ? " (off)" : "");
      else if (parts[0] === "settings") detail = Object.keys(b).join(", ");
      else if (parts[0] === "customers") { action = b.blocked ? "block" : "update"; detail = parts[1] + (b.tags ? " tags: " + str(b.tags, 40) : ""); }
      else if (parts[0] === "ad-spend" && b.amount) detail = b.month + " ৳" + b.amount;
      else if (parts[0] === "messages") { action = b.dir === "in" ? "log reply" : "message"; detail = parts[1] + " via " + (b.channel || "whatsapp"); }
      else if (parts[0] === "password") { action = "change"; detail = ""; }
      if (parts[0] === "templates" && parts[1] === "render") return;
      audit(action, kind, detail);
    });
    next();
  });
  router.get("/activity", (req, res) => {
    const q = str(req.query.q, 60), per = 50, page = Math.max(1, int(req.query.page) || 1);
    const where = q ? "WHERE action LIKE ? OR what LIKE ? OR details LIKE ?" : "", args = q ? Array(3).fill(`%${q}%`) : [];
    const total = one(`SELECT COUNT(*) n FROM activity ${where}`, ...args).n;
    res.json({ total, page, pages: Math.max(1, Math.ceil(total / per)), rows: all(`SELECT * FROM activity ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...args, per, (page - 1) * per) });
  });

  /* ==========================================================
     VISITORS
     ========================================================== */
  const days = q => Math.min(365, Math.max(1, int(q.days) || 30));
  function visitorList(q) {
    const since = Date.now() - days(q) * DAY, s = str(q.q, 60).toLowerCase();
    let list = all("SELECT * FROM visitors WHERE last_seen >= ? ORDER BY last_seen DESC", since).map(load);
    if (q.type === "new") list = list.filter(v => v.visit_count <= 1);
    if (q.type === "returning") list = list.filter(v => v.visit_count > 1);
    if (["human", "suspicious", "bot"].includes(q.bot)) list = list.filter(v => level(v.bot_score) === q.bot);
    if (["desktop", "mobile", "tablet", "bot"].includes(q.device)) list = list.filter(v => v.device_type === q.device);
    if (q.country) list = list.filter(v => v.country === q.country);
    if (s) list = list.filter(v => [v.id, v.ip, v.city, v.country, v.browser, v.os, v.isp].some(x => String(x || "").toLowerCase().includes(s)));
    return list;
  }
  const vrow = v => ({ id: v.id, first_seen: v.first_seen, last_seen: v.last_seen, visits: v.visit_count, pageviews: v.pageviews, ip: v.ip, city: v.city, country: v.country,
    device: v.device_type, browser: v.browser, os: v.os, bot_score: v.bot_score, bot_level: level(v.bot_score), top_reason: v.bot_reasons[0]?.text || "", interacted: !!v.interacted,
    customer: one("SELECT name, phone FROM orders WHERE visitor_id = ? ORDER BY created_at DESC LIMIT 1", v.id) || null });
  const tally = (list, key) => { const o = {}; for (const v of list) { const k = key(v) || "Unknown"; o[k] = (o[k] || 0) + 1; } return Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, n]) => ({ name, n })); };
  router.get("/visitors", (req, res) => {
    const list = visitorList(req.query), since = Date.now() - days(req.query) * DAY;
    const everyone = all("SELECT * FROM visitors WHERE last_seen >= ?", since).map(load);
    const per = 25, page = Math.max(1, int(req.query.page) || 1);
    res.json({
      days: days(req.query),
      summary: {
        visitors: everyone.length, newVisitors: everyone.filter(v => v.visit_count <= 1).length, returning: everyone.filter(v => v.visit_count > 1).length,
        pageviews: everyone.reduce((s, v) => s + v.pageviews, 0), suspicious: everyone.filter(v => level(v.bot_score) === "suspicious").length,
        bots: everyone.filter(v => level(v.bot_score) === "bot").length, liveNow: everyone.filter(v => Date.now() - v.last_seen < 5 * 60e3).length
      },
      countries: tally(everyone, v => v.country), devices: tally(everyone, v => ({ mobile: "Mobile", tablet: "Tablet", desktop: "Desktop", bot: "Bot" })[v.device_type]),
      browsers: tally(everyone, v => (v.browser || "").replace(/ \d+$/, "")), systems: tally(everyone, v => (v.os || "").replace(/ [\d./]+$/, "")),
      total: list.length, page, pages: Math.max(1, Math.ceil(list.length / per)), rows: list.slice((page - 1) * per, page * per).map(vrow)
    });
  });
  router.get("/visitors.csv", (req, res) => {
    const list = visitorList(req.query);
    sendCsv(res, `tarz-visitors-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Visitor ID", "First seen", "Last seen", "Visits", "Pages", "IP", "City", "Country", "ISP", "Device", "Browser", "OS", "Bot score", "Bot reasons"],
      list.map(v => [v.id, new Date(v.first_seen).toISOString(), new Date(v.last_seen).toISOString(), v.visit_count, v.pageviews, v.ip, v.city, v.country, v.isp, v.device_type, v.browser, v.os, v.bot_score, v.bot_reasons.map(r => r.text).join("; ")]));
  });
  router.get("/visitors/:id", (req, res) => {
    const v = load(one("SELECT * FROM visitors WHERE id = ?", req.params.id));
    if (!v) return res.status(404).json({ error: "Visitor not found" });
    res.json({ ...v, bot_level: level(v.bot_score), pages: all("SELECT visit_no, path, title, referrer, ts FROM pageviews WHERE visitor_id = ? ORDER BY ts DESC LIMIT 500", v.id),
      events: all("SELECT type, product_id, ts FROM site_events WHERE visitor_id = ? ORDER BY ts DESC LIMIT 100", v.id),
      orders: all("SELECT id, name, phone, total, status, created_at FROM orders WHERE visitor_id = ? ORDER BY created_at DESC", v.id) });
  });
  router.delete("/visitors/:id", (req, res) => {
    db.prepare("UPDATE orders SET visitor_id = NULL WHERE visitor_id = ?").run(req.params.id);
    if (!db.prepare("DELETE FROM visitors WHERE id = ?").run(req.params.id).changes) return res.status(404).json({ error: "Visitor not found" });
    res.json({ ok: true });
  });

  /* ==========================================================
     ANALYTICS
     ========================================================== */
  const GROUPS = ["Website", "Social (Facebook, Instagram)", "WhatsApp", "Phone / shop"];
  const groupOf = s => (s === "whatsapp" ? "WhatsApp" : s === "facebook" || s === "instagram" ? "Social (Facebook, Instagram)" : s === "phone" || s === "shop" ? "Phone / shop" : "Website");
  router.get("/analytics", (req, res) => {
    const d = [7, 30, 90].includes(int(req.query.days)) ? int(req.query.days) : 30;
    const now = Date.now(), since = now - d * DAY;
    const srcs = String(req.query.sources || "").split(",").filter(Boolean);
    const okSrc = o => !srcs.length || srcs.includes(o.source);
    const orders = all(`SELECT id, phone, district, source, total, created_at FROM orders WHERE ${LIVE}`).map(o => ({ ...o, t: ms(o.created_at) })).filter(okSrc);
    const inRange = orders.filter(o => o.t >= since);

    // cohort retention: of the customers whose first order was in month M, how many ordered again within 30/60/90 days
    const byPhone = {};
    for (const o of orders) (byPhone[o.phone] = byPhone[o.phone] || []).push(o.t);
    const cohorts = {};
    for (const ts of Object.values(byPhone)) { ts.sort((a, b) => a - b); const k = new Date(ts[0] + 6 * 36e5).toISOString().slice(0, 7); (cohorts[k] = cohorts[k] || []).push(ts); }
    const cohort = Object.keys(cohorts).sort().slice(-6).map(m => {
      const list = cohorts[m], youngest = Math.min(...list.map(ts => (now - ts[0]) / DAY));
      const pct = n => (youngest >= n ? Math.round(list.filter(ts => ts.slice(1).some(t => t - ts[0] <= n * DAY)).length / list.length * 100) : null);
      return { cohort: m, customers: list.length, d30: pct(30), d60: pct(60), d90: pct(90) };
    });

    // revenue by week and where the order came from
    const weeks = Math.min(12, Math.ceil(d / 7)), attribution = [];
    for (let i = weeks - 1; i >= 0; i--) {
      const end = now - i * 7 * DAY, start = end - 7 * DAY, row = { week: "W" + (weeks - i), from: new Date(start + 6 * 36e5).toISOString().slice(5, 10) };
      for (const g of GROUPS) row[g] = 0;
      for (const o of orders) if (o.t > start && o.t <= end) row[groupOf(o.source)] += o.total;
      attribution.push(row);
    }

    // districts, with growth against the period before
    const prev = orders.filter(o => o.t >= since - d * DAY && o.t < since), dist = {};
    for (const o of inRange) { const k = o.district || "Unknown"; dist[k] = dist[k] || { name: k, revenue: 0, orders: 0 }; dist[k].revenue += o.total; dist[k].orders++; }
    const districts = Object.values(dist).sort((a, b) => b.revenue - a.revenue).slice(0, 8).map(x => {
      const before = prev.filter(o => o.district === x.name).reduce((s, o) => s + o.total, 0);
      return { ...x, growth: before ? Math.round((x.revenue - before) / before * 100) : null };
    });

    // product volume vs margin
    const ids = new Set(inRange.map(o => o.id));
    const sku = {};
    for (const i of all(`SELECT i.order_id, i.product_id, i.name, i.price, i.cost, i.qty, p.collection FROM order_items i LEFT JOIN products p ON p.id = i.product_id`)) {
      if (!ids.has(i.order_id)) continue;
      const s = (sku[i.product_id || i.name] = sku[i.product_id || i.name] || { name: i.name, cat: i.collection || "–", volume: 0, rev: 0, cost: 0, hasCost: true });
      s.volume += i.qty; s.rev += i.price * i.qty; if (!i.cost) s.hasCost = false; else s.cost += i.cost * i.qty;
    }
    const skus = Object.values(sku).sort((a, b) => b.volume - a.volume).map(s => ({ name: s.name, cat: s.cat, volume: s.volume, revenue: s.rev, margin: s.hasCost && s.rev ? Math.round((s.rev - s.cost) / s.rev * 100) : null }));

    // RFM segments
    const rfm = {};
    for (const c of customerRows()) if (c.orders > 0) rfm[c.segment] = (rfm[c.segment] || 0) + 1;

    // visitor funnel + most viewed (website visitors who are not bots)
    const humans = new Set(all("SELECT id FROM visitors WHERE last_seen >= ? AND bot_score < 60", since).map(r => r.id));
    const pv = all("SELECT visitor_id, path FROM pageviews WHERE ts >= ?", since).filter(p => humans.has(p.visitor_id));
    const ev = all("SELECT visitor_id, type FROM site_events WHERE ts >= ?", since).filter(e => humans.has(e.visitor_id));
    const uniq = arr => new Set(arr).size;
    const funnel = [
      { step: "Visited the shop", n: humans.size },
      { step: "Viewed a product", n: uniq(pv.filter(p => p.path.startsWith("/tarz-product")).map(p => p.visitor_id)) },
      { step: "Added to bag", n: uniq(ev.filter(e => e.type === "cart").map(e => e.visitor_id)) },
      { step: "Reached checkout", n: uniq([...pv.filter(p => p.path.startsWith("/tarz-checkout")).map(p => p.visitor_id), ...ev.filter(e => e.type === "checkout").map(e => e.visitor_id)]) },
      { step: "Placed an order", n: one(`SELECT COUNT(DISTINCT visitor_id) n FROM orders WHERE visitor_id IS NOT NULL AND created_at >= datetime(?, 'unixepoch')`, Math.floor(since / 1000)).n }
    ];
    const views = {};
    for (const p of pv) { const m = /[?&]id=(\d+)/.exec(p.path); if (p.path.startsWith("/tarz-product") && m) views[m[1]] = (views[m[1]] || 0) + 1; }
    const carts = {};
    for (const e of all("SELECT product_id FROM site_events WHERE type = 'cart' AND ts >= ?", since)) if (e.product_id) carts[e.product_id] = (carts[e.product_id] || 0) + 1;
    const mostViewed = Object.entries(views).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ id: Number(id), name: one("SELECT name FROM products WHERE id = ?", id)?.name || "Deleted product #" + id, views: n, carts: carts[id] || 0 }));

    // live activity: last 30 minutes
    const liveSince = now - 30 * 60e3;
    const live = [
      ...all("SELECT p.ts, p.path, p.title, v.city, v.device_type, v.id vid FROM pageviews p JOIN visitors v ON v.id = p.visitor_id WHERE p.ts >= ? AND v.bot_score < 60 ORDER BY p.ts DESC LIMIT 25", liveSince).map(r => ({ ...r, kind: "view" })),
      ...all("SELECT e.ts, e.type, e.product_id, v.city, v.device_type, v.id vid FROM site_events e JOIN visitors v ON v.id = e.visitor_id WHERE e.ts >= ? ORDER BY e.ts DESC LIMIT 15", liveSince).map(r => ({ ...r, kind: r.type, title: r.product_id ? one("SELECT name FROM products WHERE id = ?", r.product_id)?.name : "" }))
    ].sort((a, b) => b.ts - a.ts).slice(0, 25);

    const bySource = {};
    for (const o of inRange) bySource[groupOf(o.source)] = (bySource[groupOf(o.source)] || 0) + o.total;
    res.json({ days: d, groups: GROUPS, totals: { revenue: sum(inRange, "total"), orders: inRange.length }, bySource, cohort, attribution, districts, skus,
      rfm: Object.entries(rfm).map(([name, value]) => ({ name, value })), funnel, mostViewed, live, liveNow: one("SELECT COUNT(*) n FROM visitors WHERE last_seen >= ? AND bot_score < 60", now - 5 * 60e3).n });
  });

  /* ==========================================================
     INBOX — messages per customer (by phone)
     ========================================================== */
  router.get("/messages/:phone", (req, res) => res.json(all("SELECT * FROM messages WHERE phone = ? ORDER BY id", normPhone(req.params.phone))));
  router.post("/messages/:phone", (req, res) => {
    const phone = normPhone(req.params.phone), b = req.body || {};
    if (!one("SELECT 1 FROM orders WHERE phone = ?", phone)) return res.status(404).json({ error: "Customer not found" });
    const text = str(b.text, 2000);
    if (!text) bad("Write a message first.");
    const dir = b.dir === "in" ? "in" : "out", channel = ["whatsapp", "messenger", "sms", "phone"].includes(b.channel) ? b.channel : "whatsapp";
    db.prepare("INSERT INTO messages(phone, dir, channel, text) VALUES(?,?,?,?)").run(phone, dir, channel, text);
    res.status(201).json({ ok: true });
  });
  router.get("/inbox", (req, res) => {
    // customers with their last message, newest conversation first
    const last = Object.fromEntries(all("SELECT phone, MAX(at) at, COUNT(*) n FROM messages GROUP BY phone").map(r => [r.phone, r]));
    const q = str(req.query.q, 60).toLowerCase();
    const rows = customerRows().filter(c => !q || [c.name, c.phone, c.district].join(" ").toLowerCase().includes(q))
      .map(c => ({ phone: c.phone, name: c.name, district: c.district, segment: c.segment, spent: c.spent, orders: c.orders, lastMsg: last[c.phone]?.at || null, msgs: last[c.phone]?.n || 0 }))
      .sort((a, b) => String(b.lastMsg || "").localeCompare(String(a.lastMsg || "")) || b.spent - a.spent);
    res.json(rows.slice(0, 80));
  });

  /* ==========================================================
     CANVAS — message templates + audience builder
     ========================================================== */
  router.get("/templates", (req, res) => res.json(all("SELECT * FROM templates ORDER BY id")));
  const tplIn = b => {
    const name = str(b?.name, 60), body = str(b?.body, 1000);
    if (name.length < 2) bad("Give the template a name.");
    if (body.length < 5) bad("Write the message.");
    return { name, body, channel: ["whatsapp", "messenger", "sms"].includes(b.channel) ? b.channel : "whatsapp" };
  };
  router.post("/templates/render", (req, res) => {
    const b = req.body || {};
    const t = one("SELECT body FROM templates WHERE id = ?", int(b.templateId));
    const body = t ? t.body : str(b.body, 1000);
    if (!body) bad("Choose a template.");
    const phone = normPhone(b.phone);
    const o = (b.orderId && one("SELECT * FROM orders WHERE id = ?", str(b.orderId, 30))) || one("SELECT * FROM orders WHERE phone = ? ORDER BY created_at DESC LIMIT 1", phone);
    const name = (o?.name || "").split(" ")[0];
    res.json({ text: body.replace(/\{name\}/g, name).replace(/\{order\}/g, o?.id || "").replace(/\{total\}/g, o ? "৳" + o.total.toLocaleString("en-IN") : "").replace(/\{district\}/g, o?.district || "") });
  });
  router.post("/templates", (req, res) => {
    const t = tplIn(req.body);
    const r = db.prepare("INSERT INTO templates(name, channel, body) VALUES(?,?,?)").run(t.name, t.channel, t.body);
    res.status(201).json(one("SELECT * FROM templates WHERE id = ?", r.lastInsertRowid));
  });
  router.put("/templates/:id", (req, res) => {
    const t = tplIn(req.body);
    if (!db.prepare("UPDATE templates SET name = ?, channel = ?, body = ? WHERE id = ?").run(t.name, t.channel, t.body, int(req.params.id)).changes) return res.status(404).json({ error: "Template not found" });
    res.json(one("SELECT * FROM templates WHERE id = ?", int(req.params.id)));
  });
  router.delete("/templates/:id", (req, res) => { db.prepare("DELETE FROM templates WHERE id = ?").run(int(req.params.id)); res.json({ ok: true }); });

  function audience(q) {
    const min = Number(q.minSpent) || 0, idle = Number(q.inactiveDays) || 0, tag = str(q.tag, 30).toLowerCase(), dist = str(q.district, 40).toLowerCase();
    return customerRows().filter(c => c.orders > 0 && !c.blocked && (!q.seg || c.segment === q.seg) && (!dist || String(c.district).toLowerCase() === dist)
      && (!tag || c.tags.toLowerCase().split(",").map(x => x.trim()).includes(tag)) && c.spent >= min && (!idle || c.days >= idle)).sort((a, b) => b.spent - a.spent);
  }
  router.get("/audience", (req, res) => { const l = audience(req.query); res.json({ total: l.length, rows: l.slice(0, 300).map(c => ({ name: c.name, phone: c.phone, district: c.district, segment: c.segment, orders: c.orders, spent: c.spent, days: c.days })) }); });
  router.get("/audience.csv", (req, res) => sendCsv(res, "tarz-audience.csv", ["Name", "Phone", "District", "Segment", "Orders", "Total spent", "Days since last order"],
    audience(req.query).map(c => [c.name, c.phone, c.district, c.segment, c.orders, c.spent, c.days])));

  /* ==========================================================
     DOCUMENTS
     ========================================================== */
  const TYPES = ["Invoice", "Shipping Label", "RMA Slip", "Supplier PO"];
  const nextDocId = () => "DOC-" + ((one("SELECT MAX(CAST(substr(id, 5) AS INTEGER)) n FROM documents").n || 1000) + 1);
  const docOut = d => ({ ...d, data: JSON.parse(d.data || "{}") });
  function docHtml(d) {
    const shop = getSettings();
    if (d.type === "Supplier PO") return render.po(d, shop);
    const o = one("SELECT * FROM orders WHERE id = ?", d.ref);
    if (!o) throw new HttpError(404, "The order of this document no longer exists.");
    return { Invoice: render.invoice, "Shipping Label": render.label, "RMA Slip": render.rma }[d.type](orderOut(o, true), shop, d);
  }
  function createDoc(b) {
    if (!TYPES.includes(b.type)) bad("Choose a document type.");
    if (b.type === "Supplier PO") {
      const supplier = str(b.supplier, 80);
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 40).map(i => ({ name: str(i.name, 100), qty: int(i.qty), unitCost: int(i.unitCost) }));
      if (supplier.length < 2) bad("Enter the supplier's name.");
      if (!items.length || items.some(i => !i.name || !(i.qty > 0) || !(i.unitCost >= 0))) bad("Add at least one item with a quantity and a cost.");
      const id = nextDocId();
      db.prepare("INSERT INTO documents(id, type, ref, recipient, data) VALUES(?,?,?,?,?)").run(id, b.type, supplier, supplier,
        JSON.stringify({ poNo: "PO-" + id.slice(4), supplier, supplierPhone: str(b.supplierPhone, 20), due: str(b.due, 10), note: str(b.note, 500), items }));
      return one("SELECT * FROM documents WHERE id = ?", id);
    }
    const o = one("SELECT * FROM orders WHERE id = ?", str(b.orderId, 30).toUpperCase());
    if (!o) throw new HttpError(404, "Order not found.");
    const same = one("SELECT * FROM documents WHERE type = ? AND ref = ?", b.type, o.id);
    if (same) {
      if (b.type === "RMA Slip" && b.reason) db.prepare("UPDATE documents SET data = ? WHERE id = ?").run(JSON.stringify({ reason: str(b.reason, 300), resolution: str(b.resolution, 120) }), same.id);
      return one("SELECT * FROM documents WHERE id = ?", same.id);
    }
    if (b.type === "RMA Slip" && !["shipped", "delivered", "returned"].includes(o.status)) bad("A return slip needs an order that has been shipped.");
    const id = nextDocId();
    db.prepare("INSERT INTO documents(id, type, ref, recipient, data) VALUES(?,?,?,?,?)").run(id, b.type, o.id, o.name,
      JSON.stringify(b.type === "RMA Slip" ? { reason: str(b.reason, 300), resolution: str(b.resolution, 120) } : {}));
    return one("SELECT * FROM documents WHERE id = ?", id);
  }
  router.get("/documents", (req, res) => {
    const where = [], args = [];
    if (TYPES.includes(req.query.type)) { where.push("type = ?"); args.push(req.query.type); }
    if (["Pending", "Sent", "Signed"].includes(req.query.status)) { where.push("status = ?"); args.push(req.query.status); }
    const q = str(req.query.q, 60);
    if (q) { where.push("(id LIKE ? OR ref LIKE ? OR recipient LIKE ?)"); args.push(...Array(3).fill(`%${q}%`)); }
    const sql = where.length ? "WHERE " + where.join(" AND ") : "";
    const per = 15, page = Math.max(1, int(req.query.page) || 1), total = one(`SELECT COUNT(*) n FROM documents ${sql}`, ...args).n;
    res.json({ total, page, pages: Math.max(1, Math.ceil(total / per)), rows: all(`SELECT * FROM documents ${sql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, ...args, per, (page - 1) * per).map(docOut),
      stats: { invoices: one("SELECT COUNT(*) n FROM documents WHERE type = 'Invoice'").n, labels: one("SELECT COUNT(*) n FROM documents WHERE type = 'Shipping Label'").n,
        pendingRma: one("SELECT COUNT(*) n FROM documents WHERE type = 'RMA Slip' AND status = 'Pending'").n, pos: one("SELECT COUNT(*) n FROM documents WHERE type = 'Supplier PO'").n,
        poValue: all("SELECT data FROM documents WHERE type = 'Supplier PO' AND status != 'Signed'").reduce((s, r) => s + (JSON.parse(r.data).items || []).reduce((a, i) => a + i.qty * i.unitCost, 0), 0) } });
  });
  router.post("/documents", (req, res) => res.status(201).json(docOut(tx(() => createDoc(req.body || {})))));
  router.get("/documents/:id", (req, res) => {
    const d = one("SELECT * FROM documents WHERE id = ?", req.params.id);
    if (!d) return res.status(404).json({ error: "Document not found" });
    res.json({ ...docOut(d), html: docHtml(d) });
  });
  router.put("/documents/:id", (req, res) => {
    const s = req.body?.status;
    if (!["Pending", "Sent", "Signed"].includes(s)) bad("Invalid status.");
    if (!db.prepare("UPDATE documents SET status = ? WHERE id = ?").run(s, req.params.id).changes) return res.status(404).json({ error: "Document not found" });
    res.json(docOut(one("SELECT * FROM documents WHERE id = ?", req.params.id)));
  });
  router.delete("/documents/:id", (req, res) => { db.prepare("DELETE FROM documents WHERE id = ?").run(req.params.id); res.json({ ok: true }); });

  /* ---------- returns (RMA): mark the order returned (stock goes back) and make a return slip ---------- */
  router.post("/orders/:id/rma", (req, res) => {
    const o = one("SELECT * FROM orders WHERE id = ?", req.params.id);
    if (!o) return res.status(404).json({ error: "Order not found" });
    const reason = str(req.body?.reason, 300);
    if (reason.length < 3) bad("Write why it's being returned.");
    if (!["shipped", "delivered", "returned"].includes(o.status)) bad("Only shipped or delivered orders can be returned. Cancel it instead.");
    const doc = tx(() => {
      if (o.status !== "returned") changeStatus(o.id, "returned", "Return: " + reason);
      return createDoc({ type: "RMA Slip", orderId: o.id, reason, resolution: req.body?.resolution });
    });
    res.status(201).json(docOut(doc));
  });

  /* ---------- pre-orders: products sold beyond stock ---------- */
  router.get("/preorders", (req, res) => {
    res.json(all("SELECT id, name, sku, stock, eta FROM products WHERE preorder = 1 ORDER BY eta").map(p => ({ ...p,
      open: one(`SELECT COALESCE(SUM(i.qty),0) n FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.product_id = ? AND o.status IN ('pending','confirmed','processing')`, p.id).n,
      owed: Math.max(0, -p.stock) })));
  });

  /* ---------- customer 360 extras: chat + web activity ---------- */
  router.get("/customers/:phone/activity", (req, res) => {
    const phone = normPhone(req.params.phone);
    const vids = all("SELECT DISTINCT visitor_id FROM orders WHERE phone = ? AND visitor_id IS NOT NULL", phone).map(r => r.visitor_id);
    const pages = vids.length ? all(`SELECT path, title, ts FROM pageviews WHERE visitor_id IN (${vids.map(() => "?").join(",")}) ORDER BY ts DESC LIMIT 40`, ...vids) : [];
    res.json({ messages: all("SELECT * FROM messages WHERE phone = ? ORDER BY id DESC LIMIT 30", phone), pages, visitors: vids });
  });
};
module.exports.audit = audit;
