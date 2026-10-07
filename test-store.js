/* Node test for store.js — covers the required acceptance checks. */
const { createStore } = require("/home/hatch/workspace/biz-software/shop-manager/store.js");

function memStorage() {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (extra ? " :: " + extra : "")); }
}
function approx(a, b, eps) { return Math.abs(a - b) < (eps === undefined ? 0.01 : eps); }

const store = createStore(memStorage());

/* 1. add supplier + products */
const sup = store.addSupplier({ name: "Test Supplier", phone: "+91 90000 11111" });
check("addSupplier", sup && sup.id === "S1", JSON.stringify(sup));

const pA = store.addProduct({ name: "Widget A", sku: "WID-A", category: "Test", cost: 100, price: 150, taxPct: 18, unit: "pcs", minStock: 10 });
const pB = store.addProduct({ name: "Widget B", sku: "WID-B", category: "Test", cost: 200, price: 300, taxPct: 5, unit: "pcs", minStock: 5 });
check("addProduct A", pA.id === "P1" && pA.minStock === 10);
check("addProduct B", pB.id === "P2");

/* duplicate SKU rejected */
let dupErr = null;
try { store.addProduct({ name: "Dup", sku: "WID-A" }); } catch (e) { dupErr = e.message; }
check("duplicate SKU rejected", !!dupErr, dupErr);

/* 2. record purchase -> stock increases */
const po = store.recordPurchase({ supplierId: sup.id, lines: [
  { productId: pA.id, qty: 50, unitCost: 100 },
  { productId: pB.id, qty: 30, unitCost: 200 }
]});
check("recordPurchase totals", po.total === 50 * 100 + 30 * 200, "total=" + po.total);
check("stock increases after purchase", store.stockOf(pA.id) === 50 && store.stockOf(pB.id) === 30,
  `A=${store.stockOf(pA.id)} B=${store.stockOf(pB.id)}`);
check("avgCost", store.avgCost(pA.id) === 100 && store.avgCost(pB.id) === 200);

/* 3. sale -> stock decreases, profit computed */
const bill = store.createBill({ customer: "Test Customer", payment: "cash",
  lines: [ { productId: pA.id, qty: 5 }, { productId: pB.id, qty: 3, discPct: 10 } ] });
check("sale stock decreases", store.stockOf(pA.id) === 45 && store.stockOf(pB.id) === 27,
  `A=${store.stockOf(pA.id)} B=${store.stockOf(pB.id)}`);
// A: 5*150=750, tax 18% -> 135 ; B: 3*300=900 -10% = 810, tax 5% -> 40.5 ; total = 750+810+135+40.5 = 1735.5
check("bill total correct", approx(bill.total, 1735.5), "total=" + bill.total);
// COGS = 5*100 + 3*200 = 1100 ; grossProfit = (1735.5 - 175.5) - 1100 = 460
check("bill COGS", approx(bill.cogs, 1100), "cogs=" + bill.cogs);
check("bill grossProfit", approx(bill.grossProfit, 460), "profit=" + bill.grossProfit);

/* oversell rejected */
let osErr = null;
try { store.createBill({ lines: [{ productId: pA.id, qty: 1000 }] }); } catch (e) { osErr = e.message; }
check("oversell rejected", !!osErr, osErr);

/* 4. low-stock alert fires */
const low1 = store.lowStock();
check("no low-stock before threshold", low1.length === 0, JSON.stringify(low1.map(l => l.product.name)));
// sell 40 of A -> stock 5 <= minStock 10
store.createBill({ lines: [{ productId: pA.id, qty: 40 }] });
const low2 = store.lowStock();
check("low-stock alert fires", low2.length === 1 && low2[0].product.id === pA.id && low2[0].stock === 5,
  JSON.stringify(low2.map(l => [l.product.name, l.stock])));
check("B not in low stock", !low2.some(l => l.product.id === pB.id));

