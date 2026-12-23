/* ==========================================================
   TARZ — shared site logic (header, footer, cart, search…)
   Loads products + settings from the server (/api/bootstrap),
   then runs each page's code via TARZ.ready(fn).
   ========================================================== */
(function () {
  const ROOT = document.currentScript.src.replace(/js\/tarz\.js.*$/, "");
  let P = [];   // products, filled from the server
  let S = {};   // store settings, filled from the server
  let PREVIEW = false;   // true on GitHub Pages: no server, products come from tarz-catalog.json
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const url = path => ROOT + path;
  const img = p => ROOT + p.img;
  const tk = n => "৳" + Math.round(n).toLocaleString("en-IN");
  const byId = id => P.find(p => p.id === Number(id));
  // how many can go in the bag: stock, or up to 20 for a pre-order product
  const maxOf = p => (p ? (p.preorder ? Math.max(20, p.stock) : p.stock) : 0);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => localStorage.setItem(k, JSON.stringify(v))
  };
  const params = new URLSearchParams(location.search);

  /* ---------------- Cart ---------------- */
  const cart = {
    items: () => store.get("tarz-cart", []).filter(i => byId(i.id)),
    save(items) { store.set("tarz-cart", items); document.dispatchEvent(new Event("tarz:cart")); },
    add(id, size = "2.6", qty = 1) {
      const items = cart.items();
      const hit = items.find(i => i.id === Number(id) && i.size === size);
      const max = maxOf(byId(id));
      if (hit) hit.qty = Math.min(max, hit.qty + qty);
      else items.push({ id: Number(id), size, qty: Math.min(max, qty) });
      cart.save(items);
      window.TARZ_VISIT && window.TARZ_VISIT("cart", id);
    },
    setQty(idx, qty) {
      const items = cart.items();
      if (!items[idx]) return;
      const max = maxOf(byId(items[idx].id));
      if (qty <= 0) items.splice(idx, 1);
      else {
        if (qty > max) toast(`Only ${max} available in stock`);
        items[idx].qty = Math.min(max, qty);
      }
      cart.save(items);
    },
    setSize(idx, size) {
      const items = cart.items();
      const it = items[idx];
      const dup = items.findIndex((i, j) => j !== idx && i.id === it.id && i.size === size);
      if (dup > -1) { items[dup].qty += it.qty; items.splice(idx, 1); }
      else it.size = size;
      cart.save(items);
    },
    remove(idx) { const items = cart.items(); items.splice(idx, 1); cart.save(items); },
    clear() { store.set("tarz-coupon", null); cart.save([]); },
    count: () => cart.items().reduce((s, i) => s + i.qty, 0),
    subtotal: () => cart.items().reduce((s, i) => s + i.qty * byId(i.id).price, 0),
    coupon: () => store.get("tarz-coupon", null) || null,   // { code, percent }
    async applyCoupon(code) {
      code = (code || "").trim().toUpperCase();
      if (!code) { store.set("tarz-coupon", null); document.dispatchEvent(new Event("tarz:cart")); return { ok: true, msg: "" }; }
      try {
        const c = await api("POST", "api/coupons/check", { code });
        store.set("tarz-coupon", c); document.dispatchEvent(new Event("tarz:cart"));
        return { ok: true, msg: `Code ${c.code} applied — ${c.percent}% off` };
      } catch (e) { return { ok: false, msg: e.message }; }
    },
    totals(zone) {
      const subtotal = cart.subtotal();
      const c = cart.coupon();
      const code = c ? c.code : "";
      const discount = c ? Math.round(subtotal * c.percent / 100) : 0;
      const after = subtotal - discount;
      let shipping = null;
      if (zone) shipping = after >= S.freeShippingOver || subtotal === 0 ? 0 : S.shipping[zone];
      return { subtotal, discount, code, shipping, total: after + (shipping || 0) };
    }
  };

  /* ---------------- Wishlist ---------------- */
  const wish = {
    ids: () => store.get("tarz-wish", []),
    has: id => wish.ids().includes(Number(id)),
    toggle(id) {
      id = Number(id);
      const ids = wish.ids();
      const on = !ids.includes(id);
      store.set("tarz-wish", on ? [...ids, id] : ids.filter(x => x !== id));
      updateBadges();
      return on;
    }
  };

  /* ---------------- Toast ---------------- */
  function toast(msg) {
    let t = $("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2400);
  }

  /* ---------------- WhatsApp ---------------- */
  const waNum = () => String(S.whatsappNumber || "").replace(/\D/g, "");
  const whatsapp = {
    ready: () => waNum().length >= 11,
    link: text => `https://wa.me/${waNum()}?text=${encodeURIComponent(text)}`,
    orderText(o) {
      const pay = { cod: "Cash on Delivery", bkash: "bKash", nagad: "Nagad" }[o.payment];
      return [
        `*New Tarz order — ${o.id}*`,
        ``,
        ...o.items.map(i => `• ${i.name} — size ${i.size} × ${i.qty} = ${tk(i.price * i.qty)}`),
        ``,
        `Subtotal: ${tk(o.subtotal)}`,
        ...(o.discount ? [`Discount (${o.code}): −${tk(o.discount)}`] : []),
        `Delivery (${o.zone === "inside" ? "Inside Dhaka" : "Outside Dhaka"}): ${o.shipping ? tk(o.shipping) : "Free"}`,
        `*Total: ${tk(o.total)}*`,
        `Payment: ${pay}${o.trx ? ` (TrxID ${o.trx})` : ""}`,
        ``,
        `Name: ${o.customer.name}`,
        `Phone: ${o.customer.phone}`,
        ...(o.customer.email ? [`Email: ${o.customer.email}`] : []),
        `Address: ${o.customer.address}, ${o.customer.area}, ${o.customer.district}`,
        ...(o.customer.note ? [`Note: ${o.customer.note}`] : [])
      ].join("\n");
    }
  };
  function renderWhatsAppFab() {
    if (!whatsapp.ready() || document.body.dataset.page === "checkout") return;
    const a = document.createElement("a");
    a.className = "wa-fab"; a.target = "_blank"; a.rel = "noopener";
    a.href = whatsapp.link("Hi Tarz! I have a question about your bangles.");
    a.setAttribute("aria-label", "Chat with us on WhatsApp");
    a.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>`;
    document.body.appendChild(a);
  }

  /* ---------------- Product card ---------------- */
  const heart = `<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`;
  function card(p) {
    return `
    <a class="product" href="${url("tarz-product.html?id=" + p.id)}" data-id="${p.id}">
      <div class="product__img">
        <img src="${img(p)}" alt="${esc(p.name)}">
        ${p.tag ? `<span class="tag ${p.tag === "Sale" ? "sale" : ""}">${p.tag}</span>` : ""}
        <button class="wish ${wish.has(p.id) ? "on" : ""}" data-wish="${p.id}" aria-label="Save to wishlist">${heart}</button>
        <button class="quick-add" data-add="${p.id}">Quick Add · ${tk(p.price)}</button>
      </div>
      <h3>${esc(p.name)}</h3>
      <div class="price">${tk(p.price)}${p.old ? `<s>${tk(p.old)}</s>` : ""}</div>
    </a>`;
  }

  /* ---------------- Header / footer / overlays ---------------- */
  const page = document.body.dataset.page || "";
  const icon = {
    search: `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
    heart: `<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`,
    bag: `<svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 12.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`
  };
  const links = [["Home", "tarz.html", "home"], ["Shop", "tarz-shop.html", "shop"], ["Collections", "tarz.html#collections", "collections"], ["About Us", "tarz.html#story", "about"]];

  function renderChrome() {
    const header = $("#site-header");
    if (header) header.outerHTML = `
      <div class="announce">Free delivery across Bangladesh on orders over ${tk(S.freeShippingOver)} ${PREVIEW ? "" : "· Use code TARZ10 for 10% off"}</div>
      <header class="site-header ${page !== "home" ? "solid" : ""}" id="header">
        <div class="wrap nav">
          <div class="nav__left">
            <nav class="nav__links">${links.map(([t, h, k]) => `<a href="${url(h)}" class="${k === page ? "active" : ""}">${t}</a>`).join("")}</nav>
            <button class="burger" id="burger" aria-label="Open menu"><svg viewBox="0 0 24 24" width="24" height="24" stroke="#2B2A27" fill="none" stroke-width="1.5"><path d="M3 7h18M3 12h18M3 17h18"/></svg></button>
          </div>
          <a href="${url("tarz.html")}" class="logo">TARZ</a>
          <div class="nav__icons">
            <button aria-label="Search" id="searchBtn">${icon.search}</button>
            <a aria-label="Wishlist" class="cart-btn hide-sm" href="${url("tarz-shop.html?wish=1")}">${icon.heart}<span class="cart__count" id="wishCount">0</span></a>
            <button aria-label="Bag" class="cart-btn" id="cartBtn">${icon.bag}<span class="cart__count" id="cartCount">0</span></button>
          </div>
        </div>
      </header>
      <div class="mobile-menu" id="mobileMenu">
        <button class="close" id="menuClose">Close ✕</button>
        ${links.map(([t, h]) => `<a href="${url(h)}">${t}</a>`).join("")}
        <a href="${url("tarz-shop.html?wish=1")}">Wishlist</a>
        <a href="${url("tarz-cart.html")}">Bag</a>
      </div>
      <div class="search-panel" id="searchPanel">
        <div class="wrap">
          <form id="searchForm">${icon.search}<input id="searchInput" placeholder="Search bangles, colours, collections…" autocomplete="off"><button type="button" class="sans" id="searchClose" style="font-size:12px;letter-spacing:.1em">CLOSE ✕</button></form>
          <div class="search-results" id="searchResults"></div>
          <div class="search-hint" id="searchHint">Try “bridal”, “blue” or “kundan”.</div>
        </div>
      </div>
      <div class="overlay" id="overlay"></div>
      <aside class="drawer" aria-label="Shopping bag">
        <div class="drawer__head"><h3>Your Bag</h3><button id="cartClose" class="sans" style="font-size:13px">Close ✕</button></div>
        <div class="drawer__items" id="drawerItems"></div>
        <div class="drawer__foot" id="drawerFoot">
          <div class="total"><span>Subtotal</span><span id="drawerTotal">৳0</span></div>
          <a href="${url("tarz-checkout.html")}" class="btn block">Checkout <span>→</span></a>
          <a href="${url("tarz-cart.html")}" class="btn outline block">View Bag</a>
        </div>
      </aside>`;

    const footer = $("#site-footer");
    if (footer) footer.outerHTML = `
      <footer class="site-footer" id="footer">
        <div class="wrap">
          <div class="foot">
            <div><div class="logo">TARZ</div><p class="foot__copy">Handcrafted silk thread bangles.<br>© ${new Date().getFullYear()} Tarz. All rights reserved.</p></div>
            <div><h5>Shop</h5><ul>
              <li><a href="${url("tarz-shop.html")}">All Bangles</a></li>
              ${window.TARZ_COLLECTIONS.map(c => `<li><a href="${url("tarz-shop.html?c=" + c)}">${c}</a></li>`).join("")}
              <li><a href="${url("tarz-shop.html?sale=1")}">Sale</a></li></ul></div>
            <div><h5>Help</h5><ul>
              <li><a href="${url("tarz-track.html")}">Track Your Order</a></li>
              <li><a href="${url("tarz-cart.html")}">Your Bag</a></li>
              <li><a href="${url("tarz-checkout.html")}">Checkout</a></li>
              <li><a href="${url("tarz-product.html?id=3#size")}">Size Guide</a></li>
              <li><a href="${url("tarz-refund.html")}">Returns &amp; Refunds</a></li></ul></div>
            <div><h5>Company</h5><ul>
              <li><a href="${url("tarz.html#story")}">About Us</a></li>
              <li><a href="${url("tarz.html#collections")}">Collections</a></li>
              ${S.shopEmail ? `<li><a href="mailto:${esc(S.shopEmail)}">${esc(S.shopEmail)}</a></li>` : ""}
              ${S.shopPhone ? `<li><a href="tel:${esc(S.shopPhone)}">${esc(S.shopPhone)}</a></li>` : ""}
              <li><a href="${url("tarz-privacy.html")}">Privacy Policy</a></li>
              <li><a href="${url("tarz-terms.html")}">Terms &amp; Conditions</a></li></ul></div>
            <div class="social">
              ${S.facebookUrl ? `<a href="${esc(S.facebookUrl)}" target="_blank" rel="noopener" aria-label="Facebook"><svg viewBox="0 0 24 24"><path d="M14 8h3V4h-3c-2.8 0-4 1.8-4 4.5V11H7v4h3v9h4v-9h3l1-4h-4V8.6c0-.4.3-.6.6-.6z"/></svg></a>` : ""}
              ${S.instagramUrl ? `<a href="${esc(S.instagramUrl)}" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zM17.3 5.4a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM12 3.8c2.7 0 3 0 4 .1 2.7.1 4 1.4 4.1 4.1.1 1 .1 1.4.1 4s0 3-.1 4c-.1 2.7-1.4 4-4.1 4.1-1 .1-1.4.1-4 .1s-3 0-4-.1c-2.7-.1-4-1.4-4.1-4.1-.1-1-.1-1.4-.1-4s0-3 .1-4C4 5.3 5.3 4 8 3.9c1-.1 1.3-.1 4-.1z"/></svg></a>` : ""}
            </div>
          </div>
          <div class="pay">${[S.bkashNumber && "bKash", S.nagadNumber && "Nagad", "Cash on Delivery"].filter(Boolean).map(x => `<span>${x}</span>`).join("")}</div>
        </div>
      </footer>`;
  }

  function sizeSelect(item, idx) {
    return `<select data-size-idx="${idx}" class="sans" style="font-size:11px;border:1px solid var(--line);background:#fff;padding:3px 4px;margin-left:6px">
      ${window.TARZ_SIZES.map(s => `<option ${s === item.size ? "selected" : ""}>${s}</option>`).join("")}</select>`;
  }

  function renderDrawer() {
    const box = $("#drawerItems");
    if (!box) return;
    const items = cart.items();
    box.innerHTML = items.length ? items.map((it, idx) => {
      const p = byId(it.id);
      return `<div class="line">
        <a href="${url("tarz-product.html?id=" + p.id)}"><img src="${img(p)}" alt=""></a>
        <div><h4>${esc(p.name)}</h4><small>Size ${sizeSelect(it, idx)}</small>
          <div class="qty"><button data-q="-1" data-idx="${idx}" aria-label="Decrease">−</button>${it.qty}<button data-q="1" data-idx="${idx}" aria-label="Increase">+</button></div></div>
        <div style="text-align:right"><div>${tk(p.price * it.qty)}</div><button class="rm" data-rm="${idx}">Remove</button></div></div>`;
    }).join("") : `<div class="empty">Your bag is empty.<br><em>Find something you love.</em><br><br><a href="${url("tarz-shop.html")}" class="btn">Shop Now</a></div>`;
    $("#drawerTotal").textContent = tk(cart.subtotal());
    $("#drawerFoot").style.display = items.length ? "" : "none";
  }

  function updateBadges() {
    const c = $("#cartCount"), w = $("#wishCount");
    if (c) c.textContent = cart.count();
    if (w) w.textContent = wish.ids().length;
  }

  function bump() { const c = $("#cartCount"); if (!c) return; c.classList.add("bump"); setTimeout(() => c.classList.remove("bump"), 300); }

  const openCart = v => document.body.classList.toggle("cart-open", v);
  const openSearch = v => { document.body.classList.toggle("search-open", v); if (v) setTimeout(() => $("#searchInput").focus(), 300); };

  function searchProducts(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    return P.filter(p => [p.name, p.collection, p.color, p.desc, p.tag || ""].join(" ").toLowerCase().includes(q));
  }

  function bindChrome() {
    const header = $("#header");
    if (header) window.addEventListener("scroll", () => header.classList.toggle("scrolled", scrollY > 10), { passive: true });
    $("#cartBtn") && ($("#cartBtn").onclick = () => openCart(true));
    $("#cartClose") && ($("#cartClose").onclick = () => openCart(false));
    $("#overlay") && ($("#overlay").onclick = () => { openCart(false); openSearch(false); document.body.classList.remove("filters-open"); });
    $("#burger") && ($("#burger").onclick = () => document.body.classList.add("menu-open"));
    $("#menuClose") && ($("#menuClose").onclick = () => document.body.classList.remove("menu-open"));
    $$(".mobile-menu a").forEach(a => a.addEventListener("click", () => document.body.classList.remove("menu-open")));
    $("#searchBtn") && ($("#searchBtn").onclick = () => openSearch(true));
    $("#searchClose") && ($("#searchClose").onclick = () => openSearch(false));
    const si = $("#searchInput");
    if (si) {
      si.addEventListener("input", () => {
        const res = searchProducts(si.value);
        $("#searchResults").innerHTML = res.slice(0, 8).map(p => `<a href="${url("tarz-product.html?id=" + p.id)}"><img src="${img(p)}" alt=""><div><h4>${esc(p.name)}</h4><small>${tk(p.price)}</small></div></a>`).join("");
        $("#searchHint").textContent = si.value.trim() ? (res.length ? `${res.length} result${res.length > 1 ? "s" : ""} — press Enter to see all` : "No matches. Try another word.") : "Try “bridal”, “blue” or “kundan”.";
      });
      $("#searchForm").addEventListener("submit", e => { e.preventDefault(); location.href = url("tarz-shop.html?q=" + encodeURIComponent(si.value.trim())); });
    }
    document.addEventListener("keydown", e => { if (e.key === "Escape") { openCart(false); openSearch(false); document.body.classList.remove("menu-open", "filters-open"); } });

    // Global clicks: quick add, wishlist, drawer qty
    document.addEventListener("click", e => {
      const add = e.target.closest("[data-add]");
      if (add) {
        e.preventDefault(); e.stopPropagation();
        const p = byId(add.dataset.add);
        cart.add(p.id, "2.6", 1); bump();
        toast(`Added “${p.name}” (size 2.6) — change size in your bag`);
        return;
      }
      const w = e.target.closest("[data-wish]");
      if (w) {
        e.preventDefault(); e.stopPropagation();
        const on = wish.toggle(w.dataset.wish);
        $$(`[data-wish="${w.dataset.wish}"]`).forEach(b => b.classList.toggle("on", on));
        toast(on ? "Saved to your wishlist ♥" : "Removed from wishlist");
        return;
      }
      const q = e.target.closest("[data-q]");
      if (q) { const idx = Number(q.dataset.idx); cart.setQty(idx, cart.items()[idx].qty + Number(q.dataset.q)); return; }
      const rm = e.target.closest("[data-rm]");
      if (rm) { cart.remove(Number(rm.dataset.rm)); toast("Removed from your bag"); }
    });
    document.addEventListener("change", e => {
      const s = e.target.closest("[data-size-idx]");
      if (s) { cart.setSize(Number(s.dataset.sizeIdx), s.value); toast(`Size changed to ${s.value}`); }
    });
    document.addEventListener("tarz:cart", () => { updateBadges(); renderDrawer(); });
  }

  /* ---------------- Carousels & reveal ---------------- */
  function initCarousels() {
    $$(".arrows button").forEach(btn => {
      const track = document.getElementById(btn.dataset.track);
      btn.onclick = () => track.scrollBy({ left: (track.querySelector(".product").offsetWidth + 18) * Number(btn.dataset.dir) });
    });
    const update = () => $$(".track").forEach(track => {
      const b = $$(`.arrows button[data-track="${track.id}"]`);
      if (b.length < 2) return;
      b[0].disabled = track.scrollLeft <= 4;
      b[1].disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
    });
    $$(".track").forEach(t => t.addEventListener("scroll", update, { passive: true }));
    window.addEventListener("resize", update);
    update();
  }
  function initReveal() {
    const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { threshold: .12 });
    $$(".reveal:not(.in)").forEach(el => io.observe(el));
  }
  function initNewsletter() {
    const f = $("#newsForm");
    if (f) f.addEventListener("submit", e => { e.preventDefault(); f.reset(); toast(PREVIEW ? "Welcome to the Tarz Circle ✦" : "Welcome to the Tarz Circle ✦ Use code TARZ10 for 10% off"); });
  }

  /* ---------------- Public API ---------------- */
  /* ---------------- Server API ---------------- */
  async function api(method, path, body) {
    if (PREVIEW) return previewApi(method, path, body);
    const r = await fetch(url(path), { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  }

  /* Visitor statistics for the shop owner (Admin -> Visitors). Loaded separately so it can never break the shop. */
  function loadVisitStats() {
    try { const v = document.createElement("script"); v.src = ROOT + "js/tarz-visit.js"; v.defer = true; document.head.appendChild(v); } catch (e) { /* ignore */ }
  }

  /* ---------------- Preview (no server) ---------------- */
  // The GitHub Pages copy has no server: the bag works, orders go only by WhatsApp, nothing is saved.
  function previewApi(method, path, body) {
    if (path.startsWith("api/coupons")) throw new Error("Discount codes work only on the main Tarz store, not in this preview.");
    if (path.startsWith("api/orders/track")) throw new Error("Order tracking works only on the main Tarz store, not in this preview.");
    if (path === "api/orders" && method === "POST") {
      if (!whatsapp.ready()) throw new Error("This is a preview of the Tarz website, so orders can't be placed here yet.");
      const items = body.items.map(l => { const p = byId(l.id); if (!p) throw new Error("One of the products is no longer available."); return { id: p.id, name: p.name, img: p.img, price: p.price, size: l.size, qty: l.qty }; });
      for (const it of items) { const p = byId(it.id); const want = items.filter(x => x.id === it.id).reduce((n, x) => n + x.qty, 0); if (!p.preorder && want > p.stock) throw new Error(`Only ${p.stock} of “${p.name}” left in stock.`); }
      const subtotal = items.reduce((n, i) => n + i.price * i.qty, 0);
      const shipping = subtotal >= S.freeShippingOver ? 0 : S.shipping[body.zone];
      const d = new Date(Date.now() + 6 * 36e5);
      const id = "TZ" + d.toISOString().slice(2, 10).replace(/-/g, "") + "-" + String(Math.floor(1000 + Math.random() * 9000));
      return { id, date: new Date().toISOString(), status: "pending", customer: body.customer, zone: body.zone, payment: body.payment, trx: body.trx || "",
        code: "", subtotal, discount: 0, shipping, total: subtotal + shipping, items, events: [] };
    }
    throw new Error("This isn't available in the preview.");
  }
  async function bootData() {
    try { return await api("GET", "api/bootstrap"); }
    catch (e) {
      const r = await fetch(url("tarz-catalog.json")).catch(() => null);
      if (!r || !r.ok) throw e;
      PREVIEW = true;
      return r.json();
    }
  }
  function previewBar() {
    const b = document.createElement("div");
    b.className = "preview-bar";
    b.textContent = whatsapp.ready() ? "Preview website · orders are sent to us on WhatsApp" : "Preview website · ordering opens soon";
    document.body.prepend(b);
  }

  /* ---------------- Boot ---------------- */
  const queue = [];
  let booted = false;
  function ready(fn) { booted ? fn() : queue.push(fn); }

  window.TARZ = { ROOT, get PREVIEW() { return PREVIEW; }, url, img, tk, byId, maxOf, esc, $, $$, params, store, cart, wish, whatsapp, toast, card, bump, initCarousels, initReveal, openCart, searchProducts, api, ready };

  const domReady = new Promise(r => document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", r) : r());
  Promise.all([bootData(), domReady]).then(([data]) => {
    P = data.products;
    S = data.settings;
    // Globals kept for page scripts
    window.TARZ_PRODUCTS = P;
    window.TARZ_SETTINGS = S;
    window.TARZ_SIZES = S.sizes;
    window.TARZ_COLLECTIONS = S.collections;
    window.TARZ_COLORS = S.colors;
    // Drop bag items whose product no longer exists
    const raw = store.get("tarz-cart", []);
    if (raw.some(i => !byId(i.id))) store.set("tarz-cart", raw.filter(i => byId(i.id)));

    renderChrome();
    bindChrome();
    updateBadges();
    renderDrawer();
    initNewsletter();
    renderWhatsAppFab();
    if (PREVIEW) previewBar();
    else loadVisitStats();
    booted = true;
    queue.splice(0).forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
    initCarousels();
    initReveal();
  }).catch(err => {
    console.error(err);
    domReady.then(() => {
      document.body.classList.remove("locked");
      const b = document.createElement("div");
      b.style.cssText = "position:fixed;inset:auto 0 0 0;background:#B3261E;color:#fff;font:14px Inter,sans-serif;padding:14px;text-align:center;z-index:200";
      b.innerHTML = "We couldn't connect to the Tarz store. Please check your internet and <a href='' style='color:#fff;text-decoration:underline'>refresh the page</a>.";
      document.body.appendChild(b);
    });
  });
})();
