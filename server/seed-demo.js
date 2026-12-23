/* Fills an EMPTY Tarz database with made-up orders so you can see every admin screen working.
   Usage (in the tarz folder):  node server/seed-demo.js          -> 40 demo orders
   It refuses to run if there are already orders. Never run it on your real shop data. */
const { db, adjustStock } = require("./db");
const { createOrder, changeStatus } = require("./orders");
require("./db").seed();

const N = Number(process.argv[2]) || 40;
if (db.prepare("SELECT COUNT(*) n FROM orders").get().n) { console.log("There are already orders. Nothing changed."); process.exit(0); }

// plenty of stock + a cost price so Finance can show profit
for (const p of db.prepare("SELECT id, price, stock, cost_price FROM products").all()) {
  if (p.cost_price == null) db.prepare("UPDATE products SET cost_price = ? WHERE id = ?").run(Math.round(p.price * (0.42 + (p.id % 4) * 0.06)), p.id);
  if (p.stock < 40) adjustStock(p.id, 40 - p.stock, "Demo restock");
}
const people = [["Nusrat Jahan", "Dhaka"], ["Karim Uddin", "Chattogram"], ["Fatema Khatun", "Sylhet"], ["Arif Hossain", "Rajshahi"], ["Sumaiya Begum", "Dhaka"],
  ["Tanvir Ahmed", "Khulna"], ["Riya Akter", "Dhaka"], ["Salma Khanam", "Mymensingh"], ["Mehedi Hasan", "Chattogram"], ["Tahmina Islam", "Dhaka"], ["Jannat Ara", "Barishal"]];
const pays = ["cod", "bkash", "cod", "nagad", "cod"], srcs = ["website", "website", "whatsapp", "facebook", "website", "phone"];
const PATHS = [["confirmed", "processing", "shipped", "delivered"], ["confirmed", "processing", "shipped", "delivered"], ["confirmed", "shipped", "delivered"],
  ["confirmed", "shipped"], ["confirmed"], [], ["cancelled"], ["confirmed", "shipped", "returned"], ["confirmed", "processing", "shipped", "delivered"]];