/* 5. stock adjustment with reason logs to ledger */
const ledgerBefore = store.ledger().length;
const newStock = store.adjustStock(pB.id, 20, "damage", "3 pcs water-damaged"); // 27 -> 20
check("adjustment sets stock", newStock === 20 && store.stockOf(pB.id) === 20, "stock=" + newStock);
const ledgerAfter = store.ledger();
const adjEntry = ledgerAfter.find(e => e.type === "adjustment" && e.productId === pB.id);
check("adjustment logged to ledger", !!adjEntry && adjEntry.qty === -7 && adjEntry.reason === "damage",
  JSON.stringify(adjEntry));
check("ledger grew", ledgerAfter.length === ledgerBefore + 1);

/* adjustment without reason rejected */
let adjErr = null;
try { store.adjustStock(pB.id, 21, "", ""); } catch (e) { adjErr = e.message; }
check("adjustment needs reason", !!adjErr, adjErr);

/* 6. credit sale + outstanding, daily/monthly summary */
store.createBill({ customer: "Credit Customer", payment: "credit", lines: [{ productId: pB.id, qty: 2 }] });
const now = Date.now();
const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
const dSum = store.summary(dayStart.getTime(), now + 1);
const mSum = store.summary(monthStart.getTime(), now + 1);
// manual: bills = 4 total (all today)
const expectedRevenue = store.bills().reduce((a, b) => a + b.total, 0);
const expectedCogs = store.bills().reduce((a, b) => a + b.cogs, 0);
const expectedTax = store.bills().reduce((a, b) => a + b.tax, 0);
check("summary revenue", approx(dSum.revenue, expectedRevenue), `rev=${dSum.revenue} exp=${expectedRevenue}`);
check("summary grossProfit", approx(dSum.grossProfit, (expectedRevenue - expectedTax) - expectedCogs),
  `profit=${dSum.grossProfit}`);
check("summary purchases", dSum.purchases === 50 * 100 + 30 * 200, "purchases=" + dSum.purchases);
check("outstanding = credit bill", approx(dSum.outstanding, 2 * 300 * 1.05), "out=" + dSum.outstanding);
check("monthly matches daily (all today)", approx(mSum.revenue, dSum.revenue));
check("bill count", dSum.bills === 3, "bills=" + dSum.bills);

/* mark paid clears outstanding */
const creditBill = store.bills().find(b => b.payment === "credit");
store.markBillPaid(creditBill.id);
check("markBillPaid clears outstanding", store.summary(dayStart.getTime(), now + 1).outstanding === 0);

/* reports */
const perf = store.productPerformance(monthStart.getTime(), now + 1);
check("productPerformance sorted", perf.length === 2 && perf[0].qty >= perf[1].qty,
  JSON.stringify(perf.map(p => [p.productName, p.qty])));
const sbd = store.salesByDay(monthStart.getTime(), now + 1);
check("salesByDay", sbd.length >= 1 && sbd[0].bills === 3, JSON.stringify(sbd));
const val = store.stockValuation();
const valA = val.find(v => v.product.id === pA.id);
check("stockValuation", valA.qty === 5 && approx(valA.value, 5 * 100), JSON.stringify(valA));

/* persistence round-trip */
const raw = JSON.parse(store.exportJson());
check("export/import round trip", raw.products.length === 2 && raw.ledger.length > 0);
const store2 = createStore(memStorage());
store2.importJson(store.exportJson());
check("imported stock matches", store2.stockOf(pA.id) === 5 && store2.stockOf(pB.id) === 20 - 2);

/* supplier items */
const items = store.supplierItems(sup.id);
check("supplierItems", items.length === 2 && items.includes("Widget A") && items.includes("Widget B"),
  JSON.stringify(items));

/* ledger is single source of truth: stock equals ledger sum */
const recomputed = {};
for (const e of store.ledger()) recomputed[e.productId] = (recomputed[e.productId] || 0) + e.qty;
check("ledger == stockOf for all products",
  recomputed[pA.id] === store.stockOf(pA.id) && recomputed[pB.id] === store.stockOf(pB.id));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
