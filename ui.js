/* VQ Shop Manager — UI (ui.js). Requires store.js (VQStore). */
const store = VQStore.createStore(localStorage);
let tab = "dashboard";
let cart = [];

const TABS = [
  ["dashboard", "📊 Dashboard"], ["billing", "🧾 Billing"], ["inventory", "📦 Inventory"],
  ["purchases", "🚚 Purchases"], ["suppliers", "🤝 Suppliers"], ["reports", "📈 Reports"],
  ["ledger", "📒 Stock Ledger"], ["settings", "⚙️ Settings"]
];

/* ---------- helpers ---------- */
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function money(n) { const c = store.getSettings().currency || "₹"; return c + " " + (+n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fmtDate(ts) { return new Date(ts).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }); }
function fmtDay(ts) { return new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); }
function dayBounds(offsetDays) {
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (offsetDays || 0));
  return [d.getTime(), d.getTime() + 864e5];
}
function monthBounds() { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return [d.getTime(), Date.now() + 1]; }
function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
}
function openModal(html) {
  document.getElementById("modal-root").innerHTML =
    '<div class="modal" onclick="if(event.target===this)closeModal()"><div class="box">' + html + "</div></div>";
}
function closeModal() { document.getElementById("modal-root").innerHTML = ""; }
function val(id) { const el = document.getElementById(id); return el ? el.value.trim() : ""; }

/* ---------- shell ---------- */
function renderTabs() {
  document.getElementById("tabs").innerHTML = TABS.map(([k, label]) =>
    '<button class="' + (k === tab ? "active" : "") + '" onclick="go(\'' + k + '\')">' + label + "</button>").join("");
}
function go(k) { tab = k; if (k !== "billing") cart = []; renderTabs(); render(); }
function refreshHeader() {
  const s = store.getSettings();
  document.getElementById("hdr-shop").textContent = s.shopName + (s.gstin ? " · GSTIN " + s.gstin : "");
  const low = store.lowStock();
  document.getElementById("hdr-lowstock").innerHTML = low.length
    ? '<span class="badge" onclick="go(\'dashboard\')">⚠ ' + low.length + " low-stock</span>"
    : '<span class="badge ok">✓ stock ok</span>';
}
function render() {
  refreshHeader();
  const el = document.getElementById("app");
  ({ dashboard: rDashboard, billing: rBilling, inventory: rInventory, purchases: rPurchases,
     suppliers: rSuppliers, reports: rReports, ledger: rLedger, settings: rSettings })[tab](el);
}

/* ---------- dashboard ---------- */
function rDashboard(el) {
  const [t0, t1] = dayBounds(0), [m0, m1] = monthBounds();
  const td = store.summary(t0, t1), mo = store.summary(m0, m1);
  const low = store.lowStock();
  const val = store.stockValuation().reduce((a, v) => a + v.value, 0);
  const recent = store.bills().slice(0, 8);
  const [w0] = dayBounds(-6);
  const week = store.salesByDay(w0, t1);

  el.innerHTML =
    '<div class="cards">' +
    card("Today's Sales", money(td.revenue), td.bills + " bills") +
    card("Today's Profit", money(td.grossProfit), "sales − COGS (excl. GST)") +
    card("This Month", money(mo.revenue), mo.bills + " bills · profit " + money(mo.grossProfit)) +
    card("Outstanding (udhaar)", money(mo.outstanding), mo.outstanding > 0 ? "credit not yet paid" : "nothing pending", mo.outstanding > 0 ? "warn" : "") +
    card("Stock Value (cost)", money(val), store.products().length + " products") +
    card("Low Stock Items", String(low.length), low.length ? "needs reorder" : "all fine", low.length ? "alert" : "") +
    "</div>" +

    '<div class="panel' + (low.length ? ' alert' : '') + '"><h3>⚠ Low-stock alerts</h3>' +
    (low.length ? '<table><tr><th>Product</th><th>SKU</th><th class="num">In stock</th><th class="num">Reorder at</th><th></th></tr>' +
      low.map(l => "<tr><td><b>" + esc(l.product.name) + "</b></td><td>" + esc(l.product.sku || "—") + "</td>" +
        '<td class="num danger-text"><b>' + l.stock + "</b></td>" +
        '<td class="num">' + l.product.minStock + "</td>" +
        '<td><button class="btn sm ghost" onclick="go(\'purchases\')">Restock</button></td></tr>').join("") + "</table>"
      : '<p class="muted">No items below reorder level. 🎉</p>') + "</div>" +

    '<div class="panel"><h3>Last 7 days</h3><table><tr><th>Date</th><th class="num">Bills</th><th class="num">Sales</th><th class="num">Profit</th></tr>' +
    week.map(w => "<tr><td>" + w.date + '</td><td class="num">' + w.bills + '</td><td class="num">' + money(w.revenue) +
      '</td><td class="num">' + money(w.profit) + "</td></tr>").join("") + "</table></div>" +

    '<div class="panel"><h3>Recent bills</h3><table><tr><th>Bill</th><th>Time</th><th>Customer</th><th>Payment</th><th class="num">Total</th><th></th></tr>' +
    recent.map(b => "<tr><td><b>" + b.no + "</b></td><td>" + fmtDate(b.ts) + "</td><td>" + esc(b.customer) +
      "</td><td>" + b.payment.toUpperCase() + '</td><td class="num">' + money(b.total) + "</td>" +
      '<td><button class="btn sm ghost" onclick="printBill(\'' + b.id + '\')">🖨 Receipt</button></td></tr>').join("") + "</table></div>";
}
function card(lbl, v, sub, cls) {
  return '<div class="card ' + (cls || "") + '"><div class="lbl">' + lbl + '</div><div class="val">' + v + '</div><div class="sub">' + sub + "</div></div>";
}