const ids = db.prepare("SELECT id FROM products").all().map(r => r.id);
const DAY = 864e5;
for (let i = 0; i < N; i++) {
  const [name, district] = people[i % people.length];
  const a = ids[(i * 3) % ids.length], b = ids[(i * 5 + 1) % ids.length];
  const payment = pays[i % pays.length];
  const o = createOrder({
    customer: { name, phone: "0171100" + String(1000 + (i % people.length)), district, area: "Area " + (i % 7 + 1), address: `House ${i + 3}, Road ${1 + (i % 9)}` },
    zone: district === "Dhaka" ? "inside" : "outside", payment, trx: payment === "cod" ? "" : "DEMO" + (100000 + i),
    source: srcs[i % srcs.length], items: i % 3 ? [{ id: a, size: "2.6", qty: 1 }] : [{ id: a, size: "2.4", qty: 1 }, { id: b, size: "2.8", qty: 2 }]
  }, { staff: true });
  const ageMs = i >= N - 5 ? (N - 1 - i) * 40 * 60e3 : Math.floor((N - i) * (30 / N) * DAY);
  const when = new Date(Date.now() - ageMs).toISOString().slice(0, 19).replace("T", " ");
  db.prepare("UPDATE orders SET created_at = ?, courier_cost = ? WHERE id = ?").run(when, district === "Dhaka" ? 60 : 110, o.id);
  db.prepare("UPDATE order_events SET at = ? WHERE order_id = ?").run(when, o.id);
  const path = i >= N - 4 ? [] : i >= N - 7 ? ["confirmed"] : PATHS[i % PATHS.length];
  path.forEach((s, k) => {
    changeStatus(o.id, s);
    const at = new Date(Date.now() - ageMs + (k + 1) * 20 * 36e5).toISOString().slice(0, 19).replace("T", " ");
    db.prepare("UPDATE order_events SET at = ? WHERE id = (SELECT MAX(id) FROM order_events WHERE order_id = ?)").run(at, o.id);
  });
}
// demo website visitors (so Visitors and Analytics have something to show)
const UAS = [
  ["mobile", "Chrome 131", "Android 14", "Mozilla/5.0 (Linux; Android 14) Mobile Chrome/131"], ["mobile", "Facebook app", "Android 13", "Mozilla/5.0 (Linux; Android 13) Mobile FBAV/450"],
  ["mobile", "Safari 18", "iOS 18", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Safari"], ["desktop", "Chrome 131", "Windows 10/11", "Mozilla/5.0 (Windows NT 10.0) Chrome/131"],
  ["bot", "Unknown", "Linux", "Mozilla/5.0 (compatible; Googlebot/2.1)"]];
const CITIES = [["Dhaka", "Bangladesh"], ["Chattogram", "Bangladesh"], ["Sylhet", "Bangladesh"], ["Rajshahi", "Bangladesh"], ["Khulna", "Bangladesh"], ["London", "United Kingdom"], ["Dubai", "United Arab Emirates"]];
const orderIds = db.prepare("SELECT id, created_at FROM orders WHERE source = 'website' ORDER BY created_at").all();
for (let i = 0; i < 70; i++) {
  const [device, browser, os, ua] = UAS[i % 9 === 0 ? 4 : i % 4], [city, country] = CITIES[i % 13 < 9 ? i % 5 : 5 + (i % 2)];
  const id = "demo" + String(i).padStart(8, "0"), first = Date.now() - ((70 - i) / 70) * 30 * DAY - 3600e3, visits = 1 + (i % 3 === 0 ? 2 : 0);
  const pages = ["/tarz.html", "/tarz-shop.html", `/tarz-product.html?id=${1 + (i % 9)}`, `/tarz-product.html?id=${1 + ((i * 2) % 9)}`, "/tarz-cart.html", "/tarz-checkout.html"].slice(0, 2 + (i % 5));
  const bot = device === "bot";
  db.prepare(`INSERT INTO visitors(id, fingerprint, browser_ids, first_seen, last_seen, visit_count, pageviews, ip, ips, city, country, isp, device_type, browser, os, bot_name, user_agent, screen, timezone, language,
              referrer, interacted, bot_score, bot_reasons) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, id, JSON.stringify([id]), first, first + pages.length * 60e3 + (visits - 1) * 2 * DAY, visits, pages.length, `103.${i % 200}.${i}.5`, "[]", city, country, bot ? "Google LLC" : "Grameenphone",
      device, browser, os, bot ? "Googlebot" : "", ua, device === "mobile" ? "412x915@2.6" : "1920x1080@1", bot ? "" : "Asia/Dhaka", "en-US", i % 3 ? "facebook.com/" : "", bot ? 0 : 1,
      bot ? 85 : i % 11 === 0 ? 35 : 0, JSON.stringify(bot ? [{ points: 70, text: "User-agent says it is a bot or script (Googlebot)" }, { points: 25, text: "IP belongs to a data centre / cloud server (Google LLC)" }] : i % 11 === 0 ? [{ points: 25, text: "IP belongs to a data centre / cloud server" }, { points: 10, text: "Browser time zone does not match the IP's" }] : []));
  pages.forEach((p, k) => db.prepare("INSERT INTO pageviews(visitor_id, visit_no, path, title, referrer, ts) VALUES(?,?,?,?,?,?)").run(id, 1, p, "Tarz", "", first + k * 60e3));
  if (pages.length >= 5) db.prepare("INSERT INTO site_events(visitor_id, type, product_id, ts) VALUES(?,?,?,?)").run(id, "cart", 1 + (i % 9), first + 3 * 60e3);
  if (pages.length >= 6 && orderIds.length) db.prepare("UPDATE orders SET visitor_id = ? WHERE id = ?").run(id, orderIds.shift().id);
}
// a few logged messages and a supplier purchase order
const firstPhone = db.prepare("SELECT phone FROM orders ORDER BY created_at LIMIT 1").get().phone;
db.prepare("INSERT INTO messages(phone, dir, channel, text) VALUES(?, 'out', 'whatsapp', 'Assalamu alaikum! Apnar order confirm hoyeche.')").run(firstPhone);
db.prepare("INSERT INTO messages(phone, dir, channel, text) VALUES(?, 'in', 'whatsapp', 'Dhonnobad! Kobe pabo?')").run(firstPhone);
db.prepare("INSERT INTO documents(id, type, ref, recipient, data) VALUES('DOC-1001', 'Supplier PO', 'Rahim Karigar', 'Rahim Karigar', ?)")
  .run(JSON.stringify({ poNo: "PO-1001", supplier: "Rahim Karigar", supplierPhone: "01700000000", due: "2027-01-10", note: "Demo order", items: [{ name: "Silk thread bangle blanks (2.6)", qty: 100, unitCost: 120 }, { name: "Kundan stones (pack)", qty: 20, unitCost: 350 }] }));
const m = new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 7);
db.prepare("INSERT INTO ad_spend(month, amount, note) VALUES(?, 3500, 'Facebook ads (demo)')").run(m);
console.log(`Added ${N} demo orders.`);
