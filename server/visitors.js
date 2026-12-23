/* ==========================================================
   TARZ — website visitors (same idea as the Bornoayan admin)
   The website sends one small call per page view (js/tarz-visit.js).
   The server adds IP, approximate place, device/browser/OS and a bot score.
   ========================================================== */
const { db } = require("./db");

/* ---------------- device / browser / OS from the user-agent ---------------- */
const BOT_UA = /(bot\b|bot\/|crawl|spider|slurp|bingpreview|mediapartners|facebookexternalhit|facebot|telegrambot|twitterbot|linkedinbot|embedly|discordbot|applebot|yandex(bot|images)|baiduspider|duckduck|semrush|ahrefs|mj12|dotbot|petalbot|bytespider|gptbot|claudebot|ccbot|perplexity|headlesschrome|phantomjs|selenium|puppeteer|playwright|python|curl\/|wget|httpclient|okhttp|axios|node-fetch|undici|go-http|java\/|libwww|scrapy|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|statuscake)/i;
const BOT_NAME = [[/googlebot|google-inspectiontool|adsbot-google|mediapartners/i, "Googlebot"], [/bingbot|bingpreview/i, "Bingbot"], [/facebookexternalhit|facebot/i, "Facebook crawler"],
  [/yandex/i, "Yandex"], [/baidu/i, "Baidu"], [/ahrefs/i, "Ahrefs"], [/semrush/i, "Semrush"], [/gptbot/i, "GPTBot"], [/claudebot/i, "ClaudeBot"], [/bytespider/i, "Bytespider"],
  [/headlesschrome/i, "Headless Chrome"], [/puppeteer/i, "Puppeteer"], [/playwright/i, "Playwright"], [/selenium/i, "Selenium"], [/lighthouse|pagespeed/i, "Lighthouse"],
  [/python/i, "Python script"], [/curl\//i, "curl"], [/wget/i, "wget"], [/node-fetch|undici|axios/i, "Node.js script"]];
const ver = (m, i = 1) => (m && m[i] ? m[i].replace(/_/g, ".").split(".").slice(0, 2).join(".") : "");

function parseOS(ua, hints = {}, sig = {}) {
  let m;
  if ((m = /Windows NT ([\d.]+)/.exec(ua))) {
    const nt = m[1], pv = parseInt(String(hints.platformVersion || "").split(".")[0], 10);
    if (nt === "10.0") return pv >= 13 ? "Windows 11" : pv > 0 ? "Windows 10" : "Windows 10/11";
    return "Windows " + ({ "6.3": "8.1", "6.2": "8", "6.1": "7" }[nt] || nt);
  }
  if (/Android/.test(ua) && hints.platformVersion) return "Android " + String(hints.platformVersion).split(".")[0];
  if ((m = /Android ([\d.]+)/.exec(ua))) return "Android " + ver(m).split(".")[0];
  if ((m = /(?:iPhone|iPod).*? OS (\d+[_\d]*)/.exec(ua))) return "iOS " + ver(m).split(".")[0];
  if ((m = /iPad.*? OS (\d+[_\d]*)/.exec(ua))) return "iPadOS " + ver(m).split(".")[0];
  if (/Macintosh|Mac OS X/.test(ua)) return (sig.touch || 0) > 1 ? "iPadOS" : "macOS";
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Linux/.test(ua)) return "Linux";
  return hints.platform || "Unknown";
}
function parseBrowser(ua) {
  const rules = [[/FBAN|FBAV|FB_IAB/, "Facebook app"], [/Instagram/, "Instagram app"], [/SamsungBrowser\/([\d.]+)/, "Samsung Internet"],
    [/OPR\/([\d.]+)|Opera\/([\d.]+)/, "Opera"], [/Edg(?:e|A|iOS)?\/([\d.]+)/, "Edge"], [/UCBrowser\/([\d.]+)/, "UC Browser"], [/MiuiBrowser\/([\d.]+)/, "Mi Browser"],
    [/(?:Firefox|FxiOS)\/([\d.]+)/, "Firefox"], [/CriOS\/([\d.]+)/, "Chrome"], [/HeadlessChrome\/([\d.]+)/, "Headless Chrome"], [/Chrome\/([\d.]+)/, "Chrome"],
    [/Version\/([\d.]+).*Safari/, "Safari"], [/Safari/, "Safari"]];
  for (const [re, name] of rules) { const m = re.exec(ua); if (m) { const v = (m.slice(1).find(Boolean) || "").split(".")[0]; return v ? name + " " + v : name; } }
  return "Unknown";
}
function parseUA(ua = "", hints = {}, sig = {}) {
  ua = String(ua || "");
  const isBot = BOT_UA.test(ua), botName = isBot ? (BOT_NAME.find(([re]) => re.test(ua)) || [null, "Bot / script"])[1] : "";
  const os = parseOS(ua, hints, sig);
  let deviceType = "desktop";
  if (isBot) deviceType = "bot";
  else if (/iPad|Tablet|Kindle/.test(ua) || os === "iPadOS" || (/Android/.test(ua) && !/Mobile/.test(ua))) deviceType = "tablet";
  else if (hints.mobile === true || /Mobi|iPhone|iPod|Android.*Mobile|Opera Mini/.test(ua)) deviceType = "mobile";
  return { deviceType, browser: parseBrowser(ua), os, botName };
}

/* ---------------- bot score 0–100 with reasons ---------------- */
const level = s => (s >= 60 ? "bot" : s >= 30 ? "suspicious" : "human");
function tzOffset(tz) {
  try { return new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(new Date()).find(p => p.type === "timeZoneName").value; } catch { return null; }
}
function botScore(v, sig = {}, counts = {}) {
  const reasons = [], add = (points, text) => reasons.push({ points, text });
  const desktop = v.device_type === "desktop", chromey = /^(Chrome|Edge|Opera|Samsung)/.test(v.browser || "");
  if (v.device_type === "bot") add(70, `User-agent says it is a bot or script (${v.bot_name || "unknown"})`);
  if (sig.webdriver) add(50, "Browser is remote-controlled (navigator.webdriver = true)");
  if (/swiftshader|llvmpipe|softpipe/i.test(sig.gpu || "")) add(30, "Software graphics, typical for headless browsers");
  if (sig.langs === 0) add(15, "Browser reports no languages");
  if (chromey && sig.chrome === false && !/iOS|iPadOS/.test(v.os || "")) add(15, "Says it is Chrome but window.chrome is missing");
  if (desktop && sig.plugins === 0 && /^(Chrome|Edge|Firefox)/.test(v.browser || "")) add(10, "No browser plugins on a desktop browser");
  if (sig.screen0) add(20, "Screen or window size is 0");
  if (v.device_type === "mobile" && sig.touch === 0) add(15, "Phone user-agent but no touch screen (emulated phone?)");
  if (v.hosting) add(25, `IP belongs to a data centre / cloud server${v.isp ? " (" + v.isp + ")" : ""}, not a home or mobile connection`);
  if (v.proxy) add(15, "IP is a known proxy or VPN");
  if (v.timezone && v.ip_timezone) { const a = tzOffset(v.timezone), b = tzOffset(v.ip_timezone); if (a && b && a !== b) add(10, `Browser time zone ${v.timezone} does not match the IP's ${v.ip_timezone} (VPN?)`); }
  if ((counts.perMinute || 0) > 20) add(20, `${counts.perMinute} pages in one minute`);
  else if ((counts.perMinute || 0) > 10) add(10, `${counts.perMinute} pages in one minute (very fast)`);
  if ((v.pageviews || 0) >= 5 && !v.interacted) add(15, `${v.pageviews} pages without any mouse, touch, scroll or key press`);
  if ((counts.visitorsOnIp || 0) > 10) add(10, `${counts.visitorsOnIp} different visitors from this IP in the last hour`);
  return { score: Math.min(100, reasons.reduce((s, r) => s + r.points, 0)), reasons: reasons.sort((a, b) => b.points - a.points) };
}

/* ---------------- approximate place for an IP ----------------
   GEO_PROVIDER = ipwhois (default, https://ipwho.is) | ipapi (ip-api.com) | none  */
const PRIVATE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|fc|fd|fe80:|::ffff:(127|10|192\.168)\.)/i;
const DATACENTER = /(amazon|aws|google cloud|google llc|microsoft|azure|digitalocean|linode|akamai|ovh|hetzner|vultr|contabo|m247|datacamp|leaseweb|oracle|alibaba|tencent|scaleway|cloudflare|fastly|hostinger|hostwinds|ionos|hosting|data ?cent(er|re)|\bvps\b)/i;
const geoCache = new Map();
async function geoLookup(rawIp) {
  const ip = String(rawIp || "").replace(/^::ffff:/, "");
  if (!ip) return null;
  if (PRIVATE.test(ip)) return { city: "Local network", country: "Local", country_code: "", isp: "", ip_timezone: "", hosting: 0, proxy: 0 };
  const hit = geoCache.get(ip);
  if (hit && Date.now() - hit.at < 864e5) return hit.geo;
  const provider = (process.env.GEO_PROVIDER || "ipwhois").toLowerCase();
  if (provider === "none") return null;
  const tries = provider === "ipapi" ? ["ipapi", "ipwhois"] : ["ipwhois", "ipapi"];
  for (const t of tries) {
    try {
      let g;
      if (t === "ipwhois") {
        const j = await (await fetch("https://ipwho.is/" + encodeURIComponent(ip), { signal: AbortSignal.timeout(4000) })).json();
        if (!j || j.success === false) throw new Error(j?.message || "failed");
        const c = j.connection || {};
        g = { city: j.city || "", region: j.region || "", country: j.country || "", country_code: j.country_code || "", isp: c.isp || c.org || "", ip_timezone: j.timezone?.id || "", hosting: DATACENTER.test((c.isp || "") + " " + (c.org || "")) ? 1 : 0, proxy: 0 };
      } else {
        const j = await (await fetch("http://ip-api.com/json/" + encodeURIComponent(ip) + "?fields=status,country,countryCode,regionName,city,timezone,isp,org,proxy,hosting", { signal: AbortSignal.timeout(4000) })).json();
        if (!j || j.status !== "success") throw new Error("failed");
        g = { city: j.city || "", region: j.regionName || "", country: j.country || "", country_code: j.countryCode || "", isp: j.isp || j.org || "", ip_timezone: j.timezone || "", hosting: j.hosting || DATACENTER.test((j.isp || "") + " " + (j.org || "")) ? 1 : 0, proxy: j.proxy ? 1 : 0 };
      }
      geoCache.set(ip, { geo: g, at: Date.now() });
      if (geoCache.size > 5000) geoCache.delete(geoCache.keys().next().value);
      return g;
    } catch { /* try the next provider */ }
  }
  return null;
}

