/* ==========================================================
   TARZ ADMIN — more screens: Inbox, Canvas, Documents, Visitors, Analytics
   (same features as the Bornoayan admin). Uses helpers from admin.js (window.TZA).
   ========================================================== */
(function () {
  "use strict";
  const T = window.TZA;
  const { $, qsa, esc, tk, fmtDate, fmtDT, ago, waLink, api, toast, fail, openDialog, confirmBox, dlg, badge, CHART, DISTRICTS } = T;
  const SEGS = ["Champion", "Loyal", "At Risk", "Hibernating", "One-Time"];
  const segBadge = s => `<span class="badge b-${esc(String(s).replace(/ /g, "-"))}">${esc(s)}</span>`;
  const msDT = t => fmtDT(new Date(t).toISOString());
  const msAgo = t => ago(new Date(t).toISOString());
  const hashParam = k => new URLSearchParams(location.hash.split("?")[1] || "").get(k);

  /* ==========================================================
     INBOX
     ========================================================== */
  async function inbox(v) {
    const templates = await api("GET", "templates");
    let current = hashParam("phone");
    v.innerHTML = `
      <div class="banner"><b>How it works</b> Replies open WhatsApp with your message ready — you press Send there. Messages customers send you are <u>not</u> received here automatically (that needs the WhatsApp Business API). Use <b>Log reply</b> to paste what they said, so the whole chat stays with the customer.</div>
      <div class="inbox">
        <aside class="card inbox__list"><input type="search" id="iq" placeholder="Search customer, phone…"><ul class="plain" id="ilist"><li><small>Loading…</small></li></ul></aside>
        <section class="card inbox__chat" id="ichat"><p class="empty">Pick a customer on the left.</p></section>
      </div>`;
    const loadList = async q => {
      const rows = await api("GET", "inbox?q=" + encodeURIComponent(q || ""));
      $("ilist").innerHTML = rows.length ? rows.map(c => `<li class="ipick ${c.phone === current ? "on" : ""}" data-ph="${esc(c.phone)}"><div><b>${esc(c.name)}</b><br><small class="mono">${esc(c.phone)} · ${esc(c.district)}</small></div>
        <div class="r">${c.msgs ? `<span class="badge b-Loyal">${c.msgs}</span><br><small>${ago(c.lastMsg)}</small>` : segBadge(c.segment)}</div></li>`).join("") : '<li><small>No customers yet</small></li>';
      qsa(".ipick", v).forEach(li => (li.onclick = () => { current = li.dataset.ph; qsa(".ipick", v).forEach(x => x.classList.toggle("on", x === li)); openChat(); }));
    };
    async function openChat() {
      const box = $("ichat");
      box.innerHTML = '<div class="skel"></div><div class="skel"></div>';
      let c, msgs;
      try { [c, msgs] = await Promise.all([api("GET", "customers/" + encodeURIComponent(current)), api("GET", "messages/" + encodeURIComponent(current))]); }
      catch (e) { box.innerHTML = `<p class="errbox">${esc(e.message)}</p>`; return; }
      const aov = c.orders ? Math.round(c.spent / c.orders) : 0;
      box.innerHTML = `
        <div class="row" style="justify-content:space-between"><div><b style="font-size:15px">${esc(c.name)}</b> ${segBadge(c.segment)}${c.blocked ? ' <span class="badge b-blocked">blocked</span>' : ""}<br>
          <small class="mono">${esc(c.phone)} · ${esc(c.district)} · lifetime ${tk(c.spent)} · ${c.orders} orders · avg ${tk(aov)}</small></div>
          <button class="btn btn--ghost btn--sm" id="iprof">Customer profile</button></div>
        <div class="msgs" id="imsgs">${msgs.length ? msgs.map(m => `<div class="msg ${m.dir}">${esc(m.text)}<small>${esc(m.channel)} · ${fmtDT(m.at)} · ${m.dir === "in" ? "customer (logged)" : "you"}</small></div>`).join("") : '<p class="empty">No messages logged yet.</p>'}</div>
        <div class="row" style="margin:.6rem 0 .4rem"><small>Recent orders:</small>${c.orderList.slice(0, 4).map(o => `<button class="oid" data-order="${esc(o.id)}">${esc(o.id)}</button>${badge(o.status)}`).join(" ")}</div>
        <div class="two"><div><label for="itpl">Template</label><select id="itpl"><option value="">— write your own —</option>${templates.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></div>
          <div><label for="ich">Channel</label><select id="ich"><option value="whatsapp">WhatsApp</option><option value="messenger">Messenger</option><option value="sms">SMS</option><option value="phone">Phone call</option></select></div></div>
        <label for="itext">Message</label><textarea id="itext" placeholder="Type a message, or paste the customer's reply to log it"></textarea>
        <p class="err" id="ierr"></p>
        <div class="actions"><button class="btn btn--wa" id="isend">Send via WhatsApp</button><button class="btn btn--ghost" id="icopy">Copy & log as sent</button><button class="btn" id="ilog">Log reply from customer</button></div>`;
      const m = $("imsgs"); m.scrollTop = m.scrollHeight;
      $("iprof").onclick = () => T.openCustomer(c.phone);
      qsa("[data-order]", box).forEach(b => (b.onclick = () => T.openOrder(b.dataset.order)));
      $("itpl").onchange = async e => { if (!e.target.value) return; try { $("itext").value = (await api("POST", "templates/render", { templateId: Number(e.target.value), phone: c.phone })).text; } catch (err) { fail(err); } };
      const log = async dir => {
        const text = $("itext").value.trim();
        if (!text) { $("ierr").textContent = "Write a message first."; return false; }
        $("ierr").textContent = "";
        await api("POST", "messages/" + encodeURIComponent(c.phone), { text, dir, channel: $("ich").value });
        return text;
      };
      $("isend").onclick = async () => {
        const text = $("itext").value.trim(); if (!text) { $("ierr").textContent = "Write a message first."; return; }
        window.open(waLink(c.phone, text), "_blank", "noopener");
        try { $("ich").value = "whatsapp"; await log("out"); toast("Opened WhatsApp and logged the message"); openChat(); loadList($("iq").value); } catch (e) { fail(e); }
      };
      $("icopy").onclick = async () => { try { const t = await log("out"); if (!t) return; await navigator.clipboard?.writeText(t).catch(() => {}); toast("Copied and logged"); openChat(); } catch (e) { fail(e); } };
      $("ilog").onclick = async () => { try { if (!(await log("in"))) return; toast("Reply logged"); openChat(); loadList($("iq").value); } catch (e) { fail(e); } };
    }
    let t; $("iq").oninput = e => { clearTimeout(t); t = setTimeout(() => loadList(e.target.value), 200); };
    await loadList("");
    if (current) openChat();
  }

  /* ==========================================================
     CANVAS — templates + audience builder
     ========================================================== */
  const aud = { seg: "", district: "", tag: "", minSpent: "", inactiveDays: "", tpl: "" };
  async function canvas(v) {
    const templates = await api("GET", "templates");
    v.innerHTML = `
      <p class="sub">Message templates and an audience builder for campaigns. Placeholders: {name} {order} {total} {district} — filled from each customer's latest order.</p>
      <div class="row"><h3 style="font-size:13px">Templates</h3><span class="spacer"></span><button class="btn btn--primary" id="cv-new">+ New template</button></div>
      <div class="tplgrid">${templates.map(t => `<div class="card"><div class="row" style="margin-bottom:.4rem"><b>${esc(t.name)}</b><span class="badge b-src">${esc(t.channel)}</span></div>
        <p class="tplbody">${esc(t.body)}</p><div class="actions"><button class="btn btn--sm" data-edit="${t.id}">Edit</button><button class="btn btn--danger btn--sm" data-del="${t.id}">Delete</button></div></div>`).join("") || '<p class="empty">No templates</p>'}</div>
      <div class="card" style="margin-top:1rem"><h3>Audience builder</h3><span class="cap">Who should get a message?</span>
        <div class="row" style="margin-top:.7rem">
          <select id="au-seg"><option value="">Any segment</option>${SEGS.map(s => `<option ${s === aud.seg ? "selected" : ""}>${s}</option>`).join("")}</select>
          <select id="au-dist"><option value="">Any district</option>${DISTRICTS.map(d => `<option ${d === aud.district ? "selected" : ""}>${d}</option>`).join("")}</select>
          <input id="au-tag" placeholder="Tag (e.g. VIP)" value="${esc(aud.tag)}" style="max-width:150px">
          <input id="au-min" type="number" min="0" placeholder="Min spend ৳" value="${esc(aud.minSpent)}" style="max-width:140px">
          <input id="au-idle" type="number" min="0" placeholder="Days idle ≥" value="${esc(aud.inactiveDays)}" style="max-width:130px">
          <select id="au-tpl"><option value="">Message: choose template</option>${templates.map(t => `<option value="${t.id}" ${String(t.id) === aud.tpl ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
          <span class="spacer"></span><button class="btn btn--ghost" id="au-csv">Export CSV</button>
        </div>
        <div id="au-out"></div></div>`;
    qsa("[data-edit]", v).forEach(b => (b.onclick = () => tplDialog(templates.find(t => t.id == b.dataset.edit), v)));
    qsa("[data-del]", v).forEach(b => (b.onclick = async () => { if (!(await confirmBox("Delete this template?", "Delete"))) return; try { await api("DELETE", "templates/" + b.dataset.del); canvas(v); } catch (e) { fail(e); } }));
    $("cv-new").onclick = () => tplDialog(null, v);
    const query = () => new URLSearchParams(Object.entries({ seg: aud.seg, district: aud.district, tag: aud.tag, minSpent: aud.minSpent, inactiveDays: aud.inactiveDays }).filter(([, x]) => x)).toString();
    const run = async () => {
      const d = await api("GET", "audience?" + query());
      $("au-out").innerHTML = `<p class="sub" style="margin-top:.6rem"><b>${d.total}</b> customers match${d.total > d.rows.length ? ` (showing ${d.rows.length})` : ""}. Blocked customers are left out.</p>
        <div class="tablewrap"><table><thead><tr><th>Customer</th><th>Phone</th><th>District</th><th>Segment</th><th class="r">Orders</th><th class="r">Spent</th><th class="r">Days idle</th><th></th></tr></thead><tbody>
        ${d.rows.map(c => `<tr><td><b>${esc(c.name)}</b></td><td class="num">${esc(c.phone)}</td><td>${esc(c.district)}</td><td>${segBadge(c.segment)}</td><td class="r num">${c.orders}</td><td class="r num">${tk(c.spent)}</td><td class="r num">${c.days}</td>
          <td class="r"><button class="btn btn--wa btn--sm" data-wa="${esc(c.phone)}">WhatsApp</button></td></tr>`).join("") || '<tr><td colspan="8" class="empty">Nobody matches</td></tr>'}</tbody></table></div>`;
      qsa("[data-wa]", $("au-out")).forEach(b => (b.onclick = async () => {
        if (!aud.tpl) return toast("Choose a message template first", true);
        const w = window.open("", "_blank");
        try {
          const r = await api("POST", "templates/render", { templateId: Number(aud.tpl), phone: b.dataset.wa });
          if (w) w.location = waLink(b.dataset.wa, r.text);
          await api("POST", "messages/" + encodeURIComponent(b.dataset.wa), { text: r.text, dir: "out", channel: "whatsapp" });
          b.textContent = "Sent ✓"; b.disabled = true;
        } catch (e) { if (w) w.close(); fail(e); }
      }));
    };
    const bind = (id, key, ev = "change") => ($(id)["on" + ev] = e => { aud[key] = e.target.value.trim(); run().catch(fail); });
    bind("au-seg", "seg"); bind("au-dist", "district"); bind("au-tag", "tag"); bind("au-min", "minSpent"); bind("au-idle", "inactiveDays");
    $("au-tpl").onchange = e => (aud.tpl = e.target.value);
    $("au-csv").onclick = () => (location.href = "/api/admin/audience.csv?" + query());
    await run();
  }
  function tplDialog(t, v) {
    openDialog(t ? "Edit template" : "New template", `
      <div class="two"><div><label for="tp-n">Name</label><input id="tp-n" value="${esc(t?.name || "")}" placeholder="e.g. Eid offer"></div>
        <div><label for="tp-c">Channel</label><select id="tp-c">${["whatsapp", "messenger", "sms"].map(c => `<option ${c === t?.channel ? "selected" : ""}>${c}</option>`).join("")}</select></div></div>
      <label for="tp-b">Message</label><textarea id="tp-b" style="min-height:120px" placeholder="Salam {name}! …">${esc(t?.body || "")}</textarea>
      <p class="hint">Placeholders: {name} = first name · {order} = latest order number · {total} = its total · {district}</p><p class="err" id="tp-err"></p>`,
      `<button class="btn btn--ghost" data-close>Cancel</button><button class="btn btn--primary" id="tp-save">Save</button>`);
    $("tp-save").onclick = async () => {
      try { await api(t ? "PUT" : "POST", t ? "templates/" + t.id : "templates", { name: $("tp-n").value, channel: $("tp-c").value, body: $("tp-b").value }); dlg.close(); toast("Template saved"); canvas(v); }
      catch (e) { $("tp-err").textContent = e.message; }
    };
  }

  /* ==========================================================
     DOCUMENTS
     ========================================================== */
  const DTYPES = ["Invoice", "Shipping Label", "RMA Slip", "Supplier PO"];
  const dst = { type: "", status: "", q: "", page: 1 };
  async function documents(v) {
    const d = await api("GET", `documents?type=${encodeURIComponent(dst.type)}&status=${dst.status}&q=${encodeURIComponent(dst.q)}&page=${dst.page}`);
    v.innerHTML = `
      <div class="kpis">
        <div class="kpi"><span class="cap">Invoices</span><b>${d.stats.invoices}</b></div>
        <div class="kpi"><span class="cap">Shipping labels</span><b>${d.stats.labels}</b></div>
        <div class="kpi"><span class="cap">Open returns (RMA)</span><b class="${d.stats.pendingRma ? "c-amber" : ""}">${d.stats.pendingRma}</b><small>status Pending</small></div>
        <div class="kpi"><span class="cap">Supplier POs</span><b>${d.stats.pos}</b><small>${tk(d.stats.poValue)} not yet signed</small></div>
      </div>
      <div class="pills"><button class="pill" data-ty="">All</button>${DTYPES.map(t => `<button class="pill" data-ty="${t}">${t}</button>`).join("")}</div>
      <div class="row"><input type="search" id="dq" placeholder="Document, order, name…" value="${esc(dst.q)}">
        <select id="dst"><option value="">Any status</option>${["Pending", "Sent", "Signed"].map(s => `<option ${s === dst.status ? "selected" : ""}>${s}</option>`).join("")}</select>
        <span class="spacer"></span><button class="btn btn--primary" id="dnew">+ New document</button></div>
      <div class="tablewrap"><table><thead><tr><th>Document</th><th>Type</th><th>For</th><th>Recipient</th><th>Created</th><th>Status</th><th></th></tr></thead><tbody>
        ${d.rows.map(x => `<tr><td class="mono"><b>${esc(x.id)}</b><br><small>${esc(x.type === "Supplier PO" ? x.data.poNo || "" : "")}</small></td><td>${esc(x.type)}</td>
          <td>${x.type === "Supplier PO" ? esc(x.ref) : `<button class="oid" data-order="${esc(x.ref)}">${esc(x.ref)}</button>`}${x.type === "RMA Slip" && x.data.reason ? `<br><small>${esc(x.data.reason)}</small>` : ""}</td>
          <td>${esc(x.recipient)}</td><td class="num">${fmtDate(x.created_at)}</td>
          <td><select class="dstat" data-id="${esc(x.id)}" style="width:auto">${["Pending", "Sent", "Signed"].map(s => `<option ${s === x.status ? "selected" : ""}>${s}</option>`).join("")}</select></td>
          <td class="r"><div class="actions" style="justify-content:flex-end"><button class="btn btn--sm" data-view="${esc(x.id)}">Preview</button><button class="btn btn--ghost btn--sm" data-print="${esc(x.id)}">Print / PDF</button><button class="btn btn--danger btn--sm" data-del="${esc(x.id)}">✕</button></div></td></tr>`).join("")
          || '<tr><td colspan="7" class="empty">No documents yet. Invoices, labels and return slips are made when you print them from an order.</td></tr>'}
      </tbody></table></div>
      <div class="pager"><button class="btn btn--ghost btn--sm" id="dprev" ${d.page <= 1 ? "disabled" : ""}>← Prev</button>Page ${d.page} of ${d.pages} · ${d.total} documents<button class="btn btn--ghost btn--sm" id="dnext" ${d.page >= d.pages ? "disabled" : ""}>Next →</button></div>`;
    qsa("[data-ty]", v).forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.ty === dst.type)); b.onclick = () => { dst.type = b.dataset.ty; dst.page = 1; documents(v); }; });
    $("dst").onchange = e => { dst.status = e.target.value; dst.page = 1; documents(v); };
    let t; $("dq").oninput = e => { clearTimeout(t); t = setTimeout(() => { dst.q = e.target.value.trim(); dst.page = 1; documents(v).then(() => { $("dq").focus(); $("dq").setSelectionRange(99, 99); }); }, 300); };
    $("dprev").onclick = () => { dst.page--; documents(v); };
    $("dnext").onclick = () => { dst.page++; documents(v); };
    $("dnew").onclick = () => newDocDialog(v);
    qsa("[data-order]", v).forEach(b => (b.onclick = () => T.openOrder(b.dataset.order)));
    qsa(".dstat", v).forEach(s => (s.onchange = async () => { try { await api("PUT", "documents/" + encodeURIComponent(s.dataset.id), { status: s.value }); toast(s.dataset.id + " → " + s.value); } catch (e) { fail(e); } }));
    qsa("[data-view]", v).forEach(b => (b.onclick = () => previewDoc(b.dataset.view)));
    qsa("[data-print]", v).forEach(b => (b.onclick = () => printDoc(b.dataset.print)));
    qsa("[data-del]", v).forEach(b => (b.onclick = async () => { if (!(await confirmBox(`Delete document <b>${esc(b.dataset.del)}</b>? The order itself is not changed.`, "Delete"))) return; try { await api("DELETE", "documents/" + encodeURIComponent(b.dataset.del)); documents(v); } catch (e) { fail(e); } }));
  }
  async function previewDoc(id) {
    try {
      const d = await api("GET", "documents/" + encodeURIComponent(id));
      openDialog(esc(d.id) + " · " + esc(d.type), `<iframe class="docframe" title="Document preview"></iframe>`, `<button class="btn btn--ghost" data-close>Close</button><button class="btn btn--primary" id="dv-print">Print / Save as PDF</button>`, true);
      qsa(".docframe", dlg)[0].srcdoc = d.html;
      $("dv-print").onclick = () => printDoc(id);
    } catch (e) { fail(e); }
  }
  async function printDoc(id) {
    const w = window.open("", "_blank"); if (!w) return toast("Allow pop-ups for this site to print", true);
    try { const d = await api("GET", "documents/" + encodeURIComponent(id)); w.document.write(d.html); w.document.close(); w.focus(); setTimeout(() => w.print(), 300); } catch (e) { w.close(); fail(e); }
  }
  function newDocDialog(v) {
    const row = () => `<div class="itemrow" style="grid-template-columns:1fr 80px 110px 32px"><input class="po-n" placeholder="Item"><input class="po-q" type="number" min="1" placeholder="Qty"><input class="po-c" type="number" min="0" placeholder="Unit cost ৳"><button type="button" class="btn btn--ghost btn--sm po-x">✕</button></div>`;
    openDialog("New document", `
      <label for="nd-t">Type</label><select id="nd-t">${DTYPES.map(t => `<option>${t}</option>`).join("")}</select>
      <div id="nd-order"><label for="nd-o">Order number</label><input id="nd-o" placeholder="TZ261222-1234">
        <div id="nd-rma" hidden><label for="nd-r">Return reason</label><input id="nd-r" placeholder="e.g. Wrong size"><p class="hint">To also mark the order returned and put stock back, use <b>Initiate return</b> on the order instead.</p></div></div>
      <div id="nd-po" hidden>
        <div class="three"><div><label for="po-s">Supplier</label><input id="po-s" placeholder="e.g. Rahim Karigar"></div><div><label for="po-p">Supplier phone</label><input id="po-p"></div><div><label for="po-d">Needed by</label><input id="po-d" type="date"></div></div>
        <label>Items</label><div id="po-items">${row()}</div><button type="button" class="btn btn--ghost btn--sm" id="po-add">+ Add item</button>
        <label for="po-note">Note</label><input id="po-note" placeholder="optional"><p class="live" id="po-total"></p></div>
      <p class="err" id="nd-err"></p>`,
      `<button class="btn btn--ghost" data-close>Cancel</button><button class="btn btn--primary" id="nd-save">Create & preview</button>`, true);
    const sync = () => { const t = $("nd-t").value; $("nd-po").hidden = t !== "Supplier PO"; $("nd-order").hidden = t === "Supplier PO"; $("nd-rma").hidden = t !== "RMA Slip"; };
    const total = () => { let s = 0; qsa("#po-items .itemrow").forEach(r => (s += (Number(r.querySelector(".po-q").value) || 0) * (Number(r.querySelector(".po-c").value) || 0))); $("po-total").innerHTML = "Total <b>" + tk(s) + "</b>"; };
    const wire = () => qsa("#po-items .itemrow").forEach(r => { qsa("input", r).forEach(i => (i.oninput = total)); r.querySelector(".po-x").onclick = () => { if (qsa("#po-items .itemrow").length > 1) { r.remove(); total(); } }; });
    $("nd-t").onchange = sync; $("po-add").onclick = () => { $("po-items").insertAdjacentHTML("beforeend", row()); wire(); }; wire(); sync(); total();
    $("nd-save").onclick = async () => {
      $("nd-err").textContent = "";
      const type = $("nd-t").value;
      const body = type === "Supplier PO"
        ? { type, supplier: $("po-s").value, supplierPhone: $("po-p").value, due: $("po-d").value, note: $("po-note").value,
            items: qsa("#po-items .itemrow").map(r => ({ name: r.querySelector(".po-n").value, qty: Number(r.querySelector(".po-q").value), unitCost: Number(r.querySelector(".po-c").value) })).filter(i => i.name || i.qty) }
        : { type, orderId: $("nd-o").value.trim(), reason: $("nd-r").value };
      try { const d = await api("POST", "documents", body); toast(d.id + " created"); documents(v); previewDoc(d.id); } catch (e) { $("nd-err").textContent = e.message; }
    };
  }

  /* ==========================================================
     VISITORS
     ========================================================== */
  const vst = { days: 30, type: "", bot: "", device: "", q: "", page: 1 };
  const lvl = { human: "b-delivered", suspicious: "b-At-Risk", bot: "b-cancelled" };
  async function visitors(v) {
    const qs = () => new URLSearchParams(Object.entries(vst).filter(([, x]) => x !== "")).toString();
    const draw = async silent => {
      const d = await api("GET", "visitors?" + qs());
      if (!v.isConnected) return;
      const s = d.summary;
      const meter = (title, rows) => `<div class="card"><h3>${title}</h3>${rows.length ? `<ul class="plain hbar">${rows.map(r => `<li><div class="l"><span>${esc(r.name)}</span><b class="num">${r.n}</b></div><div class="meter"><i style="width:${Math.round(r.n / Math.max(1, s.visitors) * 100)}%"></i></div></li>`).join("")}</ul>` : '<p class="empty">—</p>'}</div>`;
      const html = `
        <p class="sub">Every website visitor in the last ${d.days} day(s) · refreshes every 15 seconds · bots are scored 0–100 (60+ = likely bot)</p>
        <div class="kpis">
          <div class="kpi"><span class="cap">Visitors</span><b>${s.visitors}</b><small><span class="c-mint">●</span> ${s.liveNow} live now</small></div>
          <div class="kpi"><span class="cap">New</span><b>${s.newVisitors}</b></div><div class="kpi"><span class="cap">Returning</span><b class="c-teal">${s.returning}</b></div>
          <div class="kpi"><span class="cap">Page views</span><b>${s.pageviews}</b></div>
          <div class="kpi"><span class="cap">Suspicious</span><b class="c-amber">${s.suspicious}</b></div><div class="kpi"><span class="cap">Bots</span><b class="c-danger">${s.bots}</b></div>
        </div>
        <div class="cols cols--4">${meter("Countries", d.countries)}${meter("Devices", d.devices)}${meter("Browsers", d.browsers)}${meter("Systems", d.systems)}</div>
        <div class="row">
          <select id="vd">${[[1, "Today"], [7, "7 days"], [30, "30 days"], [90, "90 days"]].map(([k, l]) => `<option value="${k}" ${k == vst.days ? "selected" : ""}>${l}</option>`).join("")}</select>
          <div class="seg">${[["", "All"], ["new", "New"], ["returning", "Returning"]].map(([k, l]) => `<button data-vt="${k}" aria-pressed="${k === vst.type}">${l}</button>`).join("")}</div>
          <select id="vb"><option value="">Humans + bots</option>${["human", "suspicious", "bot"].map(k => `<option value="${k}" ${k === vst.bot ? "selected" : ""}>${k}</option>`).join("")}</select>
          <select id="vdev"><option value="">Any device</option>${["mobile", "desktop", "tablet", "bot"].map(k => `<option value="${k}" ${k === vst.device ? "selected" : ""}>${k}</option>`).join("")}</select>
          <input type="search" id="vq" placeholder="IP, city, browser, ID…" value="${esc(vst.q)}">
          <span class="spacer"></span><button class="btn btn--ghost" id="vcsv">Export CSV</button></div>
        <div class="tablewrap"><table><thead><tr><th>Visitor</th><th>Last seen</th><th>First seen</th><th class="r">Visits</th><th class="r">Pages</th><th>Place</th><th>Device</th><th>Bot score</th></tr></thead><tbody>
          ${d.rows.map(r => `<tr class="click" data-vid="${esc(r.id)}"><td><span class="mono">${esc(r.id.slice(0, 10))}…</span>${r.customer ? `<br><small class="c-teal">${esc(r.customer.name)}</small>` : ""}<br>${r.visits > 1 ? '<span class="badge b-Loyal">returning</span>' : '<span class="badge b-src">new</span>'}</td>
            <td class="num"><small>${msAgo(r.last_seen)}</small></td><td class="num"><small>${msDT(r.first_seen)}</small></td><td class="r num">${r.visits}</td><td class="r num">${r.pageviews}</td>
            <td>${esc(r.city || "…")}${r.country ? `<br><small>${esc(r.country)}</small>` : ""}<br><small class="mono">${esc(r.ip || "")}</small></td>
            <td>${esc(r.device || "")}<br><small>${esc(r.browser || "")} · ${esc(r.os || "")}</small></td>
            <td><span class="badge ${lvl[r.bot_level]}">${r.bot_score} · ${r.bot_level}</span>${r.top_reason ? `<br><small>${esc(r.top_reason)}</small>` : ""}</td></tr>`).join("") || '<tr><td colspan="8" class="empty">No visitors yet. They appear here as soon as someone opens the website.</td></tr>'}
        </tbody></table></div>
        <div class="pager"><button class="btn btn--ghost btn--sm" id="vprev" ${d.page <= 1 ? "disabled" : ""}>← Prev</button>Page ${d.page} of ${d.pages} · ${d.total} visitors<button class="btn btn--ghost btn--sm" id="vnext" ${d.page >= d.pages ? "disabled" : ""}>Next →</button></div>`;
      const focus = document.activeElement?.id;
      v.innerHTML = html;
      if (focus === "vq") { $("vq").focus(); $("vq").setSelectionRange(99, 99); }
      $("vd").onchange = e => { vst.days = Number(e.target.value); vst.page = 1; draw(); };
      qsa("[data-vt]", v).forEach(b => (b.onclick = () => { vst.type = b.dataset.vt; vst.page = 1; draw(); }));
      $("vb").onchange = e => { vst.bot = e.target.value; vst.page = 1; draw(); };
      $("vdev").onchange = e => { vst.device = e.target.value; vst.page = 1; draw(); };
      let t; $("vq").oninput = e => { clearTimeout(t); t = setTimeout(() => { vst.q = e.target.value.trim(); vst.page = 1; draw(); }, 300); };
      $("vcsv").onclick = () => (location.href = "/api/admin/visitors.csv?" + qs());
      $("vprev").onclick = () => { vst.page--; draw(); }; $("vnext").onclick = () => { vst.page++; draw(); };
      qsa("[data-vid]", v).forEach(tr => (tr.onclick = () => openVisitor(tr.dataset.vid, draw)));
    };
    await draw();
    const timer = setInterval(() => { if (!dlg.open && document.visibilityState === "visible") draw(true).catch(() => {}); }, 15000);
    window.TZA_LEAVE = () => clearInterval(timer);
  }
  async function openVisitor(id, redraw) {
    let x; try { x = await api("GET", "visitors/" + encodeURIComponent(id)); } catch (e) { return fail(e); }
    const visits = {};
    for (const p of x.pages) (visits[p.visit_no] = visits[p.visit_no] || []).push(p);
    openDialog(`Visitor <span class="mono c-teal">${esc(x.id.slice(0, 14))}…</span> <span class="badge ${lvl[x.bot_level]}">${x.bot_score} · ${x.bot_level}</span>`, `
      <div class="kpis"><div class="kpi"><span class="cap">Visits</span><b>${x.visit_count}</b><small>${x.visit_count > 1 ? "returning" : "new"}</small></div><div class="kpi"><span class="cap">Pages</span><b>${x.pageviews}</b></div>
        <div class="kpi"><span class="cap">First seen</span><b style="font-size:13px">${msDT(x.first_seen)}</b></div><div class="kpi"><span class="cap">Last seen</span><b style="font-size:13px">${msAgo(x.last_seen)}</b></div></div>
      <div class="split"><div>
        <div class="box"><h3>Pages (newest first)</h3>${Object.keys(visits).sort((a, b) => b - a).map(k => `<p class="cap" style="margin:.6rem 0 .2rem">Visit ${k}</p><ul class="tl">${visits[k].map(p => `<li><time>${msDT(p.ts)}</time><span><span class="mono" style="font-size:11px">${esc(p.path)}</span>${p.referrer ? `<br><small>from ${esc(p.referrer)}</small>` : ""}</span></li>`).join("")}</ul>`).join("") || "<p class='empty'>No pages</p>"}</div>
        ${x.events.length ? `<div class="box"><h3>Actions</h3><ul class="tl">${x.events.map(e => `<li><time>${msDT(e.ts)}</time><span>${e.type === "cart" ? "Added to bag" : "Opened checkout"}${e.product_id ? " · product #" + e.product_id : ""}</span></li>`).join("")}</ul></div>` : ""}
      </div><div>
        ${x.orders.length ? `<div class="box"><h3>Orders from this visitor</h3><ul class="plain">${x.orders.map(o => `<li><button class="oid" data-order="${esc(o.id)}">${esc(o.id)}</button><span>${esc(o.name)}</span><b class="num">${tk(o.total)}</b></li>`).join("")}</ul></div>` : ""}
        <div class="box"><h3>Bot score — why</h3>${x.bot_reasons.length ? `<ul class="plain">${x.bot_reasons.map(r => `<li><span>${esc(r.text)}</span><b class="num c-amber">+${r.points}</b></li>`).join("")}</ul>` : '<p class="c-mint" style="margin:0">Looks like a real person.</p>'}</div>
        <div class="box"><h3>Place & network</h3><dl class="kv"><dt>IP</dt><dd class="mono">${esc(x.ip)}</dd><dt>Place</dt><dd>${esc([x.city, x.region, x.country].filter(Boolean).join(", ") || "looking up…")}</dd>
          <dt>Network</dt><dd>${esc(x.isp || "—")}${x.hosting ? ' <span class="badge b-cancelled">data centre</span>' : ""}${x.proxy ? ' <span class="badge b-At-Risk">VPN/proxy</span>' : ""}</dd>
          <dt>Other IPs</dt><dd class="mono" style="font-size:11px">${esc(x.ips.filter(i => i !== x.ip).join(", ") || "—")}</dd></dl></div>
        <div class="box"><h3>Device</h3><dl class="kv"><dt>Type</dt><dd>${esc(x.device_type)}</dd><dt>Browser</dt><dd>${esc(x.browser)}</dd><dt>System</dt><dd>${esc(x.os)}</dd>
          <dt>Screen</dt><dd>${esc(x.screen || "—")}</dd><dt>Language</dt><dd>${esc(x.language || "—")}</dd><dt>Time zone</dt><dd>${esc(x.timezone || "—")}</dd>
          <dt>Came from</dt><dd>${esc(x.referrer || "direct")}</dd><dt>Used mouse/touch</dt><dd>${x.interacted ? "yes" : "no"}</dd></dl>
          <p class="hint mono" style="word-break:break-all">${esc(x.user_agent || "")}</p></div>
      </div></div>`,
      `<button class="btn btn--danger" id="vdel">Delete this visitor's data</button><span class="spacer"></span><button class="btn btn--ghost" data-close>Close</button>`, true);
    qsa("[data-order]", dlg).forEach(b => (b.onclick = () => T.openOrder(b.dataset.order)));
    $("vdel").onclick = async () => {
      if (!(await confirmBox("Delete everything stored about this visitor (pages, device, IP)? Their orders stay.", "Delete"))) return;
      try { await api("DELETE", "visitors/" + encodeURIComponent(x.id)); dlg.close(); toast("Visitor data deleted"); redraw && redraw(); } catch (e) { fail(e); }
    };
  }

  /* ==========================================================
     ANALYTICS
     ========================================================== */
  const ast = { days: 30, sources: [] };
  const SRC = ["website", "whatsapp", "facebook", "instagram", "phone", "shop"];
  async function analytics(v) {
    const d = await api("GET", `analytics?days=${ast.days}&sources=${ast.sources.join(",")}`);
    const heat = p => p == null ? '<td class="r c-mut">—</td>' : `<td class="r num heat" style="--h:${p / 100}">${p}%</td>`;
    const maxW = Math.max(1, ...d.attribution.map(r => d.groups.reduce((s, g) => s + r[g], 0)));
    const rfmTotal = d.rfm.reduce((s, r) => s + r.value, 0) || 1;
    let acc = 0; const ring = d.rfm.map((r, i) => { const a = acc; acc += r.value / rfmTotal * 100; return `${CHART[i % CHART.length]} ${a}% ${acc}%`; }).join(",");
    const f0 = d.funnel[0].n || 1;
    const sk = d.skus.slice(0, 15), maxV = Math.max(1, ...sk.map(s => s.volume));
    v.innerHTML = `
      <div class="row">
        <div class="seg">${[7, 30, 90].map(k => `<button data-ad="${k}" aria-pressed="${k === ast.days}">${k} days</button>`).join("")}</div>
        <span class="cap">Channels</span>${SRC.map(s => `<label class="check"><input type="checkbox" data-src="${s}" ${!ast.sources.length || ast.sources.includes(s) ? "checked" : ""}> ${s.toUpperCase()}</label>`).join("")}
      </div>
      <div class="kpis">
        <div class="kpi"><span class="cap">Revenue (${d.days} days)</span><b>${tk(d.totals.revenue)}</b><small>${d.totals.orders} orders</small></div>
        ${d.groups.map((g, i) => `<div class="kpi"><span class="cap">${esc(g)}</span><b style="color:${CHART[i]}">${tk(d.bySource[g] || 0)}</b></div>`).join("")}
        <div class="kpi"><span class="cap">Live on the website</span><b class="c-mint">${d.liveNow}</b><small>last 5 minutes</small></div>
      </div>
      <div class="cols">
        <div class="card"><h3>Visitor funnel</h3><span class="cap">Real visitors (bots left out) · ${d.days} days</span>
          <ul class="plain funnel">${d.funnel.map((s, i) => `<li><div class="l"><span>${esc(s.step)}</span><b class="num">${s.n} <small>${i ? Math.round(s.n / f0 * 100) + "%" : ""}</small></b></div><div class="meter"><i style="width:${Math.max(1, s.n / f0 * 100)}%"></i></div>
            ${i ? `<small class="c-mut">${d.funnel[i - 1].n ? Math.round(s.n / d.funnel[i - 1].n * 100) : 0}% of the step before</small>` : ""}</li>`).join("")}</ul></div>
        <div class="card"><h3>Revenue by channel per week</h3><span class="cap">Where orders came from</span>
          <div class="bars bars--stack">${d.attribution.map(r => `<div title="${esc(r.from)}">${d.groups.map((g, i) => r[g] ? `<i style="height:${Math.round(r[g] / maxW * 130)}px;background:${CHART[i]}" title="${esc(g)}: ${tk(r[g])}"></i>` : "").join("")}${esc(r.from)}</div>`).join("")}</div>
          <ul class="plain legend legend--row">${d.groups.map((g, i) => `<li><i style="background:${CHART[i]}"></i><span>${esc(g)}</span></li>`).join("")}</ul></div>
      </div>
      <div class="cols">
        <div class="card"><h3>Cohort retention</h3><span class="cap">Customers by month of first order · % who ordered again within</span>
          <div class="tablewrap" style="border:0"><table style="min-width:360px"><thead><tr><th>First order</th><th class="r">Customers</th><th class="r">30 days</th><th class="r">60 days</th><th class="r">90 days</th></tr></thead><tbody>
          ${d.cohort.map(c => `<tr><td class="num">${esc(c.cohort)}</td><td class="r num">${c.customers}</td>${heat(c.d30)}${heat(c.d60)}${heat(c.d90)}</tr>`).join("") || '<tr><td colspan="5" class="empty">No orders yet</td></tr>'}</tbody></table></div>
          <p class="hint">— means the cohort is too young to tell yet.</p></div>
        <div class="card"><h3>Customer segments (RFM)</h3><span class="cap">All customers</span>
          ${d.rfm.length ? `<div class="donut"><div class="donut__ring" data-label="${rfmTotal}" style="background:conic-gradient(${ring})"></div>
          <ul class="plain legend">${d.rfm.map((r, i) => `<li><i style="background:${CHART[i % CHART.length]}"></i><span>${esc(r.name)}</span><b class="num">${r.value}</b></li>`).join("")}</ul></div>` : '<p class="empty">No customers yet</p>'}</div>
      </div>
      <div class="cols">
        <div class="card"><h3>District sales</h3><span class="cap">Growth against the ${d.days} days before</span>
          <ul class="plain">${d.districts.map(x => `<li><span>${esc(x.name)} <small>${x.orders} orders</small></span><span class="num">${tk(x.revenue)} ${x.growth == null ? '<small class="c-mut">new</small>' : `<small class="${x.growth >= 0 ? "c-mint" : "c-danger"}">${x.growth >= 0 ? "▲" : "▼"} ${Math.abs(x.growth)}%</small>`}</span></li>`).join("") || '<li class="empty">No sales</li>'}</ul></div>
        <div class="card"><h3>Volume vs margin</h3><span class="cap">Pieces sold and profit margin per product</span>
          <ul class="plain">${sk.map(s => `<li style="display:block"><div class="l" style="display:flex;justify-content:space-between"><span>${esc(s.name)} <small>${esc(s.cat)}</small></span>
            <span class="num">${s.volume} pcs · ${s.margin == null ? '<small class="c-amber">no cost</small>' : `<b class="${s.margin >= 40 ? "c-mint" : "c-amber"}">${s.margin}%</b>`}</span></div><div class="meter"><i style="width:${s.volume / maxV * 100}%"></i></div></li>`).join("") || '<li class="empty">No sales</li>'}</ul></div>
      </div>
      <div class="cols">
        <div class="card"><h3>Most viewed products</h3><span class="cap">Product page views · added to bag</span>
          <ul class="plain">${d.mostViewed.map(p => `<li><span>${esc(p.name)}</span><span class="num">${p.views} views · ${p.carts} to bag <small>${p.views ? Math.round(p.carts / p.views * 100) : 0}%</small></span></li>`).join("") || '<li class="empty">No product views yet</li>'}</ul></div>
        <div class="card"><h3>Live activity</h3><span class="cap">Last 30 minutes</span>
          <ul class="tl">${d.live.map(e => `<li><time>${msAgo(e.ts)}</time><span>${e.kind === "view" ? `<span class="mono" style="font-size:11px">${esc(e.path)}</span>` : e.kind === "cart" ? `<b class="c-mint">Added to bag</b> ${esc(e.title || "")}` : "<b class='c-amber'>Opened checkout</b>"}<br><small>${esc(e.city || "…")} · ${esc(e.device_type || "")}</small></span></li>`).join("") || "<li><small>Nobody on the website right now</small></li>"}</ul></div>
      </div>`;
    qsa("[data-ad]", v).forEach(b => (b.onclick = () => { ast.days = Number(b.dataset.ad); analytics(v); }));
    qsa("[data-src]", v).forEach(c => (c.onchange = () => {
      const on = qsa("[data-src]", v).filter(x => x.checked).map(x => x.dataset.src);
      ast.sources = on.length === SRC.length || !on.length ? [] : on; analytics(v);
    }));
  }

  window.TZA_SCREENS = { inbox, canvas, documents, visitors, analytics };
})();