/* ---------- billing ---------- */
function rBilling(el) {
  el.innerHTML =
    '<div class="panel"><h3>🧾 Quick Sale <span class="small muted">— type name/SKU or scan barcode, Enter to add</span></h3>' +
    '<div class="searchwrap"><input id="b-search" placeholder="Search product… (e.g. rice, MILK1L)" autocomplete="off" oninput="billSuggest()" onkeydown="if(event.key===\'Enter\')billEnter()"><div id="b-suggest" class="suggest hidden"></div></div></div>' +
    '<div class="panel"><h3>Cart</h3><div id="cart-wrap">' + cartHtml() + "</div></div>" +
    '<div id="bill-panel">' + billPanelHtml() + "</div>";
  setTimeout(() => document.getElementById("b-search").focus(), 50);
}
function billPanelHtml() {
  const cust = document.getElementById("b-cust") ? val("b-cust") : "";
  const disc = document.getElementById("b-disc") ? val("b-disc") : "0";
  const pay = document.getElementById("b-pay") ? val("b-pay") : "cash";
  const totals = billTotals();
  const payOpts = [["cash", "💵 Cash"], ["upi", "📱 UPI"], ["credit", "📒 Credit (udhaar)"]]
    .map(([v, l]) => "<option value='" + v + "'" + (pay === v ? " selected" : "") + ">" + l + "</option>").join("");
  return '<div class="panel"><h3>Bill details</h3><div class="formgrid">' +
    '<div><label>Customer name</label><input id="b-cust" placeholder="Walk-in" value="' + esc(cust) + '"></div>' +
    '<div><label>Bill discount %</label><input id="b-disc" type="number" min="0" max="100" value="' + esc(disc) + '" oninput="renderCartOnly()"></div>' +
    '<div><label>Payment</label><select id="b-pay">' + payOpts + "</select></div>" +
    "</div>" +
    '<div class="row" style="margin-top:14px"><div class="spacer"></div>' +
    '<div style="text-align:right"><div class="small muted">Total payable</div><div style="font-size:28px;font-weight:800">' + money(totals.total) + "</div></div>" +
    '<button class="btn green" style="padding:14px 28px;font-size:16px" onclick="saveBill()">💾 Save & Print Bill</button></div></div>';
}
function billSuggest() {
  const q = val("b-search").toLowerCase(), box = document.getElementById("b-suggest");
  if (q.length < 1) { box.classList.add("hidden"); return; }
  const stocks = store.stockAll();
  const hits = store.products().filter(p =>
    p.name.toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q)).slice(0, 8);
  if (!hits.length) { box.classList.add("hidden"); return; }
  box.innerHTML = hits.map(p => '<div onclick="billAdd(\'' + p.id + '\')">' + esc(p.name) +
    ' <span class="muted small">' + esc(p.sku || "") + " · " + money(p.price) + '</span><span class="stk">stock ' + (stocks[p.id] || 0) + "</span></div>").join("");
  box.classList.remove("hidden");
}
function billEnter() {
  const q = val("b-search").toLowerCase();
  const exact = store.products().find(p => (p.sku || "").toLowerCase() === q);
  if (exact) { billAdd(exact.id); return; }
  const hits = store.products().filter(p => p.name.toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q));
  if (hits.length === 1) billAdd(hits[0].id);
  else if (hits.length > 1) billSuggest();
  else toast("No product found for “" + val("b-search") + "”");
}
function billAdd(pid) {
  const p = store.products().find(x => x.id === pid); if (!p) return;
  const have = store.stockOf(pid);
  const inCart = cart.find(c => c.productId === pid);
  if ((inCart ? inCart.qty : 0) + 1 > have) { toast("Only " + have + " in stock for " + p.name); return; }
  if (inCart) inCart.qty++;
  else cart.push({ productId: pid, qty: 1, price: p.price, discPct: 0, taxPct: p.taxPct });
  document.getElementById("b-search").value = "";
  document.getElementById("b-suggest").classList.add("hidden");
  renderCartOnly(); document.getElementById("b-search").focus();
}
function billTotals() {
  const lines = cart.map(c => ({ price: c.price, qty: c.qty, discPct: c.discPct, taxPct: c.taxPct }));
  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const lineDisc = lines.reduce((a, l) => a + l.price * l.qty * l.discPct / 100, 0);
  const net = lines.reduce((a, l) => a + l.price * l.qty * (1 - l.discPct / 100), 0);
  const bd = Math.min(100, Math.max(0, +val("b-disc") || 0));
  const billDisc = net * bd / 100;
  const tax = lines.reduce((a, l) => a + l.price * l.qty * (1 - l.discPct / 100) * l.taxPct / 100, 0) * (1 - bd / 100);
  return { subtotal, lineDisc, billDisc, bd, tax, total: net - billDisc + tax };
}
function cartHtml() {
  if (!cart.length) return '<p class="muted">Cart is empty — search above to add items.</p>';
  const stocks = store.stockAll();
  let h = '<table><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Disc %</th><th class="num">Tax %</th><th class="num">Amount</th><th></th></tr>';
  cart.forEach((c, i) => {
    const p = store.products().find(x => x.id === c.productId);
    const amt = c.price * c.qty * (1 - c.discPct / 100);
    h += "<tr><td><b>" + esc(p.name) + '</b><div class="small muted">stock ' + (stocks[p.id] || 0) + "</div></td>" +
      '<td class="num"><button class="btn sm ghost" onclick="cartQty(' + i + ",-1)\">−</button> " + c.qty +
      ' <button class="btn sm ghost" onclick="cartQty(' + i + ",1)\">+</button></td>" +
      '<td class="num"><input type="number" min="0" step="0.01" value="' + c.price + '" style="width:90px" onchange="cartSet(' + i + ",'price',this.value)\"></td>" +
      '<td class="num"><input type="number" min="0" max="100" step="1" value="' + c.discPct + '" style="width:64px" onchange="cartSet(' + i + ",'discPct',this.value)\"></td>" +
      '<td class="num">' + c.taxPct + '%</td><td class="num"><b>' + money(amt) + "</b></td>" +
      '<td><button class="btn sm red" onclick="cartDel(' + i + ')">✕</button></td></tr>';
  });
  const t = billTotals();
  h += "</table>" +
    '<div class="row" style="margin-top:10px"><div class="spacer"></div><div class="small">' +
    "Subtotal " + money(t.subtotal) + " · Discount " + money(t.lineDisc + t.billDisc) +
    " · GST " + money(t.tax) + ' · <b style="font-size:16px">Total ' + money(t.total) + "</b></div></div>";
  return h;
}
function renderCartOnly() {
  const w = document.getElementById("cart-wrap"); if (w) w.innerHTML = cartHtml();
  const bp = document.getElementById("bill-panel"); if (bp) bp.innerHTML = billPanelHtml();
}
function cartQty(i, d) {
  const c = cart[i]; const have = store.stockOf(c.productId);
  if (d > 0 && c.qty + 1 > have) { toast("Only " + have + " in stock"); return; }
  c.qty += d; if (c.qty <= 0) cart.splice(i, 1);
  renderCartOnly();
}
function cartSet(i, k, v) { cart[i][k] = Math.max(0, +v || 0); renderCartOnly(); }
function cartDel(i) { cart.splice(i, 1); renderCartOnly(); }
function saveBill() {
  if (!cart.length) { toast("Cart is empty"); return; }
  try {
    const b = store.createBill({
      customer: val("b-cust") || "Walk-in",
      payment: val("b-pay"),
      billDiscPct: +val("b-disc") || 0,
      lines: cart.map(c => ({ productId: c.productId, qty: c.qty, price: c.price, discPct: c.discPct, taxPct: c.taxPct }))
    });
    cart = [];
    toast("Bill " + b.no + " saved · profit " + money(b.grossProfit));
    printBill(b.id);
    render();
  } catch (e) { toast("⚠ " + e.message); }
}