/* ---------------- recording a page view ---------------- */
const VISIT_GAP = 30 * 60e3;
const ID_RE = /^[a-z0-9]{8,64}$/;
const txt = (v, max) => String(v ?? "").trim().slice(0, max);
const sameNet = (a, b) => {
  a = String(a || "").replace(/^::ffff:/, ""); b = String(b || "").replace(/^::ffff:/, "");
  if (!a || !b) return false;
  if (a.includes(":") || b.includes(":")) return a.split(":").slice(0, 3).join(":") === b.split(":").slice(0, 3).join(":");
  return a.split(".").slice(0, 3).join(".") === b.split(".").slice(0, 3).join(".");
};
const cleanPath = p => { try { const u = new URL(String(p || "/"), "https://x"); return (u.pathname + u.search).slice(0, 200); } catch { return "/"; } };
const hits = new Map(), ipSeen = new Map();
function counts(id, ip, now) {
  const list = (hits.get(id) || []).filter(t => now - t < 60e3); hits.set(id, list);
  const m = ipSeen.get(ip) || new Map(); ipSeen.set(ip, m); m.set(id, now);
  for (const [k, t] of m) if (now - t > 3600e3) m.delete(k);
  if (hits.size > 20000) hits.clear();
  if (ipSeen.size > 20000) ipSeen.clear();
  return { perMinute: list.length, visitorsOnIp: m.size };
}
const COLS = ["fingerprint", "browser_ids", "first_seen", "last_seen", "visit_count", "pageviews", "ip", "ips", "ip_checked", "city", "region", "country", "country_code", "isp", "ip_timezone",
  "hosting", "proxy", "device_type", "browser", "os", "bot_name", "user_agent", "screen", "timezone", "language", "referrer", "interacted", "bot_score", "bot_reasons", "signals"];
