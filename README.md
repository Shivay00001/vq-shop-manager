# 🏪 VQ Shop Manager

Built by [VisionQuantech](https://visionquantech.com) — AI agents, apps & tools for small businesses.

Offline-first inventory + billing web app for small Indian shops. Single-page app, **no backend, no build step, $0 cost** — just open `index.html` in a browser.

## Features

- **Product master** — name, SKU/barcode, category, cost & selling price, GST %, unit, reorder (min-stock) level
- **Stock-movement ledger** — the single source of truth. Every purchase, sale and adjustment is a ledger entry; stock is always derived, never hand-edited
- **Quick-sale billing** — type-ahead search (name or SKU; USB barcode scanners work as keyboard input), per-item + bill-level discounts, GST auto-calc, cash/UPI/credit(udhaar)
- **Printable receipts** — browser print → *Save as PDF* gives GST receipts; reprint any bill from Dashboard
- **Purchase recording** — supplier + cost per line; stock increases, weighted-average cost tracked for honest margins
- **Supplier master** — name, phone, notes; auto lists items each supplier has supplied
- **Low-stock alerts** — header badge + dashboard "running out" view
- **Stock adjustments** — counted-quantity correction with mandatory reason (damage, loss, return…), always logged to ledger
- **Accounting summary** — daily / monthly / custom range: sales, purchases, gross profit (sales − COGS), GST collected, outstanding credit
- **Reports** — best & slow sellers, sales by day, stock valuation, unpaid credit bills (mark-paid)
- **Barcode labels** — print price/SKU label sheets
- **Offline** — all data in `localStorage`; JSON export/import backup; demo data one click away

## Run

```bash
cd shop-manager
python3 -m http.server 8080
# open http://localhost:8080
```

Or just double-click `index.html` (everything works from `file://` too).

## Files

| File | What |
|---|---|
| `index.html` | App shell |
| `styles.css` | Styling + print (receipt/label) rules |
| `store.js` | Data layer: products, suppliers, ledger, bills, purchases, reports. DOM-free — unit-tested |
| `ui.js` | UI rendering + event handling |
| `test-store.js` | Node test suite (`node test-store.js`) — 33 assertions covering add product/supplier, purchase→stock up, sale→stock down + profit, low-stock alert, adjustment→ledger, summary totals |

## Design notes

- **Ledger-first:** `stockOf(productId)` = Σ ledger qty. Deleting a product with movements is blocked.
- **COGS:** weighted average purchase cost per product; gross profit = (bill total − GST) − COGS.
- **Credit sales** stay in "Outstanding" until marked paid.