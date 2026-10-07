/* UI smoke test: loads ui.js with a stub DOM, renders every tab, checks markers. */
function memStorage() {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
}
global.localStorage = memStorage();
global.VQStore = require("/home/hatch/workspace/biz-software/shop-manager/store.js");

const elements = {};
function makeEl(id) {
  return {
    id, _html: "", value: "", textContent: "",
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; },
    classList: { add() {}, remove() {} }, style: {},
    focus() {}, click() {}, files: []
  };
}
global.document = {
  getElementById: id => elements[id] || (elements[id] = makeEl(id)),
  createElement: () => makeEl("anon"),
  querySelectorAll: () => [],
  body: { appendChild() {} }
};
global.window = { print() {}, __rb: {} };

require("/home/hatch/workspace/biz-software/shop-manager/ui.js");

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (extra ? " :: " + extra : "")); }
}
const appHtml = () => elements["app"]._html;

// seed demo data through the real store path used by UI
// (ui.js has its own `store` const; reach it via the tabs render side-effect: use demoData through VQStore? No — ui's store is module-scoped.
// Instead drive UI functions that mutate: go() is global? go is a function declaration in ui.js — not exported to global.
// Workaround: re-create equivalent store ops on a SEPARATE store won't show in UI.
// So: trigger via the modal-less path — call the module-internal store through demoData exposed? Not exposed.
// Alternative: verify tabs render with empty DB (still exercises all render paths), then separately verify with data by
// evaluating ui.js source in a context where we capture `store`. Simpler: use vm to run ui.js and grab its `store`.
const vm = require("vm");
const fs = require("fs");
const src = fs.readFileSync("/home/hatch/workspace/biz-software/shop-manager/ui.js", "utf8");
const sandbox = { VQStore: global.VQStore, localStorage: global.localStorage, document: global.document,
                  window: global.window, setTimeout: (fn) => 0, console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src + "\nthis.__store = store; this.__go = go;", sandbox);
const ustore = sandbox.__store;
const ugo = sandbox.__go;

ugo("dashboard");
check("dashboard renders", /Today's Sales/.test(appHtml()) && /Low-stock alerts/.test(appHtml()));
ugo("billing");
check("billing renders", /Quick Sale/.test(appHtml()) && /Save & Print Bill/.test(appHtml()));
ugo("inventory");
check("inventory renders (empty)", /Products/.test(appHtml()) && /No products yet/.test(appHtml()));
ugo("purchases");
check("purchases renders", /New Purchase/.test(appHtml()) && /Purchase history/.test(appHtml()));
ugo("suppliers");
check("suppliers renders", /Suppliers/.test(appHtml()));
ugo("reports");
check("reports renders", /Gross profit/.test(appHtml()) && /Stock valuation/.test(appHtml()));
ugo("ledger");
check("ledger renders", /Stock movement ledger/.test(appHtml()));
ugo("settings");
check("settings renders", /Shop details/.test(appHtml()) && /Backup/.test(appHtml()));

// now with data
ustore.demoData();
ugo("dashboard");
check("dashboard w/ data: badge ok when stocked", /stock ok/.test(elements["hdr-lowstock"]._html), elements["hdr-lowstock"]._html.slice(0, 120));
// force a low-stock: sell rice down below its reorder level (38 on hand, min 10)
const rice = ustore.products().find(p => p.sku === "RICE5K");
ustore.createBill({ lines: [{ productId: rice.id, qty: 35 }] });
ugo("dashboard");
check("dashboard: low-stock badge fires", /low-stock/.test(elements["hdr-lowstock"]._html) && /1 low-stock/.test(elements["hdr-lowstock"]._html),
  elements["hdr-lowstock"]._html.slice(0, 140));
check("dashboard: alert lists the item", /Basmati Rice/.test(appHtml()));
check("dashboard w/ data: recent bills", /INV-/.test(appHtml()));
ugo("inventory");
check("inventory w/ data rows", /Basmati Rice/.test(appHtml()) && /Toned Milk/.test(appHtml()));
ugo("reports");
check("reports w/ data totals", /Sales by day/.test(appHtml()) && /Best sellers/.test(appHtml()));
ugo("ledger");
const nLedgerRows = (appHtml().match(/<tr>/g) || []).length;
check("ledger shows entries", nLedgerRows > 10, "rows=" + nLedgerRows);
check("ledger has purchase+sale tags", /purchase/.test(appHtml()) && /sale/.test(appHtml()));
ugo("suppliers");
check("suppliers show items supplied", /Basmati Rice/.test(appHtml()));
// receipt HTML path (print stubbed)
sandbox.window.print = () => { sandbox.__printed = true; };
vm.runInContext("printBill(__store.bills()[0].id)", sandbox);
const receipt = elements["print-area"]._html;
check("receipt generated", /TOTAL/.test(receipt) && /Thank you/.test(receipt) && sandbox.__printed === true,
  receipt.slice(0, 100));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
