# Modules

One folder per module, for the backend and the frontend together. Rules and templates:
`.agents/skills/module-documentation/`. Product vocabulary: `docs/product-context.md`.

The modules below existed before this flow. Their docs are legacy and stay where they are:
`docs/App/<module>/` (product PRD and business flow) and `apps/api/docs/application/<module>/`
(API and frontend integration). A new module, or the next change to an existing module, writes
`docs/modules/<module>/` with `module-documentation`. Use the legacy docs as input; do not copy
them in full.

| Module | Status | Purpose | Docs |
|---|---|---|---|
| `auth` | implemented | Login, token refresh, logout (PASETO) | legacy: `apps/api/docs/auth/`, `apps/api/docs/AUTH.md`; new features: [`auth/`](auth/README.md) (refresh token retention, implemented) |
| `rbac` | implemented | Roles, divisions, positions, accounts, permission keys | legacy: `apps/api/docs/application/rbac/`; new features: [`rbac/`](rbac/README.md) (editor UX and hidden Divisions, implemented) |
| `user` | implemented | User management | legacy: `apps/api/docs/application/user/` |
| `me` | implemented | Own profile, address, signature | legacy: `apps/api/docs/application/me/` |
| `me/notification` | implemented | Minimal topbar bell for one event: a payment recorded on a PO (termin-tracking S4) | [`notification/`](notification/README.md) |
| `activity-log` | implemented | Activity log of mutations | legacy: `apps/api/docs/application/activity-log/`; new: [`activity-log/`](activity-log/README.md) (365-day retention, manual clean limit: implemented) |
| `act-as` | implemented | A granted account works as a lower-ranked account in the chosen Divisions | [`act-as/`](act-as/README.md) |
| `sso` | implemented | ERP as OpenID Connect provider for satellite apps (DRP first) | [`sso/`](sso/README.md) |
| `integration` | implemented | Server-to-server Integration API v1 | legacy: `docs/integration/README.md`; new features: [`integration/stock-document/`](integration/stock-document/README.md) (plan 1 implemented, plan 2 planned), [`integration/purchase-order/`](integration/purchase-order/README.md) (PO read endpoints with a scope per PO category, implemented on branch `feature/integration-purchase-order`) |
| `integration-client` | implemented | Integration clients and keys | legacy: `docs/integration/README.md`; outlet assignment for stock documents: [`integration/stock-document/`](integration/stock-document/README.md) (planned, plan 2) |
| `master` | implemented | Units, sizes, categories, charge categories, exchange rates | legacy: `docs/App/master/`, `apps/api/docs/application/master/`; new features: [`master/unit/`](master/unit/README.md) (global lookup read, implemented), [`master/exchange-rate/`](master/exchange-rate/README.md) (global lookup read, refresh limits, implemented) |
| `inventory` | implemented | FG, RM, stock, issuance, stock condition | legacy: `apps/api/docs/application/inventory/`; [FG bulk status](inventory/fg/README.md) (implemented); [RM supplier price currency](inventory/rm-supplier-currency/README.md) (implemented); [RM supplier limit per request](inventory/rm-supplier-limit/README.md) (implemented); [RM and FG stock period month rule](inventory/rm-stock/README.md) (implemented); FG writer rules at outlets that an integration client writes: [`integration/stock-document/`](integration/stock-document/README.md) (negative GOOD and readers: implemented; guards: planned, plan 2) |
| `warehouse` | implemented | Warehouses | legacy: `apps/api/docs/application/warehouse/`; new features: [`warehouse/access-scope/`](warehouse/access-scope/README.md) (a read key per Warehouse and the stock section in the detail, implemented on branch `feature/warehouse-access-scope`); [`warehouse/transfer/`](warehouse/transfer/README.md) (stock transfer between Warehouses, implemented on branch `feature/warehouse-transfer`; revision 2026-11-22 Warehouse scope per side and supply route, implemented on branch `feature/warehouse-transfer`); [`warehouse/supply/`](warehouse/supply/README.md) (the relation "Dipasok dari" between Warehouses, implemented on branch `feature/warehouse-transfer`); [`warehouse/stock-opname/`](warehouse/stock-opname/README.md) (count document per Warehouse, implemented on branch `feature/stock-opname-gudang`); [`warehouse/ux-flow/`](warehouse/ux-flow/README.md) (UX and flow revision: list, edit per section, Outlet supply from Detail Gudang, Peran Gudang, "Perlu Tindakan Saya"; designed on branch `feature/warehouse-ui-flow`) |
| `outlet` | implemented | Outlet sales upload, data view, stock, safety stock | legacy: `apps/api/docs/application/outlet/` |
| `forecast` | implemented | FG and RM forecast runs, settings, recipes | legacy: `apps/api/docs/application/forecast/`; new features: [`forecast/`](forecast/README.md) |
| `suppliers` | implemented | Suppliers, fragrance suppliers, import, sheet sync | legacy: `apps/api/docs/application/suppliers/` |
| `purchase` | implemented | Purchase orders and discrepancies | legacy: `docs/App/purchase/`, `apps/api/docs/application/purchase/`; new features: [`purchase/`](purchase/README.md) (approval hierarchy, implemented), [`purchase/simplify/`](purchase/simplify/README.md) (simplify, implemented), [`purchase/wo-single-approval/`](purchase/wo-single-approval/README.md) (one approval at the WO, implemented), [`purchase/po-discount/`](purchase/po-discount/README.md) (discount as a deduction, implemented), [`purchase/po-draft-idempotency/`](purchase/po-draft-idempotency/README.md) (manual draft create idempotency, implemented), [`purchase/po-number-six-digits/`](purchase/po-number-six-digits/README.md) (6-digit PO and receipt numbers, implemented), [`purchase/po-number-format/`](purchase/po-number-format/README.md) (PO number format per PO category, implemented) |
| `purchase/tracking` | implemented | Supplier progress, shipments and receipt visibility | [`Purchase Order Tracking`](purchase/tracking/README.md); PO Tracking per item, PO Delivery, transit days: implemented on branch `-s3`, production days on `-s2` ([`termin-tracking/`](purchase/termin-tracking/README.md) S2, S3) |
| `purchase/receipt-flow` | planned | One delivery record from shipment to QC, PO Open after the QC count, destination picked by QC | [`Purchase Receipt Flow`](purchase/receipt-flow/README.md) |
| `purchase/shipment-arrival` | implemented | One shipment form with items and documents creates the QC incoming; `Tandai Tiba` removed; ATA from `Terima Fisik`; PO remark `Keterangan` | [`Shipment arrival in one form`](purchase/shipment-arrival/README.md) |
| `purchase/termin-tracking` | S1 implemented; S2–S4 ready | Payment by amount with ordered allocation over the terms (S1); open PO estimate, PO Tracking (Production), PO Delivery, notification bell (S2–S4) | [`Payment by amount, PO Tracking and PO Delivery`](purchase/termin-tracking/README.md) |
| `prodev` | implemented | New Launching FG planning: Projection, own forecast, separate RM Recommendation, Prodev Work Orders | [`prodev/`](prodev/README.md) (implemented, plan `2026-11-05-prodev-new-launching`) |
| `qc` | implemented | Quality control: incoming, issue, attachments (handover removed 2026-12-14) | legacy: `apps/api/docs/application/qc/`; new features: [`qc/handover-to-fg/`](qc/handover-to-fg/README.md) (implemented), [`qc/count-decision-ux/`](qc/count-decision-ux/README.md) (implemented), [`qc/sampling-standard/`](qc/sampling-standard/README.md) (implemented), [`qc/sampling-standard-simplify/`](qc/sampling-standard-simplify/README.md) (implemented), [`qc/arrival-document/`](qc/arrival-document/README.md) (implemented), [`qc/lot-inspection/`](qc/lot-inspection/README.md) (implemented: count from the boxes, baris cacat, HOLD with BA), [`qc/lot-release/`](qc/lot-release/README.md) (implemented: Gudang QC, `Penyerahan`, SPK, report, label), [`qc/final-decision/`](qc/final-decision/README.md) (implemented: Cek ulang, Hold, or Release after each check; Keputusan Akhir with samples and the automatic transfer, the supplier batch before the final decision, and "Ubah Terima Fisik"), [`qc/incoming-item/`](qc/incoming-item/README.md) (implemented) |

Cross-module docs in this folder:

| File | Status | Purpose |
|---|---|---|
| [`table-reports.md`](table-reports.md) | implemented | CSV and print contract for the list datasets of several modules |
| [`navigation.md`](navigation.md) | implemented | Shared shell menu search; review outcomes and readiness are recorded in its plan ledger |
