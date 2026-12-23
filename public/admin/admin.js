/* ==========================================================
   TARZ ADMIN — screens: Dashboard, Orders, Products, Finance,
   Customers, Coupons, Settings. Plain JS, no build step.
   ========================================================== */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tk = n => "৳ " + Math.round(Number(n) || 0).toLocaleString("en-IN");
  const pct = n => (Math.round((Number(n) || 0) * 10) / 10) + "%";
  const img = p => "/" + String(p || "").replace(/^\/+/, "");
  const toDate = s => new Date(String(s).replace(" ", "T") + (String(s).endsWith("Z") ? "" : "Z"));
  const fmtDate = s => toDate(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
  const fmtDT = s => toDate(s).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const ago = s => { const m = Math.round((Date.now() - toDate(s)) / 60000); return m < 1 ? "now" : m < 60 ? m + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago"; };
  const waLink = (phone, text) => "https://wa.me/88" + String(phone).replace(/^\+?88/, "") + (text ? "?text=" + encodeURIComponent(text) : "");

  const STATUS = {
    pending:    { label: "New · verify", bn: "যাচাই" },
    confirmed:  { label: "Confirmed",    bn: "কনফার্ম" },
    processing: { label: "Packing",      bn: "প্যাকিং" },
    shipped:    { label: "Shipped",      bn: "পাঠানো" },
    delivered:  { label: "Delivered",    bn: "ডেলিভারি" },
    returned:   { label: "Returned",     bn: "ফেরত" },
    cancelled:  { label: "Cancelled",    bn: "বাতিল" }
  };
  const FLOW = ["pending", "confirmed", "processing", "shipped", "delivered"];
  const PAY = { cod: "Cash on delivery", bkash: "bKash", nagad: "Nagad" };
  const SOURCES = ["website", "phone", "whatsapp", "facebook", "instagram", "shop"];
  const DISTRICTS = ["Bagerhat","Bandarban","Barguna","Barishal","Bhola","Bogura","Brahmanbaria","Chandpur","Chapainawabganj","Chattogram","Chuadanga","Cox's Bazar","Cumilla","Dhaka","Dinajpur","Faridpur","Feni","Gaibandha","Gazipur","Gopalganj","Habiganj","Jamalpur","Jashore","Jhalokati","Jhenaidah","Joypurhat","Khagrachhari","Khulna","Kishoreganj","Kurigram","Kushtia","Lakshmipur","Lalmonirhat","Madaripur","Magura","Manikganj","Meherpur","Moulvibazar","Munshiganj","Mymensingh","Naogaon","Narail","Narayanganj","Narsingdi","Natore","Netrokona","Nilphamari","Noakhali","Pabna","Panchagarh","Patuakhali","Pirojpur","Rajbari","Rajshahi","Rangamati","Rangpur","Satkhira","Shariatpur","Sherpur","Sirajganj","Sunamganj","Sylhet","Tangail","Thakurgaon"];
  const CHART = ["#00b3b3", "#4f8fe8", "#ffbf00", "#a78bfa", "#98ff98", "#e8735a", "#6b7594"];
  const badge = s => `<span class="badge b-${esc(s)}">${esc(STATUS[s]?.label || s)}</span>`;

  /* ---------------- api ---------------- */
  async function api(method, path, body) {
    const r = await fetch("/api/admin/" + path, {
      method, credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    if (r.status === 401 && path !== "login") { showLogin(); throw new Error("Please log in again."); }
    const data = r.headers.get("content-type")?.includes("json") ? await r.json() : null;
    if (!r.ok) throw new Error(data?.error || "Something went wrong (" + r.status + ")");
    return data;
  }
  let toastTimer;
  function toast(msg, bad) {
    const t = $("toast"); t.textContent = msg; t.className = "toast on" + (bad ? " bad" : "");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = "toast"), 3200);
  }
  const fail = e => toast(e.message, true);

  /* ---------------- dialog ---------------- */
  const dlg = $("dlg");
  function openDialog(title, body, foot = "", wide = false) {
    dlg.className = "dlg" + (wide ? " dlg--wide" : "");
    dlg.innerHTML = `<div class="dlg__head"><h2>${title}</h2><button class="btn btn--ghost btn--sm" data-close aria-label="Close">✕</button></div>
      <div class="dlg__body">${body}</div>${foot ? `<div class="dlg__foot">${foot}</div>` : ""}`;
    qsa("[data-close]", dlg).forEach(b => (b.onclick = () => dlg.close()));
    if (!dlg.open) dlg.showModal();
    return dlg;
  }
  function confirmBox(msg, okText = "Yes", danger = true) {
    return new Promise(res => {
      const d = document.createElement("dialog"); d.className = "dlg";
      d.innerHTML = `<div class="dlg__body"><p style="margin:0">${msg}</p></div><div class="dlg__foot">
        <button class="btn btn--ghost" value="no">Cancel</button><button class="btn ${danger ? "btn--danger" : "btn--primary"}" value="yes">${okText}</button></div>`;
      document.body.appendChild(d);
      qsa("button", d).forEach(b => (b.onclick = () => { d.close(); d.remove(); res(b.value === "yes"); }));
      d.addEventListener("cancel", () => { d.remove(); res(false); });
      d.showModal();
    });
  }

  /* ---------------- theme ---------------- */
  function paintTheme() { $("themeBtn").textContent = document.documentElement.dataset.theme === "light" ? "☾ Dark" : "☀ Light"; }
  $("themeBtn").onclick = () => {
    const t = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = t; localStorage.setItem("tarz-admin-theme", t); paintTheme();
  };
  paintTheme();

  /* ---------------- routing ---------------- */
  const more = id => v => { const f = (window.TZA_SCREENS || {})[id]; if (!f) throw new Error("This screen didn't load. Refresh the page."); return f(v); };
  const ROUTES = [
    { id: "dashboard", label: "Dashboard", bn: "ড্যাশবোর্ড", render: dashboard },
    { id: "orders", label: "Orders", bn: "অর্ডার", render: orders },
    { id: "products", label: "Products", bn: "পণ্য", render: products },
    { id: "finance", label: "Finance", bn: "হিসাব", render: finance },
    { id: "customers", label: "Customers", bn: "কাস্টমার", render: customers },
    { id: "inbox", label: "Inbox", bn: "ইনবক্স", render: more("inbox") },
    { id: "canvas", label: "Canvas", bn: "ক্যাম্পেইন", render: more("canvas") },
    { id: "documents", label: "Documents", bn: "ডকুমেন্ট", render: more("documents") },
    { id: "visitors", label: "Visitors", bn: "ভিজিটর", render: more("visitors") },
    { id: "analytics", label: "Analytics", bn: "অ্যানালিটিক্স", render: more("analytics") },
    { id: "coupons", label: "Coupons", bn: "কুপন", render: coupons },
    { id: "settings", label: "Settings", bn: "সেটিংস", render: settings }
  ];
  const TITLES = { customers: "Customer 360 Hub", products: "Product Manager", inbox: "The Inbox", canvas: "The Canvas", documents: "Documents & Operational Vault", analytics: "Analytics & Executive Intelligence" };
  let settingsCache = null, pendingCount = 0;
  async function getSettings(force) { if (!settingsCache || force) settingsCache = await api("GET", "settings"); return settingsCache; }

  function drawNav() {
    $("nav").innerHTML = ROUTES.map(r => `<a href="#/${r.id}">${esc(r.label)}${r.id === "orders" && pendingCount ? `<span class="count">${pendingCount}</span>` : ""}<small lang="bn">${r.bn}</small></a>`).join("");
    markNav();
  }
  function markNav() {
    const id = (location.hash.match(/^#\/([\w-]+)/) || [])[1] || "dashboard";
    qsa("#nav a").forEach(a => (a.getAttribute("href") === "#/" + id ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  }
  async function refreshCount() {
    try { const s = await api("GET", "orders?status=pending&per=1"); pendingCount = s.total; drawNav(); } catch {}
  }
  async function route() {
    const id = (location.hash.match(/^#\/([\w-]+)/) || [])[1] || "dashboard";
    const r = ROUTES.find(x => x.id === id) || ROUTES[0];
    $("pageTitle").textContent = TITLES[r.id] || r.label;
    document.title = (TITLES[r.id] || r.label) + " · Tarz Admin";
    markNav();
    if (window.TZA_LEAVE) { try { window.TZA_LEAVE(); } catch {} window.TZA_LEAVE = null; }
    $("side").classList.remove("open"); $("menuBtn").setAttribute("aria-expanded", "false");
    const v = $("view");
    v.innerHTML = '<div class="skel"></div><div class="skel" style="width:70%"></div><div class="skel" style="width:85%"></div>';
    try { await r.render(v); } catch (e) { v.innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
  }
  window.addEventListener("hashchange", route);
  $("menuBtn").onclick = () => { const o = $("side").classList.toggle("open"); $("menuBtn").setAttribute("aria-expanded", String(o)); };
  $("newOrderTop").onclick = () => newOrderDialog();

  /* ---------------- login ---------------- */
  function showLogin() { $("shell").hidden = true; $("login").hidden = false; $("pw").focus(); }
  function showApp() { $("login").hidden = true; $("shell").hidden = false; drawNav(); refreshCount(); route(); }
  $("loginForm").onsubmit = async e => {
    e.preventDefault(); $("loginErr").textContent = "";
    try { await api("POST", "login", { password: $("pw").value }); $("pw").value = ""; showApp(); }
    catch (err) { $("loginErr").textContent = err.message; }
  };
  $("logoutBtn").onclick = async () => { await api("POST", "logout").catch(() => {}); showLogin(); };

  /* ==========================================================
     DASHBOARD
     ========================================================== */
  async function dashboard(v) {
    const s = await api("GET", "stats");
    const monthName = new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Asia/Dhaka" });
    const max = Math.max(1, ...s.series.map(d => d.revenue));
    const meterList = (rows, fmt) => rows.length ? `<ul class="plain hbar">${rows.map(r => `<li><div class="l"><span>${esc(r.k)}</span><b class="num">${fmt(r)}</b></div><div class="meter"><i style="width:${r.pct}%"></i></div></li>`).join("")}</ul>` : '<p class="empty">No sales yet</p>';
    let acc = 0;
    const ring = s.bySource.map((r, i) => { const a = acc; acc += r.pct; return `${CHART[i % CHART.length]} ${a}% ${acc}%`; }).join(",");
    v.innerHTML = `
      <p class="sub">Live numbers from your orders · ${esc(monthName)}</p>
      <div class="kpis">
        <div class="kpi"><span class="cap">Net revenue (MTD)</span><b>${tk(s.mtd.revenue)}</b><small>${s.mtd.orders} orders this month</small></div>
        <div class="kpi"><span class="cap">Net profit (MTD)</span><b class="c-mint">${tk(s.mtd.profit)}</b><small>${pct(s.mtd.margin)} margin</small></div>
        <div class="kpi"><span class="cap">Cost of goods</span><b class="c-mut">${tk(s.mtd.cogs)}</b><small>courier ${tk(s.mtd.courier)} · ads ${tk(s.mtd.ad)}</small></div>
        <div class="kpi"><span class="cap">Customers</span><b>${s.customers.total}</b><small>${s.customers.active90} active (90 days)</small></div>
        <div class="kpi"><span class="cap">Repeat purchase rate</span><b class="c-teal">${s.customers.repeatRate}%</b><small>ordered 2+ times</small></div>
        <div class="kpi"><span class="cap">Shipped within 48h</span><b class="c-amber">${s.shipped48 == null ? "—" : s.shipped48 + "%"}</b><small>last 30 days</small></div>
      </div>
      <div class="kpis">
        <div class="kpi"><span class="cap">Today's sales</span><b>${tk(s.today.revenue)}</b><small>${s.today.orders} orders</small></div>
        <div class="kpi"><a href="#/orders?status=pending" style="text-decoration:none;color:inherit"><span class="cap">Orders to verify</span><b class="c-amber">${s.toVerify}</b><small>new, not yet confirmed</small></a></div>
        <div class="kpi"><span class="cap">On hold</span><b class="${s.onHold ? "c-danger" : ""}">${s.onHold}</b><small>waiting on something</small></div>
        <div class="kpi"><a href="#/products" style="text-decoration:none;color:inherit"><span class="cap">Low / out of stock</span><b class="${s.lowStock.length ? "c-danger" : ""}">${s.lowStock.length}</b><small>under 5 pieces</small></a></div>
      </div>
      <div class="pipeline">${Object.keys(STATUS).map(k => `<a href="#/orders?status=${k}"><div class="card"><span class="cap">${STATUS[k].label}</span><b>${s.byStatus[k] || 0}</b></div></a>`).join("")}</div>
      <div class="cols">
        <div class="card"><h3>Sales – last 7 days</h3><span class="cap">৳ per day</span>
          <div class="bars">${s.series.map(d => `<div title="${tk(d.revenue)} · ${d.orders} orders"><i style="height:${Math.round(d.revenue / max * 120)}px"></i>${d.d.slice(5)}</div>`).join("")}</div></div>
        <div class="card"><h3>Revenue by collection</h3><span class="cap">Last 30 days</span>${meterList(s.byCollection, r => r.pct + "%")}</div>
      </div>
      <div class="cols">
        <div class="card"><h3>Sales by channel</h3><span class="cap">Last 30 days · orders</span>
          ${s.bySource.length ? `<div class="donut"><div class="donut__ring" data-label="${s.bySource.reduce((a, r) => a + r.v, 0)}" style="background:conic-gradient(${ring})"></div>
          <ul class="plain legend">${s.bySource.map((r, i) => `<li><i style="background:${CHART[i % CHART.length]}"></i><span>${esc(r.k)}</span><b class="num">${r.v}</b></li>`).join("")}</ul></div>` : '<p class="empty">No sales yet</p>'}</div>
        <div class="card"><h3>District coverage</h3><span class="cap">Share of revenue</span>${meterList(s.byDistrict, r => r.pct + "%")}</div>
      </div>
      <div class="cols">
        <div class="card"><h3>Recent orders</h3><span class="cap">Newest first</span>
          ${s.recent.length ? `<ul class="plain">${s.recent.map(o => `<li><button class="oid" data-order="${esc(o.id)}">${esc(o.id)}</button><span style="flex:1">${esc(o.name)}</span><b class="num">${tk(o.total)}</b>${badge(o.status)}</li>`).join("")}</ul>` : '<p class="empty">No orders yet</p>'}</div>
        <div class="card"><h3>Best sellers</h3><span class="cap">All time · pieces sold</span>
          ${s.topProducts.length ? `<ul class="plain">${s.topProducts.map(p => `<li><span>${esc(p.name)}</span><span class="num">${p.qty} · ${tk(p.revenue)}</span></li>`).join("")}</ul>` : '<p class="empty">No sales yet</p>'}
          ${s.lowStock.length ? `<h3 style="margin-top:1rem">Low stock</h3><ul class="plain">${s.lowStock.map(p => `<li><span>${esc(p.name)} <small class="mono">${esc(p.sku || "")}</small></span><span class="badge b-low">${p.stock} left</span></li>`).join("")}</ul>` : ""}</div>
      </div>`;
    qsa("[data-order]", v).forEach(b => (b.onclick = () => openOrder(b.dataset.order)));
  }

  /* ==========================================================
     ORDERS — grid + kanban
     ========================================================== */
  const ost = { view: localStorage.getItem("tarz-admin-oview") || "grid", status: "", q: "", page: 1, hold: false, review: false };
  async function orders(v) {
    const qsP = new URLSearchParams((location.hash.split("?")[1]) || "");
    if (qsP.has("status")) { ost.status = qsP.get("status"); history.replaceState(null, "", "#/orders"); }
    const counts = await api("GET", "stats");
    const total = Object.values(counts.byStatus).reduce((a, b) => a + b, 0);
    v.innerHTML = `
      <p class="sub">${total} orders · ${counts.byStatus.pending} to verify · ${counts.byStatus.processing} packing · ${counts.byStatus.shipped} on the way</p>
      <div class="row">
        <div class="seg"><button data-view="grid">Grid</button><button data-view="kanban">Kanban</button></div>
        <input type="search" id="oq" placeholder="Search order, customer, phone, TrxID…" value="${esc(ost.q)}" />
        <label class="check"><input type="checkbox" id="oreview" ${ost.review ? "checked" : ""}/> NEEDS REVIEW</label>
        <label class="check"><input type="checkbox" id="ohold" ${ost.hold ? "checked" : ""}/> ON HOLD</label>
        <span class="spacer"></span>
        <button class="btn btn--ghost" id="ocsv">Export CSV</button>
      </div>
      <div class="pills" id="opills">
        <button class="pill" data-st="">All (${total})</button>
        ${Object.keys(STATUS).map(k => `<button class="pill" data-st="${k}">${STATUS[k].label} (${counts.byStatus[k] || 0})</button>`).join("")}
      </div>
      <div id="opre"></div>
      <div id="olist"></div>`;
    qsa("[data-view]", v).forEach(b => {
      b.setAttribute("aria-pressed", String(b.dataset.view === ost.view));
      b.onclick = () => { ost.view = b.dataset.view; localStorage.setItem("tarz-admin-oview", ost.view); orders(v); };
    });
    $("opills").hidden = ost.view === "kanban";
    qsa("[data-st]", v).forEach(b => {
      b.setAttribute("aria-pressed", String(b.dataset.st === ost.status));
      b.onclick = () => { ost.status = b.dataset.st; ost.page = 1; qsa("[data-st]", v).forEach(x => x.setAttribute("aria-pressed", String(x === b))); loadOrders(); };
    });
    let t; $("oq").oninput = e => { clearTimeout(t); t = setTimeout(() => { ost.q = e.target.value.trim(); ost.page = 1; loadOrders(); }, 250); };
    $("oreview").onchange = e => { ost.review = e.target.checked; ost.page = 1; loadOrders(); };
    $("ohold").onchange = e => { ost.hold = e.target.checked; ost.page = 1; loadOrders(); };
    $("ocsv").onclick = () => { location.href = "/api/admin/orders.csv?" + orderQuery(false); };
    api("GET", "preorders").then(list => {
      const open = list.filter(p => p.open > 0 || p.owed > 0);
      if (open.length && $("opre")) $("opre").innerHTML = `<div class="banner"><b>Pre-orders</b>${open.map(p => `<span>${esc(p.name)} <small class="mono">${esc(p.sku || "")}</small>
        <span class="badge b-confirmed">${p.open} units open${p.owed ? " · " + p.owed + " to make" : ""} · ETA ${esc(p.eta || "?")}</span></span>`).join("")}</div>`;
    }).catch(() => {});
    await loadOrders();
  }
  function orderQuery(withPage = true) {
    const p = new URLSearchParams();
    if (ost.status && ost.view === "grid") p.set("status", ost.status);
    if (ost.q) p.set("q", ost.q);
    if (ost.hold) p.set("hold", "1");
    if (ost.review) p.set("review", "1");
    if (withPage) { if (ost.view === "kanban") p.set("per", "500"); else p.set("page", ost.page); }
    return p.toString();
  }
  async function loadOrders() {
    const box = $("olist"); if (!box) return;
    const d = await api("GET", "orders?" + orderQuery()).catch(e => { box.innerHTML = `<div class="errbox">${esc(e.message)}</div>`; });
    if (!d) return;
    if (ost.view === "kanban") return drawKanban(box, d.orders);
    if (!d.orders.length) { box.innerHTML = '<div class="tablewrap"><p class="empty">No orders found.</p></div>'; return; }
    box.innerHTML = `<div class="tablewrap"><table><thead><tr><th>Order</th><th>Product</th><th>Customer</th><th class="r">Amount</th><th>Payment</th><th>District</th><th>Date</th><th>Status</th><th>Last activity</th></tr></thead><tbody>
      ${d.orders.map(o => `<tr class="click" data-id="${esc(o.id)}">
        <td><button class="oid">${esc(o.id)}</button>${o.on_hold ? ' <span class="badge b-hold">Hold</span>' : ""}</td>
        <td class="pcell"><div style="display:flex;gap:.5rem;align-items:center">${o.first_img ? `<img class="thumb thumb--sm" src="${esc(img(o.first_img))}" alt="">` : ""}<span>${esc(o.first_item || "")}${o.lines > 1 ? ` <small>+${o.lines - 1} more</small>` : ""}</span></div></td>
        <td>${esc(o.name)}<br><small class="mono">${esc(o.phone)}</small></td>
        <td class="r num"><b>${tk(o.total)}</b>${o.discount ? `<br><small>−${tk(o.discount)}</small>` : ""}</td>
        <td>${esc(PAY[o.payment] || o.payment)}<br><span class="badge b-src">${esc(o.source)}</span></td>
        <td>${esc(o.district)}</td>
        <td class="num">${fmtDate(o.date)}</td>
        <td>${badge(o.status)}</td>
        <td><small>${o.last_event ? ago(o.last_event) : ""}</small></td></tr>`).join("")}
      </tbody></table></div>
      <div class="pager"><button class="btn btn--ghost btn--sm" id="oprev" ${d.page <= 1 ? "disabled" : ""}>← Prev</button>Page ${d.page} of ${d.pages} · ${d.total} orders<button class="btn btn--ghost btn--sm" id="onext" ${d.page >= d.pages ? "disabled" : ""}>Next →</button></div>`;
    qsa("tr[data-id]", box).forEach(tr => (tr.onclick = () => openOrder(tr.dataset.id)));
    $("oprev").onclick = () => { ost.page--; loadOrders(); };
    $("onext").onclick = () => { ost.page++; loadOrders(); };
  }
  function drawKanban(box, list) {
    const cols = [...FLOW, "returned", "cancelled"];
    box.innerHTML = `<p class="hint" style="margin-bottom:.6rem">Drag a card to another column to change its status. Moving to Cancelled or Returned puts the stock back.</p>
      <div class="kanban">${cols.map(c => {
        const items = list.filter(o => o.status === c);
        return `<section class="kcol" data-col="${c}"><div class="kcol__head"><span class="badge b-${c}" style="border:0">${STATUS[c].label}</span><span class="num">${items.length}</span></div>
          <div class="kcol__list">${items.map(o => `<article class="kcard" draggable="true" data-id="${esc(o.id)}">
            <small class="mono c-teal">${esc(o.id)}</small>${o.on_hold ? ' <span class="badge b-hold">Hold</span>' : ""}
            <div class="t">${esc(o.first_item || "")}${o.lines > 1 ? ` <small>+${o.lines - 1}</small>` : ""}</div>
            <small>${esc(o.name)}</small>
            <div class="f"><b class="num">${tk(o.total)}</b><small class="mono">${esc(o.district)}</small></div></article>`).join("")}</div></section>`;
      }).join("")}</div>`;
    let dragId = null;
    qsa(".kcard", box).forEach(c => {
      c.ondragstart = e => { dragId = c.dataset.id; c.classList.add("dragging"); e.dataTransfer.setData("text/plain", dragId); };
      c.ondragend = () => c.classList.remove("dragging");
      c.onclick = () => openOrder(c.dataset.id);
    });
    qsa(".kcol", box).forEach(col => {
      col.ondragover = e => { e.preventDefault(); col.classList.add("over"); };
      col.ondragleave = () => col.classList.remove("over");
      col.ondrop = async e => {
        e.preventDefault(); col.classList.remove("over");
        const id = e.dataTransfer.getData("text/plain") || dragId, to = col.dataset.col;
        const o = list.find(x => x.id === id); if (!o || o.status === to) return;
        if (["cancelled", "returned"].includes(to) && !(await confirmBox(`Mark ${esc(id)} as <b>${STATUS[to].label}</b>? Its items go back into stock.`, "Yes, " + STATUS[to].label.toLowerCase()))) return;
        try { await api("PATCH", "orders/" + encodeURIComponent(id), { status: to }); toast(`${id} → ${STATUS[to].label}`); refreshCount(); loadOrders(); }
        catch (err) { fail(err); }
      };
    });
  }

  /* ---------- order detail ---------- */
  async function openOrder(id) {
    let o;
    try { o = await api("GET", "orders/" + encodeURIComponent(id)); } catch (e) { return fail(e); }
    const c = o.customer;
    const cogs = o.items.reduce((s, i) => s + (i.cost || 0) * i.qty, 0);
    const profit = o.total - cogs - (o.courier_cost || 0);
    const next = FLOW[FLOW.indexOf(o.status) + 1];
    const body = `
      <div class="split">
        <div>
          <div class="box"><h3>Status</h3>
            <div class="row" style="margin:0">${badge(o.status)}${o.on_hold ? '<span class="badge b-hold">On hold</span>' : ""}<span class="badge b-src">${esc(o.source)}</span><small>${fmtDT(o.date)}</small></div>
            <div class="two" style="margin-top:.4rem">
              <div><label for="ost">Change status</label><select id="ost">${Object.keys(STATUS).map(k => `<option value="${k}" ${k === o.status ? "selected" : ""}>${STATUS[k].label}</option>`).join("")}</select></div>
              <div><label for="onote">Note for history (optional)</label><input id="onote" placeholder="e.g. Sent with Pathao, ID 12345" /></div>
            </div>
            <div class="row" style="margin:.6rem 0 0">${next ? `<button class="btn btn--primary btn--sm" id="onext1">Move to ${STATUS[next].label} →</button>` : ""}<button class="btn btn--sm" id="osave">Save status</button></div>
          </div>
          <div class="box"><h3>Items</h3>
            <ul class="plain lines">${o.items.map(i => `<li><img class="thumb thumb--sm" src="${esc(img(i.img))}" alt=""><span style="flex:1">${esc(i.name)}<br><small class="mono">Size ${esc(i.size)} × ${i.qty}${i.cost ? ` · cost ${tk(i.cost)}` : ""}</small></span><b class="num">${tk(i.price * i.qty)}</b></li>`).join("")}</ul>
            <div style="margin-top:.6rem">
              <div class="tot"><span>Subtotal</span><span>${tk(o.subtotal)}</span></div>
              ${o.discount ? `<div class="tot"><span>Discount ${o.code ? "(" + esc(o.code) + ")" : ""}</span><span>−${tk(o.discount)}</span></div>` : ""}
              <div class="tot"><span>Delivery (${o.zone === "inside" ? "inside Dhaka" : "outside Dhaka"})</span><span>${o.shipping ? tk(o.shipping) : "Free"}</span></div>
              <div class="tot big"><span>Total</span><span>${tk(o.total)}</span></div>
              <div class="tot c-mut"><span>Payment</span><span>${esc(PAY[o.payment])}${o.trx ? " · TrxID " + esc(o.trx) : ""}</span></div>
            </div>
          </div>
          <div class="box"><h3>Profit on this order (private)</h3>
            <div class="three">
              <div><label>Cost of goods</label><div class="num">${tk(cogs)}</div></div>
              <div><label for="ocourier">Courier cost ৳</label><input id="ocourier" type="number" min="0" value="${o.courier_cost || 0}" /></div>
              <div><label>Profit</label><div class="num ${profit >= 0 ? "c-mint" : "c-danger"}" id="oprofit">${tk(profit)}</div></div>
            </div>
            ${!cogs ? '<p class="hint">Add a cost price to your products to see real profit.</p>' : ""}
          </div>
        </div>
        <div>
          <div class="box"><h3>Customer</h3>
            <dl class="kv"><dt>Name</dt><dd>${esc(c.name)}</dd><dt>Phone</dt><dd class="mono">${esc(c.phone)}</dd>${c.email ? `<dt>Email</dt><dd>${esc(c.email)}</dd>` : ""}
              <dt>Address</dt><dd>${esc(c.address)}, ${esc(c.area)}, ${esc(c.district)}</dd>${c.note ? `<dt>Their note</dt><dd>${esc(c.note)}</dd>` : ""}</dl>
            <div class="actions" style="margin-top:.6rem">
              <a class="btn btn--sm" href="tel:${esc(c.phone)}">Call</a>
              <a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="${esc(waLink(c.phone, `Assalamu alaikum ${c.name}, this is Tarz about your order ${o.id}.`))}">WhatsApp</a>
              <button class="btn btn--ghost btn--sm" id="oedit">Edit address</button>
              <button class="btn btn--ghost btn--sm" id="ocust">Customer profile</button>
            </div>
          </div>
          <div class="box"><h3>Documents</h3>
            <div class="actions"><button class="btn btn--ghost btn--sm" id="oinv">Print invoice</button><button class="btn btn--ghost btn--sm" id="olabel">Print shipping label</button>
              <button class="btn btn--ghost btn--sm" id="ohold">${o.on_hold ? "Remove hold" : "Hold order"}</button>
              ${["shipped", "delivered", "returned"].includes(o.status) ? `<button class="btn btn--danger btn--sm" id="orma">${o.status === "returned" ? "Return slip" : "Initiate return (RMA)"}</button>` : ""}</div>
          </div>
          <div class="box"><h3>Private note</h3><textarea id="oadm" placeholder="Only you see this">${esc(o.admin_note || "")}</textarea>
            <button class="btn btn--sm" id="oadmsave" style="margin-top:.4rem">Save note</button></div>
          <div class="box"><h3>History</h3><ul class="tl">${o.events.slice().reverse().map(e => `<li><time>${fmtDT(e.at)}</time><span>${badge(e.status)} ${e.note ? esc(e.note) : ""}</span></li>`).join("")}</ul></div>
        </div>
      </div>`;
    const foot = `${["cancelled", "returned"].includes(o.status) ? '<button class="btn btn--danger" id="odel">Delete order</button>' : ""}<span class="spacer"></span><button class="btn btn--ghost" data-close>Close</button>`;
    openDialog(`Order <span class="mono c-teal">${esc(o.id)}</span>`, body, foot, true);
    const reload = () => { refreshCount(); if (location.hash.startsWith("#/orders") && $("olist")) loadOrders(); if (location.hash === "" || location.hash.startsWith("#/dashboard")) route(); };
    const setStatus = async to => {
      if (to === o.status) return toast("Status is already " + STATUS[to].label);
      if (["cancelled", "returned"].includes(to) && !(await confirmBox(`Mark this order as <b>${STATUS[to].label}</b>? Its items go back into stock.`, "Yes"))) return;
      try { await api("PATCH", "orders/" + encodeURIComponent(o.id), { status: to, note: $("onote").value }); toast("Status updated"); reload(); openOrder(o.id); } catch (e) { fail(e); }
    };
    $("osave").onclick = () => setStatus($("ost").value);
    if (next) $("onext1").onclick = () => setStatus(next);
    $("ocourier").oninput = e => { const p = o.total - cogs - (Number(e.target.value) || 0); $("oprofit").textContent = tk(p); $("oprofit").className = "num " + (p >= 0 ? "c-mint" : "c-danger"); };
    $("ocourier").onchange = async e => { try { await api("PATCH", "orders/" + encodeURIComponent(o.id), { courier_cost: Number(e.target.value) || 0 }); toast("Courier cost saved"); } catch (err) { fail(err); } };
    $("oadmsave").onclick = async () => { try { await api("PATCH", "orders/" + encodeURIComponent(o.id), { admin_note: $("oadm").value }); toast("Note saved"); } catch (e) { fail(e); } };
    $("ohold").onclick = async () => { try { await api("PATCH", "orders/" + encodeURIComponent(o.id), { on_hold: !o.on_hold }); toast(o.on_hold ? "Hold removed" : "Order put on hold"); reload(); openOrder(o.id); } catch (e) { fail(e); } };
    $("oinv").onclick = () => printDocFor("Invoice", o.id);
    $("olabel").onclick = () => printDocFor("Shipping Label", o.id);
    if ($("orma")) $("orma").onclick = () => rmaDialog(o);
    $("ocust").onclick = () => openCustomer(c.phone);
    $("oedit").onclick = () => editAddress(o);
    if ($("odel")) $("odel").onclick = async () => {
      if (!(await confirmBox(`Delete order <b>${esc(o.id)}</b> for good? This can't be undone.`, "Delete"))) return;
      try { await api("DELETE", "orders/" + encodeURIComponent(o.id)); dlg.close(); toast("Order deleted"); reload(); } catch (e) { fail(e); }
    };
  }
  function rmaDialog(o) {
    openDialog("Return (RMA) · " + esc(o.id), `
      <p class="hint" style="margin-top:0">${o.status === "returned" ? "This order is already returned. You can update the reason and print the return slip." : "The order is marked <b>Returned</b>, its items go back into stock, and a return slip is made in Documents."}</p>
      <label for="rm-r">Reason</label><input id="rm-r" placeholder="e.g. Wrong size, damaged in delivery">
      <label for="rm-s">What you'll do</label><select id="rm-s"><option>Exchange for another size</option><option>Refund</option><option>Store credit</option><option>Repair</option></select>
      <p class="err" id="rm-err"></p>`,
      `<button class="btn btn--ghost" id="rm-back">Back</button><button class="btn btn--danger" id="rm-go">${o.status === "returned" ? "Save & print slip" : "Mark returned & print slip"}</button>`);
    $("rm-back").onclick = () => openOrder(o.id);
    $("rm-go").onclick = async () => {
      $("rm-err").textContent = "";
      const reason = $("rm-r").value.trim();
      if (reason.length < 3) { $("rm-err").textContent = "Write why it's being returned."; return; }
      const w = window.open("", "_blank");
      try {
        const d = await api("POST", "orders/" + encodeURIComponent(o.id) + "/rma", { reason, resolution: $("rm-s").value });
        const full = await api("GET", "documents/" + encodeURIComponent(d.id));
        if (w) { w.document.write(full.html); w.document.close(); }
        toast("Return recorded — stock is back"); refreshCount(); openOrder(o.id);
        if (location.hash.startsWith("#/orders") && $("olist")) loadOrders();
      } catch (e) { if (w) w.close(); $("rm-err").textContent = e.message; }
    };
  }
  function editAddress(o) {
    const c = o.customer;
    openDialog("Edit customer details · " + esc(o.id), `
      <div class="two"><div><label for="ea-n">Name</label><input id="ea-n" value="${esc(c.name)}"></div><div><label for="ea-p">Phone</label><input id="ea-p" value="${esc(c.phone)}"></div></div>
      <div class="two"><div><label for="ea-d">District</label><select id="ea-d">${DISTRICTS.map(d => `<option ${d === c.district ? "selected" : ""}>${d}</option>`).join("")}</select></div><div><label for="ea-a">Area</label><input id="ea-a" value="${esc(c.area)}"></div></div>
      <label for="ea-ad">Full address</label><textarea id="ea-ad">${esc(c.address)}</textarea><p class="err" id="ea-err"></p>`,
      `<button class="btn btn--ghost" id="ea-back">Back</button><button class="btn btn--primary" id="ea-save">Save</button>`);
    $("ea-back").onclick = () => openOrder(o.id);
    $("ea-save").onclick = async () => {
      try { await api("PATCH", "orders/" + encodeURIComponent(o.id), { customer: { name: $("ea-n").value, phone: $("ea-p").value, district: $("ea-d").value, area: $("ea-a").value, address: $("ea-ad").value } }); toast("Details saved"); openOrder(o.id); }
      catch (e) { $("ea-err").textContent = e.message; }
    };
  }

  /* ---------- printable documents (made and numbered by the server, kept in Documents) ---------- */
  async function printDocFor(type, orderId, extra = {}) {
    const w = window.open("", "_blank");                       // open now, so the pop-up isn't blocked
    if (!w) return toast("Allow pop-ups for this site to print", true);
    w.document.write("<p style='font:14px system-ui;padding:24px'>Preparing…</p>");
    try {
      const d = await api("POST", "documents", { type, orderId, ...extra });
      const full = await api("GET", "documents/" + encodeURIComponent(d.id));
      w.document.open(); w.document.write(full.html); w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
    } catch (e) { w.close(); fail(e); }
  }

  /* ---------- new order typed in by you (phone / WhatsApp / Facebook) ---------- */
  async function newOrderDialog(prefill = {}) {
    let prods, s;
    try { [prods, s] = await Promise.all([api("GET", "products"), getSettings()]); } catch (e) { return fail(e); }
    prods = prods.filter(p => p.stock > 0);
    if (!prods.length) return toast("No products in stock", true);
    const prodOpts = prods.map(p => `<option value="${p.id}">${esc(p.name)} — ${tk(p.price)} (${p.stock} left)</option>`).join("");
    const sizeOpts = s.sizes.map(z => `<option>${esc(z)}</option>`).join("");
    const row = () => `<div class="itemrow"><select class="ni-p">${prodOpts}</select><select class="ni-s">${sizeOpts}</select><input class="ni-q" type="number" min="1" value="1"><button type="button" class="btn btn--ghost btn--sm ni-x" aria-label="Remove">✕</button></div>`;
    openDialog("New order", `
      <p class="hint" style="margin-top:0">For orders that come by phone, WhatsApp, Facebook or in the shop. Stock is taken off and it shows up everywhere like a website order.</p>
      <div class="three"><div><label for="no-src">Came from</label><select id="no-src">${SOURCES.filter(x => x !== "website").map(x => `<option value="${x}">${x[0].toUpperCase() + x.slice(1)}</option>`).join("")}</select></div>
        <div><label for="no-n">Customer name</label><input id="no-n" value="${esc(prefill.name || "")}"></div><div><label for="no-p">Phone</label><input id="no-p" placeholder="01XXXXXXXXX" value="${esc(prefill.phone || "")}"></div></div>
      <div class="three"><div><label for="no-d">District</label><select id="no-d"><option value="">Choose…</option>${DISTRICTS.map(d => `<option ${d === prefill.district ? "selected" : ""}>${d}</option>`).join("")}</select></div>
        <div><label for="no-a">Area</label><input id="no-a"></div><div><label for="no-z">Delivery</label><select id="no-z"><option value="inside">Inside Dhaka (${tk(s.shippingInside)})</option><option value="outside">Outside Dhaka (${tk(s.shippingOutside)})</option></select></div></div>
      <label for="no-ad">Full address</label><input id="no-ad" placeholder="House, road, landmark">
      <label>Items</label><div id="no-items">${row()}</div><button type="button" class="btn btn--ghost btn--sm" id="no-add">+ Add item</button>
      <div class="four"><div><label for="no-pay">Payment</label><select id="no-pay"><option value="cod">Cash on delivery</option><option value="bkash">bKash</option><option value="nagad">Nagad</option></select></div>
        <div><label for="no-trx">TrxID (if paid)</label><input id="no-trx"></div><div><label for="no-c">Coupon</label><input id="no-c" placeholder="optional"></div>
        <div><label for="no-sh">Delivery charge ৳</label><input id="no-sh" type="number" min="0" placeholder="auto"></div></div>
      <label for="no-note">Customer's note</label><input id="no-note" placeholder="optional">
      <p class="live" id="no-live"></p><p class="err" id="no-err"></p>`,
      `<button class="btn btn--ghost" data-close>Cancel</button><button class="btn btn--primary" id="no-save">Create order</button>`, true);
    const live = () => {
      let sub = 0;
      qsa("#no-items .itemrow").forEach(r => { const p = prods.find(x => x.id == qs(".ni-p", r).value); sub += (p?.price || 0) * (Number(qs(".ni-q", r).value) || 0); });
      const zone = $("no-z").value, man = $("no-sh").value;
      const ship = man !== "" ? Number(man) : sub >= s.freeShippingOver ? 0 : zone === "inside" ? s.shippingInside : s.shippingOutside;
      $("no-live").innerHTML = `Items ${tk(sub)} + delivery ${tk(ship)} = <b>${tk(sub + ship)}</b> <small>(before any coupon)</small>`;
    };
    const wire = () => qsa("#no-items .itemrow").forEach(r => { qsa("select,input", r).forEach(x => (x.oninput = live)); qs(".ni-x", r).onclick = () => { if (qsa("#no-items .itemrow").length > 1) { r.remove(); live(); } }; });
    $("no-add").onclick = () => { $("no-items").insertAdjacentHTML("beforeend", row()); wire(); live(); };
    $("no-d").onchange = () => { $("no-z").value = $("no-d").value === "Dhaka" ? "inside" : "outside"; live(); };
    ["no-z", "no-sh"].forEach(id => ($(id).oninput = live));
    wire(); live();
    $("no-save").onclick = async () => {
      $("no-err").textContent = "";
      const body = {
        source: $("no-src").value, zone: $("no-z").value, payment: $("no-pay").value, trx: $("no-trx").value, coupon: $("no-c").value, shipping: $("no-sh").value,
        customer: { name: $("no-n").value, phone: $("no-p").value, district: $("no-d").value, area: $("no-a").value, address: $("no-ad").value, note: $("no-note").value },
        items: qsa("#no-items .itemrow").map(r => ({ id: Number(qs(".ni-p", r).value), size: qs(".ni-s", r).value, qty: Number(qs(".ni-q", r).value) }))
      };
      $("no-save").disabled = true;
      try { const o = await api("POST", "orders", body); toast("Order " + o.id + " created"); refreshCount(); if (location.hash.startsWith("#/orders")) loadOrders(); openOrder(o.id); }
      catch (e) { $("no-err").textContent = e.message; $("no-save").disabled = false; }
    };
  }

  /* ==========================================================
     PRODUCTS — Product Manager
     ========================================================== */
  const pst = { q: "", col: "", status: "" };
  async function products(v) {
    const [list, s] = await Promise.all([api("GET", "products"), getSettings()]);
    const stockVal = list.reduce((a, p) => a + p.stock * (p.cost ?? 0), 0);
    v.innerHTML = `
      <div class="kpis">
        <div class="kpi"><span class="cap">Products</span><b>${list.length}</b><small>${list.filter(p => p.active).length} shown on the website</small></div>
        <div class="kpi"><span class="cap">Pieces in stock</span><b>${list.reduce((a, p) => a + p.stock, 0)}</b><small>stock value ${tk(stockVal)} (at cost)</small></div>
        <div class="kpi"><span class="cap">Low / out of stock</span><b class="${list.some(p => p.stock < 5) ? "c-danger" : ""}">${list.filter(p => p.stock < 5).length}</b><small>under 5 pieces</small></div>
        <div class="kpi"><span class="cap">Missing cost price</span><b class="${list.some(p => p.cost == null) ? "c-amber" : ""}">${list.filter(p => p.cost == null).length}</b><small>needed for profit numbers</small></div>
      </div>
      <div class="row">
        <input type="search" id="pq" placeholder="Search name, SKU, colour…" value="${esc(pst.q)}">
        <select id="pcol"><option value="">All collections</option>${s.collections.map(c => `<option ${c === pst.col ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
        <select id="pstat"><option value="">All status</option><option value="active" ${pst.status === "active" ? "selected" : ""}>Shown</option><option value="hidden" ${pst.status === "hidden" ? "selected" : ""}>Hidden</option><option value="low" ${pst.status === "low" ? "selected" : ""}>Low stock</option></select>
        <span class="spacer"></span>
        <button class="btn btn--danger" id="pbulk" disabled>Delete selected</button>
        <button class="btn btn--primary" id="pnew">+ Upload new product</button>
      </div>
      <div class="tablewrap"><table><thead><tr><th><input type="checkbox" id="pall" aria-label="Select all"></th><th></th><th>Product</th><th>Collection</th><th class="r">Price</th><th class="r">Cost / margin</th><th class="r">Stock</th><th class="r">Sold</th><th>Status</th><th>Updated</th><th></th></tr></thead><tbody id="ptbody"></tbody></table></div>`;
    const draw = () => {
      const q = pst.q.toLowerCase();
      const rows = list.filter(p => (!q || [p.name, p.sku, p.color, p.collection].join(" ").toLowerCase().includes(q)) && (!pst.col || p.collection === pst.col)
        && (!pst.status || (pst.status === "active" ? p.active : pst.status === "hidden" ? !p.active : p.stock < 5)));
      $("ptbody").innerHTML = rows.length ? rows.map(p => {
        const m = p.cost != null ? Math.round((p.price - p.cost) / p.price * 100) : null;
        return `<tr data-id="${p.id}"><td><input type="checkbox" class="psel" value="${p.id}" aria-label="Select ${esc(p.name)}"></td>
          <td><img class="thumb" src="${esc(img(p.img))}" alt=""></td>
          <td><b>${esc(p.name)}</b><br><small class="mono">${esc(p.sku)} · ${esc(p.color)}${p.tag ? " · " + esc(p.tag) : ""}</small></td>
          <td>${esc(p.collection)}</td>
          <td class="r num"><b>${tk(p.price)}</b>${p.old ? `<br><span class="strike">${tk(p.old)}</span>` : ""}</td>
          <td class="r num">${p.cost != null ? `${tk(p.cost)}<br><small class="${m >= 40 ? "c-mint" : "c-amber"}">${m}% margin</small>` : '<small class="c-amber">not set</small>'}</td>
          <td class="r num"><button class="btn btn--ghost btn--sm" data-stock="${p.id}" title="Add or remove stock">${p.stock <= 0 ? '<span class="c-danger">0</span>' : p.stock < 5 ? `<span class="c-amber">${p.stock}</span>` : p.stock} ±</button></td>
          <td class="r num">${p.sold}</td>
          <td>${p.active ? '<span class="badge b-active">shown</span>' : '<span class="badge b-hidden">hidden</span>'}${p.preorder ? ' <span class="badge b-confirmed">pre-order</span>' : ""}${p.images?.length ? ` <small class="c-mut">+${p.images.length} photos</small>` : ""}</td>
          <td><small>${fmtDate(p.updated_at)}</small></td>
          <td class="r"><div class="actions" style="justify-content:flex-end"><button class="btn btn--sm" data-edit="${p.id}">Edit</button><button class="btn btn--danger btn--sm" data-del="${p.id}">Delete</button></div></td></tr>`;
      }).join("") : '<tr><td colspan="11" class="empty">No products match.</td></tr>';
      qsa("[data-edit]", v).forEach(b => (b.onclick = () => productDialog(list.find(p => p.id == b.dataset.edit))));
      qsa("[data-stock]", v).forEach(b => (b.onclick = () => stockDialog(list.find(p => p.id == b.dataset.stock))));
      qsa("[data-del]", v).forEach(b => (b.onclick = async () => {
        const p = list.find(x => x.id == b.dataset.del);
        if (!(await confirmBox(`Delete <b>${esc(p.name)}</b>? Past orders keep their copy. To just take it off the website, edit it and untick “Show on website”.`, "Delete"))) return;
        try { await api("DELETE", "products/" + p.id); toast("Product deleted"); route(); } catch (e) { fail(e); }
      }));
      const sync = () => { const n = qsa(".psel:checked", v).length; $("pbulk").disabled = !n; $("pbulk").textContent = n ? `Delete selected (${n})` : "Delete selected"; };
      qsa(".psel", v).forEach(c => (c.onchange = sync)); $("pall").checked = false; sync();
    };
    let t; $("pq").oninput = e => { clearTimeout(t); t = setTimeout(() => { pst.q = e.target.value.trim(); draw(); }, 150); };
    $("pcol").onchange = e => { pst.col = e.target.value; draw(); };
    $("pstat").onchange = e => { pst.status = e.target.value; draw(); };
    $("pall").onchange = e => { qsa(".psel", v).forEach(c => (c.checked = e.target.checked)); qsa(".psel", v)[0]?.onchange?.(); };
    $("pnew").onclick = () => productDialog(null);
    $("pbulk").onclick = async () => {
      const ids = qsa(".psel:checked", v).map(c => Number(c.value));
      if (!(await confirmBox(`Delete <b>${ids.length}</b> product(s)? Past orders keep their copy.`, "Delete"))) return;
      try { await api("POST", "products/bulk-delete", { ids }); toast(ids.length + " deleted"); route(); } catch (e) { fail(e); }
    };
    draw();
  }
  async function productDialog(p) {
    const s = await getSettings().catch(fail); if (!s) return;
    const isNew = !p; p = p || { name: "", price: "", stock: 1, collection: s.collections[0], color: Object.keys(s.colors)[0], rating: 5, reviews: 0, details: [], active: true, img: "" };
    let photo = p.img, extra = [...(p.images || [])];
    openDialog(isNew ? "Upload new product" : "Edit product · " + esc(p.sku || ""), `
      <div class="split"><div>
        <label for="pf-name">Product name</label><input id="pf-name" value="${esc(p.name)}" placeholder="e.g. Ruby Red Pearl Flower Bangle Set">
        <div class="three"><div><label for="pf-sku">SKU</label><input id="pf-sku" value="${esc(p.sku || "")}" placeholder="auto"></div>
          <div><label for="pf-col">Collection</label><input id="pf-col" list="pf-cols" value="${esc(p.collection)}"><datalist id="pf-cols">${s.collections.map(c => `<option value="${esc(c)}">`).join("")}</datalist></div>
          <div><label for="pf-color">Colour</label><select id="pf-color">${Object.keys(s.colors).map(c => `<option ${c === p.color ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div></div>
        <div class="three"><div><label for="pf-price">Price ৳</label><input id="pf-price" type="number" min="1" value="${esc(p.price)}"></div>
          <div><label for="pf-old">Old price ৳ <small>(for sale)</small></label><input id="pf-old" type="number" min="0" value="${esc(p.old ?? "")}" placeholder="optional"></div>
          <div><label for="pf-cost">Cost price ৳ <small>(private)</small></label><input id="pf-cost" type="number" min="0" value="${esc(p.cost ?? "")}" placeholder="what it costs you"></div></div>
        <p class="live" id="pf-live"></p>
        <div class="three"><div><label for="pf-stock">Stock</label><input id="pf-stock" type="number" min="0" value="${esc(p.stock)}"></div>
          <div><label for="pf-tag">Label</label><select id="pf-tag">${["", "New", "Sale", "Bestseller", "Limited", "Pre-order"].map(t => `<option value="${t}" ${t === (p.tag || "") ? "selected" : ""}>${t || "None"}</option>`).join("")}</select></div>
          <div><label for="pf-rating">Rating · reviews</label><div style="display:flex;gap:.3rem"><input id="pf-rating" type="number" min="0" max="5" step="0.1" value="${esc(p.rating)}"><input id="pf-reviews" type="number" min="0" value="${esc(p.reviews)}"></div></div></div>
        <label for="pf-desc">Description</label><textarea id="pf-desc">${esc(p.desc || "")}</textarea>
        <label for="pf-det">Details <small>(one per line)</small></label><textarea id="pf-det" placeholder="Set of 4 bangles&#10;Silk thread with pearls">${esc((p.details || []).join("\n"))}</textarea>
      </div><div>
        <label>Photo</label><div class="photo"><img id="pf-img" src="${photo ? esc(img(photo)) : ""}" alt="" ${photo ? "" : 'style="visibility:hidden"'}><div>
          <input type="file" id="pf-file" accept="image/jpeg,image/png,image/webp"><p class="hint">JPG, PNG or WEBP. Large photos are shrunk to 1400px automatically.</p></div></div>
        <label style="margin-top:1rem">More photos <small>(up to 9)</small></label><div class="imgs" id="pf-extra"></div>
        <input type="file" id="pf-files" accept="image/jpeg,image/png,image/webp" multiple style="margin-top:.4rem">
        <label class="check" style="margin-top:1rem"><input type="checkbox" id="pf-active" ${p.active ? "checked" : ""}> SHOW ON WEBSITE</label>
        <label class="check" style="margin-top:.6rem"><input type="checkbox" id="pf-pre" ${p.preorder ? "checked" : ""}> PRE-ORDER — customers can order when stock is 0</label>
        <div id="pf-eta-box" ${p.preorder ? "" : "hidden"}><label for="pf-eta">Ships by</label><input id="pf-eta" type="date" value="${esc(p.eta || "")}"></div>
        ${!isNew ? `<div class="box" style="margin-top:1rem"><h3>Stock history</h3><ul class="tl" id="pf-hist"><li><small>Loading…</small></li></ul></div>` : ""}
      </div></div><p class="err" id="pf-err"></p>`,
      `<button class="btn btn--ghost" data-close>Cancel</button><button class="btn btn--primary" id="pf-save">${isNew ? "Save product" : "Save changes"}</button>`, true);
    const live = () => {
      const price = Number($("pf-price").value) || 0, old = Number($("pf-old").value) || 0, cost = $("pf-cost").value === "" ? null : Number($("pf-cost").value);
      const parts = [];
      if (old > price && price) parts.push(`Discount <b>${Math.round((old - price) / old * 100)}%</b>`);
      if (cost != null && price) parts.push(`Profit per piece <b>${tk(price - cost)}</b> (${Math.round((price - cost) / price * 100)}% margin)`);
      $("pf-live").innerHTML = parts.join(" · ");
    };
    ["pf-price", "pf-old", "pf-cost"].forEach(id => ($(id).oninput = live)); live();
    if (!isNew) api("GET", `products/${p.id}/history`).then(h => { $("pf-hist").innerHTML = h.length ? h.slice(0, 12).map(r => `<li><time>${fmtDT(r.at)}</time><span><b class="num ${r.change > 0 ? "c-mint" : "c-danger"}">${r.change > 0 ? "+" : ""}${r.change}</b> → ${r.stock_after} · ${esc(r.reason)}</span></li>`).join("") : "<li><small>No changes yet</small></li>"; }).catch(() => {});
    const drawExtra = () => {
      $("pf-extra").innerHTML = extra.length ? extra.map((x, i) => `<figure><img src="${esc(img(x))}" alt=""><button type="button" class="btn btn--ghost btn--sm" data-rm="${i}">Remove</button></figure>`).join("") : '<small class="c-mut">No extra photos</small>';
      qsa("[data-rm]", $("pf-extra")).forEach(b => (b.onclick = () => { extra.splice(Number(b.dataset.rm), 1); drawExtra(); }));
    };
    drawExtra();
    $("pf-pre").onchange = e => ($("pf-eta-box").hidden = !e.target.checked);
    $("pf-files").onchange = async e => {
      for (const f of [...e.target.files]) {
        if (extra.length >= 9) { toast("Up to 9 extra photos", true); break; }
        try { const r = await api("POST", "upload", { dataUrl: await shrink(f) }); extra.push(r.img); drawExtra(); } catch (err) { $("pf-err").textContent = err.message; }
      }
      e.target.value = "";
    };
    $("pf-file").onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const dataUrl = await shrink(f); const r = await api("POST", "upload", { dataUrl }); photo = r.img; $("pf-img").src = img(photo); $("pf-img").style.visibility = ""; toast("Photo uploaded"); }
      catch (err) { $("pf-err").textContent = err.message; }
    };
    $("pf-save").onclick = async () => {
      $("pf-err").textContent = "";
      const body = { name: $("pf-name").value, sku: $("pf-sku").value, collection: $("pf-col").value.trim(), color: $("pf-color").value, price: $("pf-price").value,
        old: $("pf-old").value, cost: $("pf-cost").value, stock: $("pf-stock").value, tag: $("pf-tag").value, rating: $("pf-rating").value, reviews: $("pf-reviews").value,
        desc: $("pf-desc").value, details: $("pf-det").value.split("\n").map(x => x.trim()).filter(Boolean), img: photo, active: $("pf-active").checked,
        images: extra, preorder: $("pf-pre").checked, eta: $("pf-eta").value };
      try { await api(isNew ? "POST" : "PUT", isNew ? "products" : "products/" + p.id, body); dlg.close(); toast(isNew ? "Product added — it's live on the website" : "Saved"); getSettings(true); route(); }
      catch (e) { $("pf-err").textContent = e.message; }
    };
  }
  function shrink(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onerror = () => rej(new Error("Couldn't read that file."));
      r.onload = () => {
        const im = new Image();
        im.onerror = () => rej(new Error("That file isn't an image."));
        im.onload = () => {
          const k = Math.min(1, 1400 / Math.max(im.width, im.height));
          const c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.86));
        };
        im.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }
  async function stockDialog(p) {
    const h = await api("GET", `products/${p.id}/history`).catch(() => []);
    openDialog("Stock · " + esc(p.name), `
      <p>Now in stock: <b class="num" style="font-size:18px">${p.stock}</b></p>
      <div class="two"><div><label for="sd-ch">Add (+) or remove (−)</label><input id="sd-ch" type="number" placeholder="e.g. 10 or -2"></div>
        <div><label for="sd-r">Reason</label><input id="sd-r" placeholder="e.g. New batch from karigar"></div></div>
      <p class="err" id="sd-err"></p>
      <div class="box" style="margin-top:.8rem"><h3>History</h3><ul class="tl">${h.length ? h.map(r => `<li><time>${fmtDT(r.at)}</time><span><b class="num ${r.change > 0 ? "c-mint" : "c-danger"}">${r.change > 0 ? "+" : ""}${r.change}</b> → ${r.stock_after} · ${esc(r.reason)}</span></li>`).join("") : "<li><small>No changes yet</small></li>"}</ul></div>`,
      `<button class="btn btn--ghost" data-close>Close</button><button class="btn btn--primary" id="sd-save">Update stock</button>`);
    $("sd-ch").focus();
    $("sd-save").onclick = async () => {
      try { await api("POST", `products/${p.id}/stock`, { change: Number($("sd-ch").value), reason: $("sd-r").value }); dlg.close(); toast("Stock updated"); route(); }
      catch (e) { $("sd-err").textContent = e.message; }
    };
  }

  /* ==========================================================
     FINANCE
     ========================================================== */
  const fst = { period: "month", method: "", sort: "profit" };
  async function finance(v) {
    const d = await api("GET", `finance?period=${fst.period}${fst.method ? "&method=" + fst.method : ""}`);
    const t = d.totals;
    const rows = d.rows.slice().sort((a, b) => fst.sort === "revenue" ? b.total - a.total : fst.sort === "margin" ? (b.profit / b.total) - (a.profit / a.total) : fst.sort === "date" ? 0 : b.profit - a.profit);
    const nowM = new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 7);
    v.innerHTML = `
      <p class="sub">Net profit = what the customer paid − cost of goods − courier cost − ad spend (shared across the month's orders by value). Cancelled and returned orders count as 0.</p>
      ${d.missingCost ? `<div class="banner"><b>Heads up</b> ${d.missingCost} product(s) have no cost price, so profit looks higher than it is. <a href="#/products">Add cost prices →</a></div>` : ""}
      <div class="kpis">
        <div class="kpi"><span class="cap">Net revenue</span><b>${tk(t.revenue)}</b><small>${t.orders} orders</small></div>
        <div class="kpi"><span class="cap">Cost of goods</span><b class="c-mut">${tk(t.cogs)}</b></div>
        <div class="kpi"><span class="cap">Courier costs</span><b class="c-mut">${tk(t.courier)}</b></div>
        <div class="kpi"><span class="cap">Ad spend</span><b class="c-amber">${tk(t.ad)}</b></div>
        <div class="kpi"><span class="cap">Net profit</span><b class="${t.profit >= 0 ? "c-mint" : "c-danger"}">${tk(t.profit)}</b><small>${pct(t.margin)} margin</small></div>
      </div>
      <div class="row">
        <div class="seg">${["profit", "revenue", "margin", "date"].map(k => `<button data-sort="${k}" aria-pressed="${k === fst.sort}">↕ ${k}</button>`).join("")}</div>
        <select id="fper">${[["today", "Today"], ["7", "Last 7 days"], ["month", "This month"], ["last", "Last month"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["all", "All time"]].map(([k, l]) => `<option value="${k}" ${k === fst.period ? "selected" : ""}>${l}</option>`).join("")}</select>
        <span class="cap">Method</span>${[["", "All"], ["cod", "COD"], ["bkash", "bKash"], ["nagad", "Nagad"]].map(([k, l]) => `<button class="pill" data-m="${k}" aria-pressed="${k === fst.method}">${l}</button>`).join("")}
        <span class="spacer"></span><button class="btn btn--ghost" id="fcsv">Export CSV</button>
      </div>
      <div class="tablewrap"><table><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Method</th><th class="r">Revenue</th><th class="r">Cost of goods</th><th class="r">Courier</th><th class="r">Ads</th><th class="r">Net profit</th><th class="r">Margin</th></tr></thead><tbody>
        ${rows.length ? rows.map(r => `<tr><td><button class="oid" data-order="${esc(r.id)}">${esc(r.id)}</button></td><td class="num">${fmtDate(r.created_at)}</td><td>${esc(r.name)}</td><td><span class="badge b-src">${esc(PAY[r.payment] || r.payment)}</span></td>
          <td class="r num"><b>${tk(r.total)}</b></td><td class="r num c-mut">${tk(r.cogs)}</td><td class="r num c-mut">${tk(r.courier_cost)}</td><td class="r num c-amber">${tk(r.ad)}</td>
          <td class="r num ${r.profit >= 0 ? "c-mint" : "c-danger"}"><b>${tk(r.profit)}</b></td><td class="r num">${r.total ? Math.round(r.profit / r.total * 100) : 0}%</td></tr>`).join("") : '<tr><td colspan="10" class="empty">No sales in this period.</td></tr>'}
      </tbody></table></div>
      <div class="cols" style="margin-top:1rem">
        <div class="card"><h3>Add ad spend</h3><span class="cap">Facebook / Instagram boosts etc.</span>
          <div class="three"><div><label for="ad-m">Month</label><input id="ad-m" type="month" value="${nowM}"></div><div><label for="ad-a">Amount ৳</label><input id="ad-a" type="number" min="1"></div><div><label for="ad-n">Note</label><input id="ad-n" placeholder="e.g. Eid boost"></div></div>
          <button class="btn btn--primary" id="ad-save" style="margin-top:.6rem">Add</button><p class="err" id="ad-err"></p></div>
        <div class="card"><h3>Ad spend entries</h3><span class="cap">Newest first</span>
          ${d.adSpend.length ? `<ul class="plain">${d.adSpend.map(a => `<li><span class="num">${esc(a.month)}</span><span style="flex:1">${esc(a.note || "")}</span><b class="num">${tk(a.amount)}</b><button class="btn btn--danger btn--sm" data-ad="${a.id}">✕</button></li>`).join("")}</ul>` : '<p class="empty">No ad spend added</p>'}</div>
      </div>`;
    qsa("[data-sort]", v).forEach(b => (b.onclick = () => { fst.sort = b.dataset.sort; finance(v); }));
    qsa("[data-m]", v).forEach(b => (b.onclick = () => { fst.method = b.dataset.m; finance(v); }));
    qsa("[data-order]", v).forEach(b => (b.onclick = () => openOrder(b.dataset.order)));
    $("fper").onchange = e => { fst.period = e.target.value; finance(v); };
    $("fcsv").onclick = () => downloadCsv(`tarz-finance-${fst.period}.csv`, ["Order", "Date", "Customer", "Phone", "Method", "Revenue", "Cost of goods", "Courier", "Ads", "Net profit"],
      rows.map(r => [r.id, r.created_at, r.name, r.phone, r.payment, r.total, r.cogs, r.courier_cost, r.ad, r.profit]));
    $("ad-save").onclick = async () => {
      try { await api("POST", "ad-spend", { month: $("ad-m").value, amount: Number($("ad-a").value), note: $("ad-n").value }); toast("Ad spend added"); finance(v); }
      catch (e) { $("ad-err").textContent = e.message; }
    };
    qsa("[data-ad]", v).forEach(b => (b.onclick = async () => { try { await api("DELETE", "ad-spend/" + b.dataset.ad); finance(v); } catch (e) { fail(e); } }));
  }
  function downloadCsv(name, head, rows) {
    const cell = x => `"${String(x ?? "").replace(/"/g, '""')}"`;
    const blob = new Blob(["\uFEFF" + [head, ...rows].map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ==========================================================
     CUSTOMERS — 360 hub
     ========================================================== */
  const cst = { seg: "", q: "", blocked: false };
  const SEGS = ["Champion", "Loyal", "At Risk", "Hibernating", "One-Time"];
  async function customers(v) {
    const d = await api("GET", "customers");
    const k = d.kpis;
    v.innerHTML = `
      <div class="kpis">
        <div class="kpi"><span class="cap">Active customers</span><b>${k.active}</b><small>ordered in the last 90 days</small></div>
        <div class="kpi"><span class="cap">Average lifetime spend</span><b>${tk(k.avgSpend)}</b><small>per customer</small></div>
        <div class="kpi"><span class="cap">Repeat rate</span><b class="c-mint">${k.repeatRate}%</b><small>ordered 2+ times</small></div>
        <div class="kpi"><span class="cap">Churn risk</span><b class="c-amber">${k.atRisk}</b><small>At Risk + Hibernating</small></div>
      </div>
      <div class="pills"><button class="pill" data-seg="">All (${d.customers.length})</button>${SEGS.map(s => `<button class="pill" data-seg="${s}">${s} (${d.customers.filter(c => c.segment === s).length})</button>`).join("")}</div>
      <div class="row"><input type="search" id="cq" placeholder="Name, phone, district, tag…" value="${esc(cst.q)}"><label class="check"><input type="checkbox" id="cblk" ${cst.blocked ? "checked" : ""}> BLOCKED ONLY</label>
        <span class="spacer"></span><button class="btn btn--ghost" id="ccsv">Export CSV</button></div>
      <div class="tablewrap"><table><thead><tr><th>Customer</th><th>Phone</th><th>District</th><th>Segment</th><th class="r">Orders</th><th class="r">Lifetime</th><th class="r">Points</th><th>Last order</th><th>Tags</th><th></th></tr></thead><tbody id="ctb"></tbody></table></div>
      <p class="hint" style="margin-top:.6rem">Segments: Champion = 3+ orders, last one within 60 days · Loyal = 2+ orders · At Risk = no order for 91–180 days · Hibernating = longer · One-Time = a single recent order. Points = 1 per ৳100 spent.</p>`;
    let shown = [];
    const draw = () => {
      const q = cst.q.toLowerCase();
      shown = d.customers.filter(c => (!cst.seg || c.segment === cst.seg) && (!cst.blocked || c.blocked) && (!q || [c.name, c.phone, c.district, c.tags].join(" ").toLowerCase().includes(q)));
      qsa("[data-seg]", v).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.seg === cst.seg)));
      $("ctb").innerHTML = shown.length ? shown.map(c => `<tr class="click" data-ph="${esc(c.phone)}"><td><b>${esc(c.name)}</b>${c.blocked ? ' <span class="badge b-blocked">blocked</span>' : ""}</td><td class="num">${esc(c.phone)}</td><td>${esc(c.district)}</td>
        <td><span class="badge b-${esc(c.segment.replace(/ /g, "-"))}">${esc(c.segment)}</span></td><td class="r num">${c.orders}</td><td class="r num"><b>${tk(c.spent)}</b></td><td class="r num">${c.points}</td>
        <td class="num">${c.last ? fmtDate(c.last) : "—"}</td><td>${c.tags ? c.tags.split(",").map(t => t.trim()).filter(Boolean).map(t => `<span class="badge b-Loyal">${esc(t)}</span>`).join(" ") : ""}</td><td><button class="btn btn--sm">View</button></td></tr>`).join("") : '<tr><td colspan="10" class="empty">No customers yet — they appear here after their first order.</td></tr>';
      qsa("tr[data-ph]", v).forEach(tr => (tr.onclick = () => openCustomer(tr.dataset.ph)));
    };
    qsa("[data-seg]", v).forEach(b => (b.onclick = () => { cst.seg = b.dataset.seg; draw(); }));
    let t; $("cq").oninput = e => { clearTimeout(t); t = setTimeout(() => { cst.q = e.target.value.trim(); draw(); }, 150); };
    $("cblk").onchange = e => { cst.blocked = e.target.checked; draw(); };
    $("ccsv").onclick = () => downloadCsv("tarz-customers.csv", ["Name", "Phone", "Email", "District", "Segment", "Orders", "Lifetime ৳", "Points", "Last order", "Tags", "Blocked"],
      shown.map(c => [c.name, c.phone, c.email, c.district, c.segment, c.orders, c.spent, c.points, c.last, c.tags, c.blocked ? "yes" : ""]));
    draw();
  }
  async function openCustomer(phone) {
    let c;
    try { c = await api("GET", "customers/" + encodeURIComponent(phone)); } catch (e) { return fail(e); }
    const aov = c.orders ? Math.round(c.spent / c.orders) : 0;
    openDialog(esc(c.name) + ` <span class="badge b-${esc(c.segment.replace(/ /g, "-"))}">${esc(c.segment)}</span>`, `
      <div class="kpis"><div class="kpi"><span class="cap">Lifetime</span><b>${tk(c.spent)}</b></div><div class="kpi"><span class="cap">Orders</span><b>${c.orders}</b><small>${c.all_orders - c.orders ? (c.all_orders - c.orders) + " cancelled/returned" : ""}</small></div>
        <div class="kpi"><span class="cap">Avg order</span><b>${tk(aov)}</b></div><div class="kpi"><span class="cap">Points</span><b class="c-teal">${c.points}</b></div></div>
      <div class="split"><div>
        <div class="box"><h3>Orders</h3><ul class="plain">${c.orderList.map(o => `<li><button class="oid" data-order="${esc(o.id)}">${esc(o.id)}</button><span class="num">${fmtDate(o.created_at)}</span><b class="num">${tk(o.total)}</b>${badge(o.status)}</li>`).join("")}</ul></div>
        <div class="box"><h3>Chat feed <a href="#/inbox?phone=${esc(c.phone)}" style="float:right;text-transform:none;letter-spacing:0">Open in Inbox →</a></h3><ul class="tl" id="cu-chat"><li><small>Loading…</small></li></ul></div>
        <div class="box"><h3>Web activity</h3><ul class="tl" id="cu-web"><li><small>Loading…</small></li></ul></div>
        ${c.favourites.length ? `<div class="box"><h3>Favourite products</h3><ul class="plain">${c.favourites.map(f => `<li><span>${esc(f.name)}</span><span class="num">×${f.qty}</span></li>`).join("")}</ul></div>` : ""}
      </div><div>
        <div class="box"><h3>Contact</h3><dl class="kv"><dt>Phone</dt><dd class="mono">${esc(c.phone)}</dd>${c.email ? `<dt>Email</dt><dd>${esc(c.email)}</dd>` : ""}<dt>District</dt><dd>${esc(c.district)}</dd>
          <dt>First order</dt><dd>${fmtDate(c.first)}</dd><dt>Last order</dt><dd>${c.last ? fmtDate(c.last) + " (" + c.days + " days ago)" : "—"}</dd></dl>
          <div class="actions" style="margin-top:.6rem"><a class="btn btn--sm" href="tel:${esc(c.phone)}">Call</a><a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="${esc(waLink(c.phone, `Assalamu alaikum ${c.name}, this is Tarz.`))}">WhatsApp</a>
            <button class="btn btn--ghost btn--sm" id="cu-new">+ New order for them</button></div></div>
        <div class="box"><h3>Tags & notes (private)</h3><label for="cu-tags">Tags <small>(comma separated)</small></label><input id="cu-tags" value="${esc(c.tags)}" placeholder="VIP, bridal, wholesale">
          <label for="cu-note">Note</label><textarea id="cu-note">${esc(c.note || "")}</textarea>
          <label class="check" style="margin-top:.6rem"><input type="checkbox" id="cu-blk" ${c.blocked ? "checked" : ""}> BLOCK — can't place website orders (fake orders, no-shows)</label>
          <button class="btn btn--primary btn--sm" id="cu-save" style="margin-top:.6rem">Save</button></div>
      </div></div>`, "", true);
    qsa("[data-order]", dlg).forEach(b => (b.onclick = () => openOrder(b.dataset.order)));
    $("cu-new").onclick = () => newOrderDialog({ name: c.name, phone: c.phone, district: c.district });
    api("GET", "customers/" + encodeURIComponent(c.phone) + "/activity").then(a => {
      $("cu-chat").innerHTML = a.messages.length ? a.messages.map(m => `<li><time>${fmtDT(m.at)}</time><span><span class="badge ${m.dir === "in" ? "b-Loyal" : "b-src"}">${m.dir === "in" ? "customer" : "you"} · ${esc(m.channel)}</span> ${esc(m.text)}</span></li>`).join("") : "<li><small>No messages logged yet</small></li>";
      $("cu-web").innerHTML = a.pages.length ? a.pages.slice(0, 15).map(p => `<li><time>${fmtDT(new Date(p.ts).toISOString())}</time><span class="mono" style="font-size:11px">${esc(p.path)}</span></li>`).join("") : "<li><small>No website visits linked yet (linked when they order on the website)</small></li>";
    }).catch(() => {});
    $("cu-save").onclick = async () => {
      try { await api("PUT", "customers/" + encodeURIComponent(c.phone), { tags: $("cu-tags").value, note: $("cu-note").value, blocked: $("cu-blk").checked }); toast("Saved"); if (location.hash.startsWith("#/customers")) route(); }
      catch (e) { fail(e); }
    };
  }

  /* ==========================================================
     COUPONS
     ========================================================== */
  async function coupons(v) {
    const list = await api("GET", "coupons");
    v.innerHTML = `
      <p class="sub">Discount codes customers type at checkout. The discount is a % of the items total.</p>
      <div class="cols"><div class="card"><h3>Create a coupon</h3><span class="cap">e.g. EID20 for 20% off</span>
        <div class="two"><div><label for="cp-code">Code</label><input id="cp-code" placeholder="EID20" style="text-transform:uppercase"></div><div><label for="cp-pct">Discount %</label><input id="cp-pct" type="number" min="1" max="90" placeholder="10"></div></div>
        <button class="btn btn--primary" id="cp-save" style="margin-top:.7rem">Save coupon</button><p class="err" id="cp-err"></p></div></div>
      <div class="tablewrap"><table><thead><tr><th>Code</th><th class="r">Discount</th><th class="r">Times used</th><th>Status</th><th></th></tr></thead><tbody>
        ${list.length ? list.map(c => `<tr><td class="mono"><b>${esc(c.code)}</b></td><td class="r num">${c.percent}%</td><td class="r num">${c.uses}</td>
          <td>${c.active ? '<span class="badge b-active">on</span>' : '<span class="badge b-off">off</span>'}</td>
          <td class="r"><div class="actions" style="justify-content:flex-end"><button class="btn btn--sm" data-tog="${esc(c.code)}">${c.active ? "Turn off" : "Turn on"}</button><button class="btn btn--danger btn--sm" data-del="${esc(c.code)}">Delete</button></div></td></tr>`).join("") : '<tr><td colspan="5" class="empty">No coupons yet</td></tr>'}
      </tbody></table></div>`;
    $("cp-save").onclick = async () => {
      try { await api("POST", "coupons", { code: $("cp-code").value, percent: Number($("cp-pct").value) }); toast("Coupon saved"); coupons(v); } catch (e) { $("cp-err").textContent = e.message; }
    };
    qsa("[data-tog]", v).forEach(b => (b.onclick = async () => { const c = list.find(x => x.code === b.dataset.tog); try { await api("POST", "coupons", { code: c.code, percent: c.percent, active: !c.active }); coupons(v); } catch (e) { fail(e); } }));
    qsa("[data-del]", v).forEach(b => (b.onclick = async () => { if (!(await confirmBox(`Delete coupon <b>${esc(b.dataset.del)}</b>?`, "Delete"))) return; try { await api("DELETE", "coupons/" + encodeURIComponent(b.dataset.del)); coupons(v); } catch (e) { fail(e); } }));
  }

  /* ==========================================================
     SETTINGS
     ========================================================== */
  async function settings(v) {
    const s = await getSettings(true);
    v.innerHTML = `
      <div class="cols">
        <div class="card"><h3>Shop details</h3><span class="cap">Printed on invoices, labels and purchase orders</span>
          <div class="two"><div><label for="sh-n">Shop name</label><input id="sh-n" value="${esc(s.shopName)}"></div><div><label for="sh-t">Tagline</label><input id="sh-t" value="${esc(s.shopTagline)}"></div></div>
          <div class="two"><div><label for="sh-p">Phone</label><input id="sh-p" value="${esc(s.shopPhone)}" placeholder="01XXXXXXXXX"></div><div><label for="sh-e">Email</label><input id="sh-e" value="${esc(s.shopEmail)}"></div></div>
          <label for="sh-a">Address</label><input id="sh-a" value="${esc(s.shopAddress)}">
          <div class="two"><div><label for="sh-fb">Facebook page</label><input id="sh-fb" value="${esc(s.facebookUrl)}" placeholder="https://facebook.com/…"></div><div><label for="sh-ig">Instagram</label><input id="sh-ig" value="${esc(s.instagramUrl)}" placeholder="https://instagram.com/…"></div></div></div>
        <div class="card"><h3>Visitors</h3><span class="cap">Privacy</span>
          <label for="sh-ret">Keep visitor data for (days)</label><input id="sh-ret" type="number" min="7" max="730" value="${s.visitorRetentionDays}">
          <p class="hint">Visitors not seen for longer are deleted automatically. The Visitors screen stores IP address, approximate place and device details, so mention this on a privacy page and keep it short. You can delete one visitor's data on the Visitors screen.</p></div>
      </div>
      <div class="cols">
        <div class="card"><h3>Delivery</h3><span class="cap">Shown at checkout</span>
          <div class="three"><div><label for="st-in">Inside Dhaka ৳</label><input id="st-in" type="number" min="0" value="${s.shippingInside}"></div>
            <div><label for="st-out">Outside Dhaka ৳</label><input id="st-out" type="number" min="0" value="${s.shippingOutside}"></div>
            <div><label for="st-free">Free delivery over ৳</label><input id="st-free" type="number" min="0" value="${s.freeShippingOver}"></div></div></div>
        <div class="card"><h3>Payment & WhatsApp</h3><span class="cap">Leave empty to hide that option</span>
          <div class="three"><div><label for="st-bk">bKash number</label><input id="st-bk" value="${esc(s.bkashNumber)}" placeholder="01XXXXXXXXX"></div>
            <div><label for="st-ng">Nagad number</label><input id="st-ng" value="${esc(s.nagadNumber)}" placeholder="01XXXXXXXXX"></div>
            <div><label for="st-wa">WhatsApp (orders)</label><input id="st-wa" value="${esc(s.whatsappNumber)}" placeholder="8801XXXXXXXXX"></div></div>
          <p class="hint">WhatsApp: country code + number, digits only. Example: 01712-345678 → 8801712345678</p></div>
      </div>
      <div class="cols">
        <div class="card"><h3>Collections</h3><span class="cap">Categories on the shop page</span>
          <label for="st-col">One per line</label><textarea id="st-col" style="min-height:130px">${esc(s.collections.join("\n"))}</textarea></div>
        <div class="card"><h3>Change password</h3><span class="cap">At least 8 characters</span>
          <label for="pw-cur">Current password</label><input id="pw-cur" type="password" autocomplete="current-password">
          <label for="pw-new">New password</label><input id="pw-new" type="password" autocomplete="new-password">
          <button class="btn" id="pw-save" style="margin-top:.7rem">Change password</button><p class="err" id="pw-err"></p></div>
      </div>
      <div class="row"><button class="btn btn--primary" id="st-save">Save settings</button><p class="err" id="st-err" style="margin:0"></p></div>
      <div class="card" style="margin-top:1rem"><h3>Activity log</h3><span class="cap">Every change made in this admin panel</span>
        <div class="row" style="margin-top:.6rem"><input type="search" id="al-q" placeholder="Search activity…"></div>
        <div class="tablewrap" style="border:0"><table style="min-width:520px"><thead><tr><th>When</th><th>Action</th><th>What</th><th>Details</th></tr></thead><tbody id="al-rows"></tbody></table></div>
        <div class="pager"><button class="btn btn--ghost btn--sm" id="al-prev">← Newer</button><span id="al-info"></span><button class="btn btn--ghost btn--sm" id="al-next">Older →</button></div></div>`;
    let alPage = 1, alQ = "";
    const loadLog = async () => {
      const d = await api("GET", `activity?page=${alPage}&q=${encodeURIComponent(alQ)}`);
      $("al-rows").innerHTML = d.rows.length ? d.rows.map(r => `<tr><td class="num"><small>${fmtDT(r.at)}</small></td><td><span class="badge b-src">${esc(r.action)}</span></td><td>${esc(r.what)}</td><td><small>${esc(r.details || "")}</small></td></tr>`).join("") : '<tr><td colspan="4" class="empty">Nothing yet</td></tr>';
      $("al-info").textContent = `Page ${d.page} of ${d.pages}`; $("al-prev").disabled = d.page <= 1; $("al-next").disabled = d.page >= d.pages;
    };
    $("al-prev").onclick = () => { alPage--; loadLog(); }; $("al-next").onclick = () => { alPage++; loadLog(); };
    let alt; $("al-q").oninput = e => { clearTimeout(alt); alt = setTimeout(() => { alQ = e.target.value.trim(); alPage = 1; loadLog(); }, 250); };
    loadLog().catch(fail);
    $("st-save").onclick = async () => {
      $("st-err").textContent = "";
      try {
        await api("PUT", "settings", { shippingInside: $("st-in").value, shippingOutside: $("st-out").value, freeShippingOver: $("st-free").value, bkashNumber: $("st-bk").value,
          nagadNumber: $("st-ng").value, whatsappNumber: $("st-wa").value,
          shopName: $("sh-n").value, shopTagline: $("sh-t").value, shopPhone: $("sh-p").value, shopEmail: $("sh-e").value, shopAddress: $("sh-a").value,
          facebookUrl: $("sh-fb").value, instagramUrl: $("sh-ig").value, visitorRetentionDays: $("sh-ret").value, collections: $("st-col").value.split("\n").map(x => x.trim()).filter(Boolean) });
        getSettings(true); toast("Settings saved — the website uses them now");
      } catch (e) { $("st-err").textContent = e.message; }
    };
    $("pw-save").onclick = async () => {
      $("pw-err").textContent = "";
      try { const r = await api("POST", "password", { current: $("pw-cur").value, next: $("pw-new").value }); $("pw-cur").value = $("pw-new").value = ""; toast(r.note || "Password changed"); }
      catch (e) { $("pw-err").textContent = e.message; }
    };
  }

  /* ---------------- shared with admin-more.js ---------------- */
  window.TZA = { $, qs, qsa, esc, tk, pct, img, toDate, fmtDate, fmtDT, ago, waLink, api, toast, fail, openDialog, confirmBox, dlg, STATUS, PAY, SOURCES, DISTRICTS, CHART,
    badge, downloadCsv, openOrder, openCustomer, newOrderDialog, getSettings, route, printDocFor };

  /* ---------------- start (after admin-more.js has added its screens) ---------------- */
  document.addEventListener("DOMContentLoaded", () => api("GET", "me").then(r => (r.loggedIn ? showApp() : showLogin())).catch(showLogin));
})();