/* ---------- receipt printing (browser print = PDF) ---------- */
function receiptHtml(b) {
  const s = store.getSettings();
  let h = '<div class="receipt"><h2>' + esc(s.shopName) + "</h2>";
  if (s.gstin) h += '<div class="c">GSTIN: ' + esc(s.gstin) + "</div>";
  if (s.phone) h += '<div class="c">Ph: ' + esc(s.phone) + "</div>";
  h += "<hr><div>Bill: <b>" + b.no + "</b> · " + fmtDate(b.ts) + "<br>Customer: " + esc(b.customer) +
    " · " + b.payment.toUpperCase() + "</div><hr>";
  h += '<table style="width:100%"><tr><th>Item</th><th style="text-align:right">Qty</th><th style="text-align:right">Amt</th></tr>';
  for (const l of b.lines) {
    const amt = l.price * l.qty * (1 - l.discPct / 100);
    h += "<tr><td>" + esc(l.productName) + (l.discPct ? " (-" + l.discPct + "%)" : "") +
      "<br><span style='font-size:10px'>" + money(l.price) + " × " + l.qty + "</span></td>" +
      '<td style="text-align:right">' + l.qty + '</td><td style="text-align:right">' + money(amt) + "</td></tr>";
  }
  h += "</table><hr>";
  h += "<div>Subtotal: " + money(b.subtotal) + "<br>";
  if (b.lineDisc) h += "Item discount: −" + money(b.lineDisc) + "<br>";
  if (b.billDisc) h += "Bill discount (" + b.billDiscPct + "%): −" + money(b.billDisc) + "<br>";
  h += "GST: " + money(b.tax) + "<br><b>TOTAL: " + money(b.total) + "</b></div><hr>";
  h += '<div class="c">Thank you! Visit again 🙏</div></div>';
  return h;
}
function printBill(billId) {
  const b = store.bills().find(x => x.id === billId); if (!b) return;
  document.getElementById("print-area").innerHTML = receiptHtml(b);
  window.print();
}