function save(v) {
  const row = { hosting: 0, proxy: 0, interacted: 0, ...v, hosting: v.hosting ? 1 : 0, proxy: v.proxy ? 1 : 0, interacted: v.interacted ? 1 : 0, browser_ids: JSON.stringify(v.browser_ids), ips: JSON.stringify(v.ips), bot_reasons: JSON.stringify(v.bot_reasons), signals: JSON.stringify(v.signals) };
  db.prepare(`INSERT INTO visitors(id, ${COLS.join(",")}) VALUES(:id, ${COLS.map(c => ":" + c).join(",")})
              ON CONFLICT(id) DO UPDATE SET ${COLS.map(c => `${c} = excluded.${c}`).join(",")}`).run(Object.fromEntries(["id", ...COLS].map(k => [k, row[k] ?? null])));
}
function load(r) {
  return r && { ...r, browser_ids: JSON.parse(r.browser_ids || "[]"), ips: JSON.parse(r.ips || "[]"), bot_reasons: JSON.parse(r.bot_reasons || "[]"), signals: JSON.parse(r.signals || "{}") };
}
function rescore(v, c) { const s = botScore(v, v.signals, c); v.bot_score = s.score; v.bot_reasons = s.reasons; }

/** POST /api/visit — body: { ev: view|interact|cart|checkout, fp, lid, path, title, ref, scr, tz, lang, sig, hints, product } */
function recordVisit(req) {
  const b = req.body || {}, fp = String(b.fp || ""), lid = String(b.lid || "");
  if (!ID_RE.test(fp) || !ID_RE.test(lid) || !["view", "interact", "cart", "checkout"].includes(b.ev)) return null;
  const now = Date.now(), ip = String(req.ip || "").replace(/^::ffff:/, ""), ua = txt(req.headers["user-agent"], 400);

  // who is this? 1) same browser id  2) same device fingerprint on the same network  3) new
  let v = load(db.prepare("SELECT * FROM visitors WHERE browser_ids LIKE ? LIMIT 1").get(`%"${lid}"%`));
  if (!v) v = db.prepare("SELECT * FROM visitors WHERE fingerprint = ? ORDER BY last_seen DESC LIMIT 5").all(fp).map(load).find(x => sameNet(x.ip, ip));
  const isNew = !v;
  if (isNew) {
    const id = db.prepare("SELECT 1 FROM visitors WHERE id = ?").get(fp) ? fp.slice(0, 24) + lid.slice(0, 8) : fp;
    v = { id, fingerprint: fp, browser_ids: [], first_seen: now, last_seen: now, visit_count: 1, pageviews: 0, ip: "", ips: [], interacted: 0, bot_score: 0, bot_reasons: [], signals: {}, referrer: txt(b.ref, 200) };
  }
  if (!v.browser_ids.includes(lid)) v.browser_ids = [...v.browser_ids, lid].slice(-10);
  const sig = b.sig && typeof b.sig === "object" ? b.sig : null;
  const hints = b.hints && typeof b.hints === "object" ? b.hints : {};
  if (b.ev === "view") {
    if (!isNew && now - v.last_seen > VISIT_GAP) v.visit_count += 1;
    v.pageviews += 1;
    (hits.get(v.id) || hits.set(v.id, []).get(v.id)).push(now);
  } else if (b.ev === "interact") v.interacted = 1;
  v.last_seen = now;
  if (sig) v.signals = {
    webdriver: !!sig.webdriver, langs: Number.isInteger(sig.langs) ? sig.langs : null, plugins: Number.isInteger(sig.plugins) ? sig.plugins : null,
    chrome: typeof sig.chrome === "boolean" ? sig.chrome : null, touch: Number.isInteger(sig.touch) ? sig.touch : null, screen0: !!sig.screen0,
    gpu: txt(sig.gpu, 120), cores: Number.isInteger(sig.cores) ? sig.cores : null
  };
  const u = parseUA(ua, { mobile: hints.mobile === true, platform: txt(hints.platform, 30), platformVersion: txt(hints.platformVersion, 20) }, v.signals);
  Object.assign(v, { user_agent: ua, device_type: u.deviceType, browser: u.browser, os: u.os, bot_name: u.botName,
    screen: txt(b.scr, 30) || v.screen, timezone: txt(b.tz, 60) || v.timezone, language: txt(b.lang, 40) || v.language });
  const ipChanged = v.ip !== ip;
  if (ipChanged) { v.ip = ip; v.ips = [ip, ...v.ips.filter(x => x !== ip)].slice(0, 10); }
  const c = counts(v.id, ip, now);
  rescore(v, c);
  save(v);
  if (b.ev === "view") db.prepare("INSERT INTO pageviews(visitor_id, visit_no, path, title, referrer, ts) VALUES(?,?,?,?,?,?)").run(v.id, v.visit_count, cleanPath(b.path), txt(b.title, 120), txt(b.ref, 200), now);
  if (b.ev === "cart" || b.ev === "checkout") db.prepare("INSERT INTO site_events(visitor_id, type, product_id, ts) VALUES(?,?,?,?)").run(v.id, b.ev, Number(b.product) || null, now);

  // city / country in the background so the website never waits
  if ((ipChanged || !v.country) && v.ip_checked !== ip) {
    geoLookup(ip).then(g => {
      const cur = load(db.prepare("SELECT * FROM visitors WHERE id = ?").get(v.id)); if (!cur) return;
      cur.ip_checked = ip;
      if (g) Object.assign(cur, g);
      rescore(cur, c); save(cur);
    }).catch(() => {});
  }
  return v.id;
}

/** Delete visitors not seen for longer than the setting (default 90 days). */
function purgeOld(days) {
  const cutoff = Date.now() - Math.max(7, Number(days) || 90) * 864e5;
  return db.prepare("DELETE FROM visitors WHERE last_seen < ?").run(cutoff).changes;
}

module.exports = { recordVisit, purgeOld, level, load, parseUA, botScore };
