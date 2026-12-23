/* ==========================================================
   TARZ — printable documents (HTML; the browser's Print → Save as PDF makes the PDF)
   ========================================================== */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tk = n => "৳ " + Math.round(Number(n) || 0).toLocaleString("en-IN");
const PAY = { cod: "Cash on delivery", bkash: "bKash", nagad: "Nagad" };
const when = s => new Date(String(s).replace(" ", "T") + "Z").toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" });

const CSS = `body{font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;margin:32px;max-width:780px}
h1{font:700 28px Georgia,serif;letter-spacing:.25em;margin:0}table{width:100%;border-collapse:collapse;margin:18px 0}
th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}th{font-size:11px;text-transform:uppercase;color:#666}.r{text-align:right}.muted{color:#666}
.tot td{border:0;padding:3px 8px}.big td{font-weight:700;font-size:15px;border-top:2px solid #111}.head{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}
.label{border:2px dashed #111;padding:22px;max-width:420px}.label h2{margin:.2em 0;font-size:22px}.box{border:2px solid #111;display:inline-block;padding:4px 10px;margin-top:10px;font:700 20px monospace}
.sign{display:flex;gap:40px;margin-top:60px}.sign div{flex:1;border-top:1px solid #111;padding-top:6px;font-size:11px;color:#666}
.bar{margin:16px 0;padding:10px;background:#f3f3f3}@media print{.noprint{display:none}body{margin:12px}}`;

function shell(title, body) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}
<p class="noprint" style="margin-top:28px"><button onclick="print()">Print / Save as PDF</button></p></body></html>`;
}
function shopHead(shop, right) {
  return `<div class="head"><div><h1>${esc(String(shop.shopName || "Tarz").toUpperCase())}</h1><p class="muted" style="margin:.2em 0 0">${esc(shop.shopTagline || "")}</p>
    <p class="muted" style="margin:.2em 0 0">${[shop.shopAddress, shop.shopPhone, shop.shopEmail].filter(Boolean).map(esc).join(" · ")}</p></div><div style="text-align:right">${right}</div></div>`;
}
const itemsTable = o => `<table><thead><tr><th>Item</th><th>Size</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th></tr></thead><tbody>
  ${o.items.map(i => `<tr><td>${esc(i.name)}</td><td>${esc(i.size)}</td><td class="r">${i.qty}</td><td class="r">${tk(i.price)}</td><td class="r">${tk(i.price * i.qty)}</td></tr>`).join("")}`;

function invoice(o, shop, doc) {
  const c = o.customer;
  return shell("Invoice " + o.id, `${shopHead(shop, `<b style="font-size:18px">INVOICE</b><br>${esc(doc.id)}<br>Order ${esc(o.id)}<br><span class="muted">${when(o.date)}</span>`)}
    <p style="margin-top:20px"><b>Bill to:</b> ${esc(c.name)} · ${esc(c.phone)}<br>${esc(c.address)}, ${esc(c.area)}, ${esc(c.district)}</p>
    ${itemsTable(o)}
    <tr class="tot"><td colspan="4" class="r">Subtotal</td><td class="r">${tk(o.subtotal)}</td></tr>
    ${o.discount ? `<tr class="tot"><td colspan="4" class="r">Discount ${o.code ? "(" + esc(o.code) + ")" : ""}</td><td class="r">−${tk(o.discount)}</td></tr>` : ""}
    <tr class="tot"><td colspan="4" class="r">Delivery</td><td class="r">${o.shipping ? tk(o.shipping) : "Free"}</td></tr>
    <tr class="big"><td colspan="4" class="r">Total</td><td class="r">${tk(o.total)}</td></tr></tbody></table>
    <p>Payment: <b>${esc(PAY[o.payment])}</b>${o.trx ? " · TrxID " + esc(o.trx) : ""}${o.payment === "cod" ? " — please pay the rider on delivery." : ""}</p>
    <p class="muted" style="margin-top:40px">Thank you for shopping with ${esc(shop.shopName || "Tarz")}.</p>`);
}
function label(o, shop) {
  const c = o.customer;
  return shell("Label " + o.id, `<div class="label"><h1>${esc(String(shop.shopName || "Tarz").toUpperCase())}</h1>
    <p class="muted">From: ${[shop.shopPhone, shop.shopAddress].filter(Boolean).map(esc).join(" · ") || esc(shop.shopName || "Tarz")}</p>
    <p class="muted" style="margin-bottom:0">Order ${esc(o.id)} · ${when(o.date)}</p><p class="muted" style="margin:10px 0 0">DELIVER TO</p>
    <h2>${esc(c.name)}</h2><p style="font-size:16px;margin:.2em 0">${esc(c.phone)}</p><p>${esc(c.address)}<br>${esc(c.area)}, <b>${esc(c.district)}</b></p>
    <p>${o.items.map(i => `${esc(i.name)} (${esc(i.size)}) ×${i.qty}`).join("<br>")}</p>
    <div class="box">${o.payment === "cod" ? "COLLECT " + tk(o.total) : "PAID · " + esc(PAY[o.payment])}</div></div>`);
}
function rma(o, shop, doc) {
  const c = o.customer, d = doc.data || {};
  return shell("Return slip " + o.id, `${shopHead(shop, `<b style="font-size:18px">RETURN SLIP (RMA)</b><br>${esc(doc.id)}<br>Order ${esc(o.id)}<br><span class="muted">${when(doc.created_at)}</span>`)}
    <p style="margin-top:20px"><b>Customer:</b> ${esc(c.name)} · ${esc(c.phone)}<br>${esc(c.address)}, ${esc(c.area)}, ${esc(c.district)}</p>
    <div class="bar"><b>Reason:</b> ${esc(d.reason || "—")}${d.resolution ? `<br><b>Resolution:</b> ${esc(d.resolution)}` : ""}</div>
    ${itemsTable(o)}<tr class="big"><td colspan="4" class="r">Order total</td><td class="r">${tk(o.total)}</td></tr></tbody></table>
    <p>Please pack the items with their tags and this slip. We check the items when they arrive.</p>
    <div class="sign"><div>Customer signature</div><div>Received by (${esc(shop.shopName || "Tarz")})</div></div>`);
}
function po(doc, shop) {
  const d = doc.data || {}, total = (d.items || []).reduce((s, i) => s + i.qty * i.unitCost, 0);
  return shell(d.poNo || doc.id, `${shopHead(shop, `<b style="font-size:18px">PURCHASE ORDER</b><br>${esc(d.poNo || doc.id)}<br><span class="muted">${when(doc.created_at)}</span>`)}
    <p style="margin-top:20px"><b>Supplier:</b> ${esc(d.supplier)}${d.supplierPhone ? " · " + esc(d.supplierPhone) : ""}${d.due ? `<br><b>Needed by:</b> ${esc(d.due)}` : ""}</p>
    <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Unit cost</th><th class="r">Amount</th></tr></thead><tbody>
    ${(d.items || []).map(i => `<tr><td>${esc(i.name)}</td><td class="r">${i.qty}</td><td class="r">${tk(i.unitCost)}</td><td class="r">${tk(i.qty * i.unitCost)}</td></tr>`).join("")}
    <tr class="big"><td colspan="3" class="r">Total</td><td class="r">${tk(total)}</td></tr></tbody></table>
    ${d.note ? `<div class="bar">${esc(d.note)}</div>` : ""}
    <div class="sign"><div>Authorised by (${esc(shop.shopName || "Tarz")})</div><div>Supplier</div></div>`);
}
module.exports = { invoice, label, rma, po };