/* ---------- inventory ---------- */
function rInventory(el) {
  const stocks = store.stockAll();
  const rows = store.products().map(p => {
    const st = stocks[p.id] || 0, low = p.minStock > 0 && st <= p.minStock;
    return "<tr" + (low ? ' style="background:#fef2f2"' : "") + "><td><b>" + esc(p.name) + "</b><div class='small muted'>" + esc(p.category) + "</div></td>" +
      "<td>" + esc(p.sku || "—") + '</td><td class="num">' + (low ? '<b class="danger-text">' + st + " ⚠</b>" : st) + " " + esc(p.unit) + "</td>" +
      '<td class="num">' + p.minStock + '</td><td class="num">' + money(p.cost) + '</td><td class="num">' + money(p.price) + "</td>" +
      '<td class="num">' + p.taxPct + '%</td><td class="num">' + money(store.avgCost(p.id)) + "</td>" +
      '<td><div class="row">' +
      '<button class="btn sm ghost" onclick="adjustModal(\'' + p.id + '\')">Adjust</button>' +
      '<button class="btn sm ghost" onclick="labelsModal(\'' + p.id + '\')">🏷 Labels</button>' +
      '<button class="btn sm ghost" onclick="productModal(\'' + p.id + '\')">Edit</button>' +
      '<button class="btn sm red" onclick="delProduct(\'' + p.id + '\')">Del</button>' +
      "</div></td></tr>";
  }).join("");
  el.innerHTML =
    '<div class="panel"><div class="row"><h3 style="margin:0">📦 Products <span class="small muted">(' + store.products().length + ")</span></h3><div class='spacer'></div>" +
    '<button class="btn" onclick="productModal()">+ Add Product</button></div></div>' +
    '<div class="panel" style="overflow-x:auto"><table><tr><th>Product</th><th>SKU</th><th class="num">Stock</th><th class="num">Reorder</th>' +
    '<th class="num">Cost</th><th class="num">Price</th><th class="num">GST%</th><th class="num">Avg cost</th><th>Actions</th></tr>' +
    (rows || '<tr><td colspan="9" class="muted">No products yet — add your first product above.</td></tr>') + "</table></div>";
}
function productModal(pid) {
  const p = pid ? store.products().find(x => x.id === pid) : null;
  openModal("<h3>" + (p ? "Edit product" : "Add product") + "</h3><div class='formgrid'>" +
    fld("p-name", "Name *", p ? p.name : "") + fld("p-sku", "SKU / Barcode", p ? p.sku : "") +
    fld("p-cat", "Category", p ? p.category : "General") + fld("p-unit", "Unit", p ? p.unit : "pcs") +
    fld("p-cost", "Cost price ₹", p ? p.cost : "", "number") + fld("p-price", "Selling price ₹", p ? p.price : "", "number") +
    fld("p-tax", "GST %", p ? p.taxPct : "18", "number") + fld("p-min", "Reorder level (min stock)", p ? p.minStock : "0", "number") +
    "</div><div class='row' style='margin-top:14px'><button class='btn' onclick=\"saveProduct('" + (pid || "") + "')\">Save</button>" +
    "<button class='btn ghost' onclick='closeModal()'>Cancel</button></div>" +
    "<p class='small muted'>Opening stock: record it via Purchases → New Purchase (keeps the ledger honest).</p>");
  function fld(id, l, v, t) { return "<div><label>" + l + "</label><input id='" + id + "' type='" + (t || "text") + "' value=\"" + esc(v) + "\"></div>"; }
}
function saveProduct(pid) {
  const d = { name: val("p-name"), sku: val("p-sku"), category: val("p-cat"), unit: val("p-unit"),
    cost: +val("p-cost") || 0, price: +val("p-price") || 0, taxPct: +val("p-tax") || 0, minStock: +val("p-min") || 0 };
  try {
    if (pid) store.updateProduct(pid, d); else store.addProduct(d);
    closeModal(); render(); toast("Product saved");
  } catch (e) { toast("⚠ " + e.message); }
}
function delProduct(pid) {
  if (!confirm("Delete this product? Only allowed if it has no stock movements.")) return;
  try { store.deleteProduct(pid); render(); toast("Deleted"); } catch (e) { toast("⚠ " + e.message); }
}
function adjustModal(pid) {
  const p = store.products().find(x => x.id === pid);
  const st = store.stockOf(pid);
  openModal("<h3>Adjust stock — " + esc(p.name) + "</h3>" +
    "<p>Current stock: <b>" + st + " " + esc(p.unit) + "</b> (from ledger)</p>" +
    "<div class='formgrid'><div><label>New counted quantity *</label><input id='a-qty' type='number' min='0' value='" + st + "'></div>" +
    "<div><label>Reason *</label><select id='a-reason'><option value=''>— select —</option><option>damage</option><option>loss/theft</option><option>expired</option><option>return to supplier</option><option>customer return</option><option>count correction</option><option>other</option></select></div></div>" +
    "<div style='margin-top:10px'><label>Note</label><input id='a-note' placeholder='optional detail'></div>" +
    "<div class='row' style='margin-top:14px'><button class='btn' onclick=\"doAdjust('" + pid + "')\">Record adjustment</button>" +
    "<button class='btn ghost' onclick='closeModal()'>Cancel</button></div>" +
    "<p class='small muted'>Adjustments are always written to the stock ledger with the reason — never silent edits.</p>");
}
function doAdjust(pid) {
  try {
    const ns = store.adjustStock(pid, +val("a-qty"), val("a-reason"), val("a-note"));
    closeModal(); render(); toast("Stock adjusted → " + ns);
  } catch (e) { toast("⚠ " + e.message); }
}
function labelsModal(pid) {
  const p = store.products().find(x => x.id === pid);
  openModal("<h3>🏷 Barcode labels — " + esc(p.name) + "</h3>" +
    "<div class='formgrid'><div><label>Number of labels</label><input id='l-n' type='number' min='1' value='12'></div></div>" +
    "<div class='row' style='margin-top:14px'><button class='btn' onclick=\"printLabels('" + pid + "')\">🖨 Print labels</button>" +
    "<button class='btn ghost' onclick='closeModal()'>Cancel</button></div>" +
    "<p class='small muted'>Tip: USB barcode scanners act as a keyboard — scan a label in the Billing search box to add it instantly.</p>");
}
function printLabels(pid) {
  const p = store.products().find(x => x.id === pid);
  const n = Math.max(1, Math.min(200, +val("l-n") || 12));
  let h = '<div class="labels">';
  for (let i = 0; i < n; i++)
    h += '<div class="label"><div class="nm">' + esc(p.name) + '</div><div class="pr">' + money(p.price) + '</div><div class="sku">*' + esc(p.sku || p.id) + '*</div></div>';
  h += "</div>";
  document.getElementById("print-area").innerHTML = h;
  closeModal(); window.print();
}

