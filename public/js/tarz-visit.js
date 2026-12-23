/* =========================================================
   TARZ — visitor statistics (shown in Admin → Visitors and Analytics)
   Sends one small message per page view: a random browser id, a simple device id
   (made from screen, language, time zone and similar — no canvas or font fingerprinting),
   the page, where the visitor came from, and a few signs that help spot bots.
   The server adds IP, approximate place and device/browser/OS.
   Tracking must never break the shop, so every step is wrapped in try/catch.
   ========================================================= */
(function () {
  "use strict";
  var URL_ = (window.TARZ && TARZ.ROOT ? TARZ.ROOT : "/") + "api/visit";
  var n = navigator, s = window.screen || {};

  function hash(str) {                                  // cyrb53, twice → 28 hex characters
    function h(seed) {
      var h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
      for (var i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
    }
    return h(1) + h(7);
  }
  var tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* old browser */ }
  var big = Math.max(s.width || 0, s.height || 0), small = Math.min(s.width || 0, s.height || 0);
  var fp = hash([String(n.userAgent || "").replace(/\d+(\.\d+)+/g, ""), n.language, (n.languages || []).join(","), n.platform,
    n.hardwareConcurrency, n.deviceMemory, n.maxTouchPoints, big + "x" + small + "x" + s.colorDepth, window.devicePixelRatio, tz].join("|"));

  function browserId() {
    try {
      var v = localStorage.getItem("tarz-lid");
      if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(12)), function (b) { return (b % 36).toString(36); }).join(""); localStorage.setItem("tarz-lid", v); }
      return v;
    } catch (e) { return fp.slice(0, 16); }
  }
  var lid = browserId();
  var ref = "";
  try { if (document.referrer) { var r = new URL(document.referrer); ref = r.hostname === location.hostname ? r.pathname : r.hostname + r.pathname; } } catch (e) { /* ignore */ }
  var gpu = "";
  try { var g = document.createElement("canvas").getContext("webgl"); if (g) gpu = String(g.getParameter(g.RENDERER) || ""); } catch (e) { /* ignore */ }
  var signals = { webdriver: !!n.webdriver, langs: (n.languages || []).length, plugins: n.plugins ? n.plugins.length : null,
    chrome: typeof window.chrome === "object" && !!window.chrome, touch: n.maxTouchPoints || 0, screen0: !s.width || !s.height || window.outerWidth === 0,
    gpu: gpu, cores: n.hardwareConcurrency || null };

  function send(ev, extra) {
    try {
      var body = { ev: ev, fp: fp, lid: lid, path: location.pathname + location.search, title: document.title.slice(0, 120), ref: ref,
        scr: (s.width || 0) + "x" + (s.height || 0) + "@" + (Math.round((window.devicePixelRatio || 1) * 10) / 10), tz: tz, lang: n.language || "" };
      for (var k in extra || {}) body[k] = extra[k];
      fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.vid) localStorage.setItem("tarz-vid", JSON.stringify(j.vid)); })
        .catch(function () { /* ignore */ });
    } catch (e) { /* ignore */ }
  }

  var uad = n.userAgentData;
  (uad && uad.getHighEntropyValues
    ? Promise.race([uad.getHighEntropyValues(["platformVersion"]).then(function (h) { return { mobile: !!uad.mobile, platform: uad.platform || "", platformVersion: h.platformVersion || "" }; }),
        new Promise(function (ok) { setTimeout(function () { ok({ mobile: !!uad.mobile, platform: uad.platform || "" }); }, 400); })]).catch(function () { return {}; })
    : Promise.resolve({})
  ).then(function (h) { send("view", { sig: signals, hints: h }); if (/tarz-checkout/.test(location.pathname)) send("checkout"); });

  // the first mouse move / scroll / tap / key tells the admin a real person is here
  var told = false, evs = ["mousemove", "scroll", "touchstart", "keydown", "click"];
  function human() { if (told) return; told = true; evs.forEach(function (t) { window.removeEventListener(t, human, true); }); send("interact"); }
  evs.forEach(function (t) { window.addEventListener(t, human, { capture: true, passive: true }); });

  // called by the bag when something is added
  window.TARZ_VISIT = function (ev, productId) { send(ev, { product: Number(productId) || undefined }); };
})();
