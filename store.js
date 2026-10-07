/* ============================================================
   VQ Shop Manager — data layer (store.js)
   DOM-free. Single source of truth = the stock-movement ledger.
   Works in browser (localStorage) and Node (injected storage).
   ============================================================ */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.VQStore = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {

  const DB_KEY = "vq_shop_manager_v1";

  function blankDb() {
    return {
      settings: { shopName: "My Shop", gstin: "", phone: "", address: "", currency: "₹" },
      products: [],      // {id,name,sku,category,cost,price,taxPct,unit,minStock,createdAt}
      suppliers: [],     // {id,name,phone,note,createdAt}
      ledger: [],        // {id,ts,type,purchase|sale|adjustment,productId,productName,qty,unitCost,refType,refId,reason,note}
      bills: [],         // {id,no,ts,customer,payment,cash|upi|credit,lines,subtotal,lineDisc,billDiscPct,billDisc,tax,total,cogs,grossProfit,paid}
      purchases: [],     // {id,no,ts,supplierId,lines:[{productId,productName,qty,unitCost}],total,note}
      counters: { bill: 1, purchase: 1, product: 1, supplier: 1, ledger: 1 }
    };
  }

  function pad(n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; }
  function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + "-" + pad(d.getMonth() + 1, 2) + "-" + pad(d.getDate(), 2); }

  function createStore(storage) {
    storage = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!storage) throw new Error("VQStore needs a storage object");

    let db;
    try {
      const raw = storage.getItem(DB_KEY);
      db = raw ? JSON.parse(raw) : blankDb();
      if (!db.counters) db = blankDb();
    } catch (e) { db = blankDb(); }

    function save() { storage.setItem(DB_KEY, JSON.stringify(db)); }
    function next(kind) { return db.counters[kind]++; }

    const findProduct = (id) => db.products.find(p => p.id === id);
    const findSupplier = (id) => db.suppliers.find(s => s.id === id);

    /* ---------- stock: derived ONLY from the ledger ---------- */
    function stockOf(productId) {
      return db.ledger
        .filter(e => e.productId === productId)
        .reduce((s, e) => s + e.qty, 0);
    }
    function stockAll() {
      const m = {};
      for (const e of db.ledger) m[e.productId] = (m[e.productId] || 0) + e.qty;
      return m;
    }
    // weighted average purchase cost of everything ever bought for a product
    function avgCost(productId) {
      const ins = db.ledger.filter(e => e.productId === productId && e.type === "purchase" && e.qty > 0);
      const q = ins.reduce((s, e) => s + e.qty, 0);
      if (q <= 0) {
        const p = findProduct(productId);
        return p ? p.cost : 0;
      }
      return ins.reduce((s, e) => s + e.qty * (e.unitCost || 0), 0) / q;
    }

    function ledgerAdd(entry) {
      entry.id = "L" + next("ledger");
      entry.ts = entry.ts || Date.now();
      db.ledger.push(entry);
      return entry;
    }

    /* ---------- products ---------- */
    function addProduct(d) {
      if (!d || !d.name || !String(d.name).trim()) throw new Error("Product name is required");
      if (d.sku && db.products.some(p => p.sku && p.sku === String(d.sku).trim()))
        throw new Error("SKU already exists: " + d.sku);
      const p = {
        id: "P" + next("product"),
        name: String(d.name).trim(),
        sku: String(d.sku || "").trim(),
        category: String(d.category || "General").trim(),
        cost: Math.max(0, +d.cost || 0),
        price: Math.max(0, +d.price || 0),
        taxPct: Math.max(0, +d.taxPct || 0),
        unit: String(d.unit || "pcs").trim(),
        minStock: Math.max(0, +d.minStock || 0),
        createdAt: Date.now()
      };
      db.products.push(p); save(); return p;
    }
    function updateProduct(id, d) {
      const p = findProduct(id); if (!p) throw new Error("Product not found");
      if (d.sku !== undefined && d.sku !== p.sku &&
          db.products.some(x => x.id !== id && x.sku && x.sku === String(d.sku).trim()))
        throw new Error("SKU already exists: " + d.sku);
      for (const k of ["name", "sku", "category", "unit"]) if (d[k] !== undefined) p[k] = String(d[k]).trim();
      for (const k of ["cost", "price", "taxPct", "minStock"]) if (d[k] !== undefined) p[k] = Math.max(0, +d[k] || 0);
      save(); return p;
    }
    function deleteProduct(id) {
      if (db.ledger.some(e => e.productId === id)) throw new Error("Cannot delete: product has stock movements");
      db.products = db.products.filter(p => p.id !== id); save(); return true;
    }

    /* ---------- suppliers ---------- */
    function addSupplier(d) {
      if (!d || !d.name || !String(d.name).trim()) throw new Error("Supplier name is required");
      const s = { id: "S" + next("supplier"), name: String(d.name).trim(),
                  phone: String(d.phone || "").trim(), note: String(d.note || "").trim(),
                  createdAt: Date.now() };
      db.suppliers.push(s); save(); return s;
    }
    function updateSupplier(id, d) {
      const s = findSupplier(id); if (!s) throw new Error("Supplier not found");
      for (const k of ["name", "phone", "note"]) if (d[k] !== undefined) s[k] = String(d[k]).trim();
      save(); return s;
    }
    function deleteSupplier(id) {
      if (db.purchases.some(p => p.supplierId === id)) throw new Error("Cannot delete: supplier has purchases");
      db.suppliers = db.suppliers.filter(s => s.id !== id); save(); return true;
    }

    /* ---------- purchases (stock IN) ---------- */
    function recordPurchase(d) {
      if (!d || !Array.isArray(d.lines) || !d.lines.length) throw new Error("Purchase needs at least one line");
      const s = findSupplier(d.supplierId); if (!s) throw new Error("Supplier not found");
      const lines = d.lines.map(l => {
        const p = findProduct(l.productId); if (!p) throw new Error("Product not found: " + l.productId);
        const qty = +l.qty; if (!(qty > 0)) throw new Error("Quantity must be > 0 for " + p.name);
        const unitCost = Math.max(0, +l.unitCost);
        return { productId: p.id, productName: p.name, qty, unitCost };
      });
      const no = "PO-" + pad(next("purchase"), 4);
      const ts = d.ts || Date.now();
      const rec = { id: "PO" + ts + Math.floor(Math.random() * 999), no, ts, supplierId: s.id,
                    supplierName: s.name, lines, total: lines.reduce((a, l) => a + l.qty * l.unitCost, 0),
                    note: String(d.note || "") };
      db.purchases.push(rec);
      for (const l of lines) {
        ledgerAdd({ type: "purchase", productId: l.productId, productName: l.productName,
                    qty: l.qty, unitCost: l.unitCost, refType: "purchase", refId: rec.id,
                    note: "Purchase " + no + " from " + s.name, ts });
        const p = findProduct(l.productId);
        p.cost = l.unitCost; // last purchase cost for quick reference
      }
      save(); return rec;
    }

    /* ---------- sales (stock OUT) ---------- */
    function lineNet(l) { return l.price * l.qty * (1 - (l.discPct || 0) / 100); }
    function lineTax(l) { return lineNet(l) * ((l.taxPct || 0) / 100); }

    function createBill(d) {
      if (!d || !Array.isArray(d.lines) || !d.lines.length) throw new Error("Bill needs at least one line");
      const lines = d.lines.map(l => {
        const p = findProduct(l.productId); if (!p) throw new Error("Product not found: " + l.productId);
        const qty = +l.qty; if (!(qty > 0)) throw new Error("Quantity must be > 0 for " + p.name);
        const have = stockOf(p.id);
        if (qty > have) throw new Error("Insufficient stock for " + p.name + " (have " + have + ", need " + qty + ")");
        return { productId: p.id, productName: p.name, sku: p.sku, unit: p.unit,
                 qty, price: +(l.price !== undefined ? l.price : p.price),
                 discPct: Math.min(100, Math.max(0, +l.discPct || 0)),
                 taxPct: +(l.taxPct !== undefined ? l.taxPct : p.taxPct) };
      });
      const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
      const lineDisc = lines.reduce((a, l) => a + l.price * l.qty * (l.discPct / 100), 0);
      const net = lines.reduce((a, l) => a + lineNet(l), 0);
      const billDiscPct = Math.min(100, Math.max(0, +d.billDiscPct || 0));
      const billDisc = net * billDiscPct / 100;
      const tax = lines.reduce((a, l) => a + lineTax(l), 0) * (1 - billDiscPct / 100);
      const total = net - billDisc + tax;
      const ts = d.ts || Date.now();
      const cogs = lines.reduce((a, l) => a + l.qty * avgCost(l.productId), 0);
      const no = "INV-" + pad(next("bill"), 5);
      const payment = ["cash", "upi", "credit"].includes(d.payment) ? d.payment : "cash";
      const bill = {
        id: "B" + ts + Math.floor(Math.random() * 999), no, ts,
        customer: String(d.customer || "Walk-in").trim(), payment,
        lines, subtotal, lineDisc, billDiscPct, billDisc, tax, total,
        cogs, grossProfit: (total - tax) - cogs,
        paid: payment !== "credit"
      };
      db.bills.push(bill);
      for (const l of lines) {
        ledgerAdd({ type: "sale", productId: l.productId, productName: l.productName,
                    qty: -l.qty, unitCost: avgCost(l.productId), refType: "bill", refId: bill.id,
                    note: "Sale " + no + (bill.customer ? " to " + bill.customer : ""), ts });
      }
      save(); return bill;
    }
    function markBillPaid(billId) {
      const b = db.bills.find(x => x.id === billId); if (!b) throw new Error("Bill not found");
      b.paid = true; save(); return b;
    }

    /* ---------- stock adjustments (never silent) ---------- */
    function adjustStock(productId, newQty, reason, note) {
      const p = findProduct(productId); if (!p) throw new Error("Product not found");
      if (!reason || !String(reason).trim()) throw new Error("A reason is required for stock adjustment");
      const nq = +newQty; if (!(nq >= 0)) throw new Error("New quantity must be >= 0");
      const delta = nq - stockOf(productId);
      if (delta === 0) throw new Error("No change: stock is already " + nq);
      ledgerAdd({ type: "adjustment", productId: p.id, productName: p.name, qty: delta,
                  unitCost: avgCost(productId), refType: "adjustment", refId: "",
                  reason: String(reason).trim(), note: String(note || "") });
      save(); return stockOf(productId);
    }

    /* ---------- alerts ---------- */
    function lowStock() {
      const stocks = stockAll();
      return db.products
        .filter(p => p.minStock > 0 && (stocks[p.id] || 0) <= p.minStock)
        .map(p => ({ product: p, stock: stocks[p.id] || 0 }))
        .sort((a, b) => a.stock - b.stock);
    }

    /* ---------- reports ---------- */
    function billsIn(fromTs, toTs) {
      return db.bills.filter(b => b.ts >= fromTs && b.ts < toTs);
    }
    function summary(fromTs, toTs) {
      const bs = billsIn(fromTs, toTs);
      const revenue = bs.reduce((a, b) => a + b.total, 0);
      const tax = bs.reduce((a, b) => a + b.tax, 0);
      const cogs = bs.reduce((a, b) => a + b.cogs, 0);
      const purchasesTotal = db.purchases
        .filter(p => p.ts >= fromTs && p.ts < toTs)
        .reduce((a, p) => a + p.total, 0);
      const outstanding = db.bills.filter(b => b.payment === "credit" && !b.paid)
        .reduce((a, b) => a + b.total, 0);
      return { bills: bs.length, revenue, tax, cogs,
               grossProfit: (revenue - tax) - cogs,
               purchases: purchasesTotal, outstanding,
               netCash: revenue - purchasesTotal };
    }
    function salesByDay(fromTs, toTs) {
      const m = {};
      for (const b of billsIn(fromTs, toTs)) {
        const k = dayKey(b.ts);
        m[k] = m[k] || { date: k, bills: 0, revenue: 0, profit: 0 };
        m[k].bills++; m[k].revenue += b.total; m[k].profit += b.grossProfit;
      }
      return Object.values(m).sort((a, b) => a.date < b.date ? -1 : 1);
    }
    function productPerformance(fromTs, toTs) {
      const m = {};
      for (const b of billsIn(fromTs, toTs)) for (const l of b.lines) {
        m[l.productId] = m[l.productId] || { productId: l.productId, productName: l.productName, qty: 0, revenue: 0 };
        m[l.productId].qty += l.qty; m[l.productId].revenue += lineNet(l);
      }
      return Object.values(m).sort((a, b) => b.qty - a.qty);
    }
    function stockValuation() {
      const stocks = stockAll();
      return db.products.map(p => {
        const q = stocks[p.id] || 0, c = avgCost(p.id);
        return { product: p, qty: q, avgCost: c, value: q * c };
      }).sort((a, b) => b.value - a.value);
    }
    function supplierItems(supplierId) {
      const s = findSupplier(supplierId); if (!s) return [];
      const names = {};
      for (const po of db.purchases.filter(p => p.supplierId === supplierId))
        for (const l of po.lines) names[l.productName] = true;
      return Object.keys(names).sort();
    }

    /* ---------- settings / io ---------- */
    function getSettings() { return Object.assign({}, db.settings); }
    function saveSettings(s) {
      for (const k of ["shopName", "gstin", "phone", "address", "currency"])
        if (s[k] !== undefined) db.settings[k] = String(s[k]);
      save(); return getSettings();
    }
    function exportJson() { return JSON.stringify(db, null, 2); }
    function importJson(json) {
      const d = JSON.parse(json);
      if (!d.products || !d.ledger || !d.bills || !d.counters) throw new Error("Not a valid shop backup file");
      db = d; save(); return true;
    }
    function reset() { db = blankDb(); save(); }

    function demoData() {
      reset();
      const s1 = addSupplier({ name: "Sharma Wholesalers", phone: "+91 98765 43210", note: "Groceries" });
      const s2 = addSupplier({ name: "City Dairy Farm", phone: "+91 98111 22233", note: "Dairy" });
      const rice = addProduct({ name: "Basmati Rice 5kg", sku: "RICE5K", category: "Grocery", cost: 320, price: 399, taxPct: 5, unit: "bag", minStock: 10 });
      const milk = addProduct({ name: "Toned Milk 1L", sku: "MILK1L", category: "Dairy", cost: 52, price: 66, taxPct: 0, unit: "litre", minStock: 20 });
      const soap = addProduct({ name: "Bathing Soap 125g", sku: "SOAP125", category: "Personal Care", cost: 28, price: 42, taxPct: 18, unit: "pcs", minStock: 15 });
      const oil = addProduct({ name: "Mustard Oil 1L", sku: "OIL1L", category: "Grocery", cost: 165, price: 210, taxPct: 5, unit: "bottle", minStock: 12 });
      recordPurchase({ supplierId: s1.id, lines: [
        { productId: rice.id, qty: 50, unitCost: 320 },
        { productId: soap.id, qty: 100, unitCost: 28 },
        { productId: oil.id, qty: 40, unitCost: 165 } ] });
      recordPurchase({ supplierId: s2.id, lines: [ { productId: milk.id, qty: 60, unitCost: 52 } ] });
      const t = Date.now();
      const d1 = t - 2 * 864e5, d2 = t - 864e5;
      createBill({ customer: "Ramesh Gupta", payment: "cash", ts: d1, lines: [
        { productId: rice.id, qty: 2 }, { productId: milk.id, qty: 4 }, { productId: soap.id, qty: 3 } ] });
      createBill({ customer: "Priya Nair", payment: "upi", ts: d2, billDiscPct: 5, lines: [
        { productId: oil.id, qty: 2 }, { productId: soap.id, qty: 5, discPct: 10 } ] });
      createBill({ customer: "Hotel Sunrise", payment: "credit", ts: t - 36e5, lines: [
        { productId: rice.id, qty: 10 }, { productId: oil.id, qty: 8 }, { productId: milk.id, qty: 20 } ] });
      return true;
    }

    return {
      addProduct, updateProduct, deleteProduct, products: () => db.products.slice(),
      addSupplier, updateSupplier, deleteSupplier, suppliers: () => db.suppliers.slice(),
      supplierItems,
      recordPurchase, purchases: () => db.purchases.slice().reverse(),
      createBill, markBillPaid, bills: () => db.bills.slice().reverse(),
      adjustStock, ledger: () => db.ledger.slice().reverse(),
      stockOf, stockAll, avgCost, lowStock,
      summary, salesByDay, productPerformance, stockValuation,
      getSettings, saveSettings, exportJson, importJson, reset, demoData,
      _db: () => db
    };
  }

  return { createStore, DB_KEY };
});