/* ---------- purchases ---------- */
let poLines = [];
function rPurchases(el) {
  const sups = store.suppliers();
  el.innerHTML =
    '<div class="panel"><h3>🚚 New Purchase <span class="small muted">— stock increases, ledger updated</span></h3>' +
    '<div class="formgrid"><div><label>Supplier *</label><select id="po-sup">' +
    sups.map(s => "<option value='" + s.id + "'>" + esc(s.name) + "</option>").join("") + "</select></div>" +
    '<div><label>Note</label><input id="po-note" placeholder="invoice no. etc"></div></div>' +
    '<div class="row" style="margin:12px 0"><div><label>Product</label><select id="po-prod" style="min-width:220px">' +
    store.products().map(p => "<option value='" + p.id + "'>" + esc(p.name) + " (stock " + store.stockOf(p.id) + ")</option>").join("") +
    '</select></div><div><label>Qty</label><input id="po-qty" type="number" min="1" value="10" style="width:90px"></div>' +
    '<div><label>Unit cost ₹</label><input id="po-cost" type="number" min="0" step="0.01" style="width:110px"></div>' +
    '<div><button class="btn ghost" onclick="poAddLine()">+ Add line</button></div></div>' +
    '<div id="po-lines">' + poLinesHtml() + "</div>" +
    '<div class="row" style="margin-top:12px"><div class="spacer"></div><button class="btn green" onclick="savePurchase()">💾 Record Purchase</button></div></div>' +
    '<div class="panel"><h3>Purchase history</h3><table><tr><th>No</th><th>Date</th><th>Supplier</th><th>Items</th><th class="num">Total</th></tr>' +
    store.purchases().slice(0, 30).map(po =>
      "<tr><td><b>" + po.no + "</b></td><td>" + fmtDate(po.ts) + "</td><td>" + esc(po.supplierName) + "</td>" +
      "<td>" + po.lines.map(l => esc(l.productName) + " × " + l.qty).join(", ") + '</td><td class="num">' + money(po.total) + "</td></tr>"
    ).join("") + "</table></div>";
  const first = store.products()[0];
  if (first && !val("po-cost")) document.getElementById("po-cost").value = first.cost;
}
function poAddLine() {
  const pid = val("po-prod"), p = store.products().find(x => x.id === pid);
  if (!p) { toast("Add a product first"); return; }
  const qty = +val("po-qty"), cost = +val("po-cost");
  if (!(qty > 0)) { toast("Qty must be > 0"); return; }
  poLines.push({ productId: pid, qty, unitCost: cost });
  document.getElementById("po-lines").innerHTML = poLinesHtml();
}
function poLinesHtml() {
  if (!poLines.length) return '<p class="muted small">No lines yet.</p>';
  const t = poLines.reduce((a, l) => a + l.qty * l.unitCost, 0);
  return "<table><tr><th>Product</th><th class='num'>Qty</th><th class='num'>Unit cost</th><th class='num'>Amount</th><th></th></tr>" +
    poLines.map((l, i) => { const p = store.products().find(x => x.id === l.productId);
      return "<tr><td>" + esc(p.name) + '</td><td class="num">' + l.qty + '</td><td class="num">' + money(l.unitCost) +
        '</td><td class="num">' + money(l.qty * l.unitCost) + '</td><td><button class="btn sm red" onclick="poLines.splice(' + i + ",1);document.getElementById('po-lines').innerHTML=poLinesHtml()\">✕</button></td></tr>";
    }).join("") + "<tr><td colspan='3' style='text-align:right'><b>Total</b></td><td class='num'><b>" + money(t) + "</b></td><td></td></tr></table>";
}
function savePurchase() {
  if (!store.suppliers().length) { toast("Add a supplier first (Suppliers tab)"); return; }
  if (!poLines.length) { toast("Add at least one line"); return; }
  try {
    const po = store.recordPurchase({ supplierId: val("po-sup"), note: val("po-note"), lines: poLines });
    poLines = []; render(); toast("Purchase " + po.no + " recorded · " + money(po.total));
  } catch (e) { toast("⚠ " + e.message); }
}

/* ---------- suppliers ---------- */
function rSuppliers(el) {
  el.innerHTML =
    '<div class="panel"><div class="row"><h3 style="margin:0">🤝 Suppliers <span class="small muted">(' + store.suppliers().length + ")</span></h3><div class='spacer'></div>" +
    '<button class="btn" onclick="supplierModal()">+ Add Supplier</button></div></div>' +
    '<div class="panel"><table><tr><th>Name</th><th>Phone</th><th>Items supplied</th><th>Actions</th></tr>' +
    store.suppliers().map(s => {
      const items = store.supplierItems(s.id);
      return "<tr><td><b>" + esc(s.name) + "</b></td><td>" + esc(s.phone || "—") + "</td>" +
        "<td>" + (items.length ? items.map(esc).join(", ") : '<span class="muted">—</span>') + "</td>" +
        '<td><div class="row"><button class="btn sm ghost" onclick="supplierModal(\'' + s.id + '\')">Edit</button>' +
        '<button class="btn sm red" onclick="delSupplier(\'' + s.id + '\')">Del</button></div></td></tr>';
    }).join("") + "</table></div>";
}
function supplierModal(sid) {
  const s = sid ? store.suppliers().find(x => x.id === sid) : null;
  openModal("<h3>" + (s ? "Edit supplier" : "Add supplier") + "</h3><div class='formgrid'>" +
    "<div><label>Name *</label><input id='s-name' value=\"" + esc(s ? s.name : "") + "\"></div>" +
    "<div><label>Phone</label><input id='s-phone' value=\"" + esc(s ? s.phone : "") + "\"></div></div>" +
    "<div style='margin-top:10px'><label>Note</label><input id='s-note' value=\"" + esc(s ? s.note : "") + "\"></div>" +
    "<div class='row' style='margin-top:14px'><button class='btn' onclick=\"saveSupplier('" + (sid || "") + "')\">Save</button>" +
    "<button class='btn ghost' onclick='closeModal()'>Cancel</button></div>");
}
function saveSupplier(sid) {
  const d = { name: val("s-name"), phone: val("s-phone"), note: val("s-note") };
  try {
    if (sid) store.updateSupplier(sid, d); else store.addSupplier(d);
    closeModal(); render(); toast("Supplier saved");
  } catch (e) { toast("⚠ " + e.message); }
}
function delSupplier(sid) {
  if (!confirm("Delete this supplier?")) return;
  try { store.deleteSupplier(sid); render(); toast("Deleted"); } catch (e) { toast("⚠ " + e.message); }
}

/* ---------- reports ---------- */
let repFrom = null, repTo = null;
function rReports(el) {
  if (!repFrom) { const [m0] = monthBounds(); repFrom = m0; repTo = Date.now() + 1; }
  const s = store.summary(repFrom, repTo);
  const days = store.salesByDay(repFrom, repTo);
  const perf = store.productPerformance(repFrom, repTo);
  const valn = store.stockValuation();
  const valTotal = valn.reduce((a, v) => a + v.value, 0);
  const due = store.bills().filter(b => b.payment === "credit" && !b.paid);

  el.innerHTML =
    '<div class="panel"><h3>📈 Reports</h3><div class="row">' +
    rangeBtn("Today", () => { const [a, b] = dayBounds(0); repFrom = a; repTo = b; }) +
    rangeBtn("Yesterday", () => { const [a, b] = dayBounds(-1); repFrom = a; repTo = b; }) +
    rangeBtn("This month", () => { const [a] = monthBounds(); repFrom = a; repTo = Date.now() + 1; }) +
    rangeBtn("Last 30 days", () => { repFrom = Date.now() - 30 * 864e5; repTo = Date.now() + 1; }) +
    '<span class="small muted">Showing: ' + fmtDay(repFrom) + " → " + fmtDay(repTo) + "</span></div></div>" +

    '<div class="cards">' +
    card("Sales", money(s.revenue), s.bills + " bills") +
    card("Purchases", money(s.purchases), "stock bought") +
    card("Gross profit", money(s.grossProfit), "sales − COGS (excl. GST)") +
    card("GST collected", money(s.tax), "on sales") +
    card("Outstanding", money(s.outstanding), due.length + " unpaid credit bills", s.outstanding > 0 ? "warn" : "") +
    "</div>" +

    '<div class="panel"><h3>Sales by day</h3><table><tr><th>Date</th><th class="num">Bills</th><th class="num">Sales</th><th class="num">Profit</th></tr>' +
    (days.map(w => "<tr><td>" + w.date + '</td><td class="num">' + w.bills + '</td><td class="num">' + money(w.revenue) + '</td><td class="num">' + money(w.profit) + "</td></tr>").join("") || '<tr><td colspan="4" class="muted">No sales in range.</td></tr>') + "</table></div>" +

    '<div class="panel"><h3>Best sellers</h3><table><tr><th>#</th><th>Product</th><th class="num">Qty sold</th><th class="num">Revenue</th></tr>' +
    (perf.slice(0, 10).map((p, i) => "<tr><td>" + (i + 1) + "</td><td>" + esc(p.productName) + '</td><td class="num">' + p.qty + '</td><td class="num">' + money(p.revenue) + "</td></tr>").join("") || '<tr><td colspan="4" class="muted">—</td></tr>') + "</table>" +
    (perf.length > 1 ? "<h3 style='margin-top:16px'>Slow movers</h3><table><tr><th>Product</th><th class='num'>Qty sold</th></tr>" +
      perf.slice(-5).reverse().map(p => "<tr><td>" + esc(p.productName) + '</td><td class="num">' + p.qty + "</td></tr>").join("") + "</table>" : "") + "</div>" +

    '<div class="panel"><h3>Stock valuation <span class="small muted">(at avg purchase cost · total ' + money(valTotal) + ")</span></h3>" +
    '<table><tr><th>Product</th><th class="num">Qty</th><th class="num">Avg cost</th><th class="num">Value</th></tr>' +
    valn.map(v => "<tr><td>" + esc(v.product.productName || v.product.name) + '</td><td class="num">' + v.qty + '</td><td class="num">' + money(v.avgCost) + '</td><td class="num">' + money(v.value) + "</td></tr>").join("") + "</table></div>" +

    '<div class="panel"><h3>Outstanding (udhaar)</h3><table><tr><th>Bill</th><th>Date</th><th>Customer</th><th class="num">Amount</th><th></th></tr>' +
    (due.map(b => "<tr><td><b>" + b.no + "</b></td><td>" + fmtDate(b.ts) + "</td><td>" + esc(b.customer) + '</td><td class="num">' + money(b.total) + "</td>" +
      '<td><button class="btn sm green" onclick="paidBill(\'' + b.id + '\')">Mark paid</button></td></tr>').join("") || '<tr><td colspan="5" class="muted">Nothing outstanding. 🎉</td></tr>') + "</table></div>";
}
function rangeBtn(label, fn) { window.__rb = window.__rb || {}; const k = "rb" + Math.random().toString(36).slice(2); window.__rb[k] = fn; return '<button class="btn sm ghost" onclick="window.__rb[\'' + k + "\']();render()\">" + label + "</button>"; }
function paidBill(id) { store.markBillPaid(id); render(); toast("Marked paid"); }

/* ---------- ledger ---------- */
let ledFilter = "all";
function rLedger(el) {
  const all = store.ledger();
  const rows = all.filter(e => ledFilter === "all" || e.type === ledFilter).slice(0, 200);
  el.innerHTML =
    '<div class="panel"><div class="row"><h3 style="margin:0">📒 Stock movement ledger <span class="small muted">(single source of truth · ' + all.length + " entries)</span></h3><div class='spacer'></div>" +
    '<select id="led-f" onchange="ledFilter=this.value;render()" style="width:auto">' +
    ["all", "purchase", "sale", "adjustment"].map(t => "<option value='" + t + "'" + (ledFilter === t ? " selected" : "") + ">" + t + "</option>").join("") +
    "</select></div></div>" +
    '<div class="panel" style="overflow-x:auto"><table><tr><th>Time</th><th>Type</th><th>Product</th><th class="num">Qty Δ</th><th class="num">Unit cost</th><th>Reference</th><th>Reason / Note</th></tr>' +
    rows.map(e => "<tr><td>" + fmtDate(e.ts) + '</td><td><span class="tag ' + e.type + '">' + e.type + "</span></td>" +
      "<td>" + esc(e.productName) + '</td><td class="num"><b class="' + (e.qty < 0 ? "danger-text" : "ok-text") + '">' + (e.qty > 0 ? "+" : "") + e.qty + "</b></td>" +
      '<td class="num">' + money(e.unitCost || 0) + "</td><td class='small'>" + esc(e.refType || "") + " " + esc(e.note || "") + "</td>" +
      "<td>" + esc(e.reason || "") + "</td></tr>").join("") + "</table>" +
    (all.length > 200 ? '<p class="small muted">Showing latest 200 of ' + all.length + ".</p>" : "") + "</div>";
}

/* ---------- settings ---------- */
function rSettings(el) {
  const s = store.getSettings();
  el.innerHTML =
    '<div class="panel"><h3>🏪 Shop details <span class="small muted">(printed on receipts)</span></h3><div class="formgrid">' +
    "<div><label>Shop name</label><input id='set-name' value=\"" + esc(s.shopName) + "\"></div>" +
    "<div><label>GSTIN</label><input id='set-gstin' value=\"" + esc(s.gstin) + "\"></div>" +
    "<div><label>Phone</label><input id='set-phone' value=\"" + esc(s.phone) + "\"></div>" +
    "<div><label>Currency symbol</label><input id='set-cur' value=\"" + esc(s.currency) + "\"></div></div>" +
    "<div style='margin-top:10px'><label>Address</label><input id='set-addr' value=\"" + esc(s.address) + "\"></div>" +
    '<div class="row" style="margin-top:12px"><button class="btn" onclick="saveSettings()">Save</button></div></div>' +

    '<div class="panel"><h3>💾 Backup & data</h3><div class="row">' +
    '<button class="btn ghost" onclick="exportData()">⬇ Export backup (JSON)</button>' +
    '<label class="btn ghost" style="cursor:pointer">⬆ Import backup<input type="file" id="imp-file" accept=".json" style="display:none" onchange="importData(this)"></label>' +
    '<button class="btn ghost" onclick="if(confirm(\'Load demo products, suppliers & sample bills?\')){store.demoData();render();toast(\'Demo data loaded\')}">✨ Load demo data</button>' +
    '<button class="btn red" onclick="if(confirm(\'Delete ALL data? This cannot be undone.\')){store.reset();render();toast(\'All data cleared\')}">🗑 Clear all data</button>' +
    "</div><p class='small muted'>All data lives in this browser's localStorage — works fully offline. Export a backup before clearing browser data.</p></div>" +

    '<div class="panel"><h3>ℹ About</h3><p class="small muted">VQ Shop Manager v1.0 — single-file offline shop management: inventory, quick billing with GST receipts, purchases, suppliers, low-stock alerts, ledger & profit reports. Built by VisionQuantech. $0 infra — no backend, no tracking.</p></div>';
}
function saveSettings() {
  store.saveSettings({ shopName: val("set-name"), gstin: val("set-gstin"), phone: val("set-phone"), address: val("set-addr"), currency: val("set-cur") || "₹" });
  render(); toast("Settings saved");
}
function exportData() {
  const blob = new Blob([store.exportJson()], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "vq-shop-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click(); toast("Backup downloaded");
}
function importData(input) {
  const f = input.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { store.importJson(r.result); render(); toast("Backup imported"); } catch (e) { toast("⚠ " + e.message); } };
  r.readAsText(f);
}

/* ---------- init ---------- */
renderTabs();
render();
