# Product PRD

The feature list of ERP at product level. Vocabulary and invariants:
`docs/product-context.md`. Each row links to the module docs that hold the detailed
PRD-lite, ERD, flows, API, and UI. New and changed modules write `docs/modules/<module>/`.
The modules that existed before this flow link to their legacy docs (`docs/modules/README.md`).

`feature-design` keeps this table current: a design session that covers a product area adds
or updates every row it touches, in the same commit as the module docs.

## Status values

One writer per hand-off: the session that talks to the user (the inline session, or the
orchestrator in a pipeline). In team mode, that is the session of the position that hands off,
except `BE` and `FE`: `ARC` writes their hand-offs on `<branch>`. Workers, track subagents, and
track branches never write this file; it is outside every track ownership row
(`docs/ai-development-flow.md` §6.3).

| Status | Meaning | Next | Set by |
|---|---|---|---|
| `idea` | Named, no module docs yet | `SA` | the user, or `feature-discovery` when it creates the module folder |
| `ready` | Discovery passed the Ready stop (BR and AC rows). With screens, `SA` still writes `ui.md` (`feature-design` step 6 part A). The SA hand-off note is in the module README `## Ready` | `SA` while `ui.md` is open; `ARC` after the SA hand-off | `SA`: `feature-discovery` at the Ready stop, then the SA hand-off |
| `designed` | Module docs written and committed (Full: DESIGN review closed); the plan is not ready yet | `ARC` (writes the plan); `USER` when the start bundle is asked | `ARC`: `feature-design` step 7, then `feature-plan` when it asks the start bundle |
| `planned` | Design and plan approved in the start bundle (`docs/plans/`), committed before any contract task | `ARC` with contract tasks; otherwise the track positions | `ARC`, `feature-plan` (start bundle approval commit), with the plan link |
| `contract-locked` | The hand-off SHA exists: the contract commit, or the approved plan commit without contract tasks | `BE`, `FE` (the tracks of the plan) | `ARC`, in the commit of the hand-off SHA (`feature-execute`, `orchestrator` O4) |
| `in progress` | Solo mode only: track tasks running | The track positions | `feature-execute` preflight step 0 (solo). In team mode the track branches never edit this file |
| `built` | Every track PR is merged into `<branch>`; the records step waits | `ARC` | `ARC` on `<branch>`, in the commit that records the last track hand-off |
| `qa` | Records done: module docs status, PRD row, Postman | `QA` | `ARC`, the records task |
| `qa-passed` | QA report with a final `Result: PASS` and a named, dated QA sign-off; the merge waits | `USER` | Nobody writes it. `team:queue` derives it from a `qa` row and its plan's QA report. A PRD edit after the CODE approval would break `POLICY.md` → Manual merge rule, item 3 |
| `implemented` | Merged to `main`: released | `-` | Derived by `team:queue` when the QA report at `origin/main` has the final PASS and the sign-off. The next branch that touches the row may also write it. Solo mode: `branch-finish` step 3 |

`Next` names who acts on the row now: a position code, `USER` for an approval or a merge, or
`-` when nothing waits. Two positions are written `BE, FE`. `bun run team:queue` reads this
column (`docs/team.md` → Work queue). In solo mode the one developer holds every position, and
`branch-finish` step 3 sets `implemented` before the merge, as before.

One writer per row at a time. In team mode the track branches (`<branch>-be`, `<branch>-fe`)
never edit this file. From `contract-locked` to `qa`, only `ARC` edits the row, on `<branch>`.

A `qa` row is released when its QA report at `origin/main` has the final PASS and the sign-off. `team:queue` shows it as
`implemented` with no next position, so a merged module never waits in a queue.

## Features

The `implemented` rows below were built before this flow. Their plans and specs are in
`docs/superpowers/plans/` and `docs/superpowers/specs/` (history). The next change to such a
module creates `docs/modules/<module>/` and moves the row link there.

| Area | Feature | Module | Status | Next | Plan |
|---|---|---|---|---|---|
| Platform | Authentication and sessions (PASETO, refresh cookie) | `auth` | implemented | - | [`docs/modules/auth/`](../modules/auth/README.md) (legacy: `apps/api/docs/auth/`, `apps/api/docs/AUTH.md`) |
| Platform | Refresh token retention: daily cleanup of expired `refresh_tokens` rows | `auth` | implemented | - | [`2026-11-16-refresh-token-retention`](../plans/2026-11-16-refresh-token-retention.md) ([`docs/modules/auth/`](../modules/auth/README.md)) |
| Platform | Data retention: rolling 365-day activity log, SSO session end on expiry, sheet sync failure cleanup | `activity-log`, `sso`, `inventory`, `suppliers` | implemented | - | [`2026-11-24-data-retention`](../plans/2026-11-24-data-retention.md) |
| Platform | Roles, divisions, positions, accounts, permissions | `rbac` | implemented | - | [`docs/modules/rbac/`](../modules/rbac/README.md) (legacy: `apps/api/docs/application/rbac/`) |
| Platform | User management | `user` | implemented | - | — (legacy: `apps/api/docs/application/user/`) |
| Platform | Own profile, address, signature | `me` | implemented | - | — (legacy: `apps/api/docs/application/me/`) |
| Platform | Activity log | `activity-log` | implemented | - | — (legacy: `apps/api/docs/application/activity-log/`) |
| Platform | Activity log bounded list count and stable order (#441) | `activity-log` | qa | QA | [`2026-11-25-activity-log-bounded-count`](../plans/2026-11-25-activity-log-bounded-count.md) |
| Platform | Integration API v1 (server-to-server) | `integration` | implemented | - | — (legacy: `docs/integration/README.md`) |
| Platform | Integration clients and keys | `integration-client` | implemented | - | — (legacy: `docs/integration/README.md`) |
| Platform | Stock documents from integration clients (POS first): FG movements at outlets | `integration` | implemented | - | [`2026-10-24-pos-stock-documents`](../plans/2026-10-24-pos-stock-documents.md) (plan 1 implemented on branch `feature/pos-stock-documents`); plan 2: [`2026-10-26-pos-stock-documents-plan2`](../plans/2026-10-26-pos-stock-documents-plan2.md) (implemented on branch `feature/pos-stock-documents-plan2`) ([`docs/modules/integration/stock-document/`](../modules/integration/stock-document/README.md)) |
| Platform | Purchase orders for integration clients (QC app first): read-only PO endpoints with a scope per PO category | `integration` | implemented | - | [`2026-11-05-integration-purchase-order`](../plans/2026-11-05-integration-purchase-order.md) (implemented on branch `feature/integration-purchase-order`) ([`docs/modules/integration/purchase-order/`](../modules/integration/purchase-order/README.md)) |
| Platform | SSO: ERP as identity provider (OIDC) for satellite apps (DRP first; QC app later) | `sso` | implemented | - | [`2026-11-16-erp-sso-provider`](../plans/2026-11-16-erp-sso-provider.md) ([`docs/modules/sso/`](../modules/sso/README.md)) |
| Platform | Act-as: a granted account works as a lower-ranked account in the chosen Divisions, with the target's permissions | `act-as` | implemented | - | [`2026-11-17-act-as`](../plans/2026-11-17-act-as.md) ([`docs/modules/act-as/`](../modules/act-as/README.md)) |
| Platform | SSO satellite permissions (`app_permissions`, `drp:` keys) and RP-Initiated Logout for DRP | `sso` | qa | QA | [`2026-11-17-sso-satellite-permissions`](../plans/2026-11-17-sso-satellite-permissions.md) ([`docs/modules/sso/`](../modules/sso/README.md)) |
| Platform | SSO per-app permission catalog as data: app access key from the client code, catalog upload, no ERP release per app | `sso` | implemented | - | [`2026-11-20-sso-multi-app`](../plans/2026-11-20-sso-multi-app.md) ([`docs/modules/sso/`](../modules/sso/README.md)) |
| Platform | Table reports: CSV and print for list screens | cross-module | implemented | - | — ([`docs/modules/table-reports.md`](../modules/table-reports.md)) |
| Platform | Mutation outcome states: uncertain write, safe replay, refresh failure after success (pilot: tracking shipment sheet) | `web`, `purchase` | implemented | - | [`2026-11-25-mutation-outcome-states`](../plans/2026-11-25-mutation-outcome-states.md) |
| Platform | Rounding primitives guard: R013 fails a float rounding bypass in business calculations (pilot: purchase); D07 exception list | `api`, `purchase`, `inventory`, `shared` | implemented | - | [`2026-11-25-rounding-primitives-guard`](../plans/2026-11-25-rounding-primitives-guard.md) |
| Platform | Rounding guard widening: R013 covers every application module except `forecast/` and `prodev/`; chunk helper in `src/lib/`, year-month helpers in `@erp/shared` | `api`, `inventory`, `suppliers`, `warehouse`, `qc`, `me`, `outlet`, `forecast` | qa | QA | [`2026-11-26-rounding-guard-widen`](../plans/2026-11-26-rounding-guard-widen.md) |
| Master data | Units, sizes, FG and RM categories, charge categories, exchange rates | `master` | implemented | - | — (legacy: `docs/App/master/`, `apps/api/docs/application/master/`) |
| Inventory | FG, RM, stock, issuance, stock condition | `inventory` | implemented | - | — (legacy: `apps/api/docs/application/inventory/`) |
| Inventory | Item slice 1: new `item` module — FG items and RM items with one SKU, one item category list, import and export CSV, Trash; FG and RM untouched (restart of PR #346, one PR per slice); plan 1 and plan 1a implemented | `item` | implemented | - | [`docs/modules/item/`](../modules/item/README.md); [plan 1](../plans/2026-11-27-item-foundation.md), [plan 1a](../plans/2026-11-27-item-fg-builder.md) |
| Inventory | Item slice S1b: item issuance — FG and RM item issuance in the `item` module beside the current issuance, same flow, history by CSV import; current issuance and its readers untouched; QA [report](../qa/2026-11-27-item-issuance.md) | `item` | implemented | - | [`docs/modules/item/issuance/`](../modules/item/issuance/README.md); [plan](../plans/2026-11-27-item-issuance.md) |
| Inventory | Item slice S2: item purchase data — supplier rows (price, currency, MOQ, lead time, preferred) on RM items and FG items, FG setting "Rencanakan Pembelian" with list column, filter, and bulk set; no reader changes (import and export in S2B) | `item` | qa | QA | [`docs/modules/item/purchase/`](../modules/item/purchase/README.md); [plan](../plans/2026-11-29-item-purchase-data.md) |
| Inventory | Item slice S2B: purchase columns in the item import CSV, export CSV, and print — preferred supplier per row (code, price, currency, MOQ, lead time), FG `PLAN PURCHASE`, merge on import, exactly one preferred supplier row per item (form, API, data migration), formula-safe supplier cells | `item` | qa | QA | [`docs/modules/item/purchase-csv/`](../modules/item/purchase-csv/README.md); [plan](../plans/2026-11-29-item-purchase-csv.md) |
| Inventory | Item UI revisions after the S1–S2B live QA — filter dialog, shared report toolbar like Forecast (CSV and Print PDF of the visible columns), one-column side panels, Catat issuance as a side panel, issuance template with the eligible SKUs, DESCRIPTION out of the item CSV | `item` | qa | QA | [`docs/modules/item/ui-revisions/`](../modules/item/ui-revisions/README.md); [plan](../plans/2026-11-30-item-ui-revisions.md) |
| Warehouse | Item stock (item master): a new item stock ledger of its own, empty at the start, no link to the old FG and RM stock; any item in any warehouse; two screens (FG items, RM items) with Daftar and Ringkasan, CSV and Print PDF; parts S7a (ledger, screens, adjust, keys, menu), then S7b (FG reject) and S7d (import "Saldo Awal"); S7c (transfer, opname, carry) and outlet stock are follow-ups | `warehouse` | contract-locked | BE, FE | [`docs/modules/warehouse/item-stock/`](../modules/warehouse/item-stock/README.md); [plan S7a](../plans/2026-11-30-item-stock-s7a.md) |
| Inventory | Bulk lifecycle status for checked FG in Daftar Produk | `inventory/fg` | implemented | - | [Implementation plan](../plans/2026-11-10-fg-bulk-status.md) |
| Inventory | FG soft delete, restore, and import revive move the paired RM | `inventory/fg` | implemented | - | [Implementation plan](../plans/2026-11-11-fg-trash-paired-rm.md); import revive: [plan](../plans/2026-11-12-fg-import-revive-paired-rm.md) |
| Inventory | Pair an existing FG with an RM from Edit FG, and keep every pair on one unit | `inventory/fg` | implemented | - | [Implementation plan](../plans/2026-11-11-fg-paired-rm-link.md) |
| Inventory | Pair at create in Tambah Produk; FG delete option to keep the paired RM | `inventory/fg` | implemented | - | [Implementation plan](../plans/2026-11-12-fg-pair-create-delete-option.md) |
| Planning | Paired FG stock in RM planning: a per-FG setting counts the paired FG stock in the RM Recommendation | `forecast`, `inventory/fg` | implemented | - | [`2026-11-12-rm-paired-fg-stock`](../plans/2026-11-12-rm-paired-fg-stock.md) ([`docs/modules/forecast/paired-fg-stock/`](../modules/forecast/paired-fg-stock/README.md)) |
| Inventory | Currency per RM–supplier price; PO split per currency; master price sync writes the currency | `inventory/rm` | implemented | - | [`2026-11-11-rm-supplier-currency`](../plans/2026-11-11-rm-supplier-currency.md) ([`docs/modules/inventory/rm-supplier-currency/`](../modules/inventory/rm-supplier-currency/README.md)) |
| Inventory | Limit of supplier rows per RM and per FG builder request | `inventory/rm` | implemented | - | [`2026-11-13-rm-supplier-array-limit`](../plans/2026-11-13-rm-supplier-array-limit.md) ([`docs/modules/inventory/rm-supplier-limit/`](../modules/inventory/rm-supplier-limit/README.md)) |
| Inventory | Warehouses | `warehouse` | implemented | - | — (legacy: `apps/api/docs/application/warehouse/`) |
| Inventory | Warehouse access scope: a read key per Warehouse, and the stock section in the Warehouse detail; revision: Cakupan + Level editor, master actions for the all scope only | `warehouse` | implemented | - | [`2026-11-20-warehouse-access-scope`](../plans/2026-11-20-warehouse-access-scope.md) ([`docs/modules/warehouse/access-scope/`](../modules/warehouse/access-scope/README.md)) |
| Inventory | Warehouse stock opname: a count document per Warehouse (FG and RM), difference posting through the stock ledger; outlets excluded | `warehouse` | implemented | - | [`2026-11-22-stock-opname-gudang`](../plans/2026-11-22-stock-opname-gudang.md) ([`docs/modules/warehouse/stock-opname/`](../modules/warehouse/stock-opname/README.md)) |
| Inventory | Warehouse transfer: move RM or FG stock between two Warehouses with one approved document | `warehouse/transfer` | qa | QA | [`2026-11-21-warehouse-transfer`](../plans/2026-11-21-warehouse-transfer.md) ([`docs/modules/warehouse/transfer/`](../modules/warehouse/transfer/README.md)) |
| Inventory | Warehouse transfer revision: the Warehouse scope per side of each action, the Warehouse access prerequisite of the transfer keys with the Role editor steps, and the supply route; closes the accepted low risks (composite FK, migration rename, print test, carry lock) | `warehouse/transfer` | qa | QA | [`2026-11-22-warehouse-transfer-scope-supply`](../plans/2026-11-22-warehouse-transfer-scope-supply.md) ([`docs/modules/warehouse/transfer/`](../modules/warehouse/transfer/README.md)) |
| Inventory | Warehouse supply: the master relation "Dipasok dari" between Warehouses, shown and edited in Detail Gudang; the transfer destination must be supplied from the source | `warehouse/supply` | qa | QA | [`2026-11-22-warehouse-transfer-scope-supply`](../plans/2026-11-22-warehouse-transfer-scope-supply.md) ([`docs/modules/warehouse/supply/`](../modules/warehouse/supply/README.md)) |
| Planning | Multi-echelon DRP: plan the replenishment of a Warehouse from the Warehouses it is supplied from (the relation "Dipasok dari"), next to the Outlet supply | DRP (satellite app) | idea | SA | — |
| Inventory | Warehouse to Outlet shipment: a stock movement document from a Warehouse to an Outlet it supplies (`outlet_warehouses`); today the Outlet relation feeds DRP planning only | `warehouse` | idea | SA | — |
| Inventory | Stock adjustment per Warehouse with a berita acara and an approval: the stock changes only after the approval. Its discovery decides whether the manual adjust on the FG and RM stock screens is retired | `warehouse` | idea | SA | — |
| Inventory | Warehouse UX and flow revision: Daftar Gudang columns and counts, one edit entry per data in Detail Gudang, Outlet supply from Detail Gudang, "Perlu Tindakan Saya" and the "Menunggu" card for Transfer Stok and Stock Opname, the Role preset "Peran Gudang" | `warehouse` | implemented | - | [`2026-11-28-warehouse-ux-flow-slice-1`](../plans/2026-11-28-warehouse-ux-flow-slice-1.md) · [`2026-11-29-warehouse-ux-flow-slice-2`](../plans/2026-11-29-warehouse-ux-flow-slice-2.md) ([`docs/modules/warehouse/ux-flow/`](../modules/warehouse/ux-flow/README.md)) |
| Inventory | Outlets: sales upload, data view, stock, safety stock | `outlet` | implemented | - | — (legacy: `apps/api/docs/application/outlet/`) |
| Planning | Forecast: FG and RM runs, settings, recipes, percentages | `forecast` | implemented | - | — (legacy: `apps/api/docs/application/forecast/`) |
| Planning | Discontinue FG in Recipes: list, reports, and detail show `DISCONTINUE` FG with a badge and a status filter, so PPIC can give them a recipe for Forecast Discontinue | `forecast` | implemented | - | — ([`docs/plans/2026-11-23-recipe-discontinue.md`](../plans/2026-11-23-recipe-discontinue.md); [`docs/modules/forecast/recipe-discontinue/`](../modules/forecast/recipe-discontinue/README.md)) |
| Planning | Forecast Model label on FG and RM lists and PDFs | `forecast` | implemented | - | [Plan](../plans/2026-11-16-forecast-model-label.md) ([module docs](../modules/forecast/model-label/README.md)) |
| Planning | Forecast method scope: Toko and Gudang, settings inputs, and the Model label follow the selected method | `forecast` | implemented | - | [Plan](../plans/2026-11-17-forecast-method-scope.md) ([module docs](../modules/forecast/method-scope/README.md)) |
| Planning | Sales Analytics: FG issuance per month with MoM per FG and monthly totals, tabs Semua FG and Hampers (legacy port) | `forecast` | implemented | - | [`2026-11-16-forecast-sales-analytics`](../plans/2026-11-16-forecast-sales-analytics.md) ([`docs/modules/forecast/sales-analytics/`](../modules/forecast/sales-analytics/README.md)) |
| Planning | Anchor groups: Kertas Tester and Kertas Absorb in Recommendation | `forecast` | implemented | - | [`2026-10-21-rm-anchor-group`](../plans/2026-10-21-rm-anchor-group.md) ([`docs/modules/forecast/anchor-group/`](../modules/forecast/anchor-group/README.md)) |
| Planning | Kertas Tester Final Rekomendasi: member recommendation rounded up to whole anchor units, Base and Final shown (anchor BR19) | `forecast` | implemented | - | [`2026-11-13-tester-recommendation-rounding`](../plans/2026-11-13-tester-recommendation-rounding.md) ([`docs/modules/forecast/anchor-group/`](../modules/forecast/anchor-group/README.md); design reviews `docs/reviews/2026-11-13-tester-recommendation-rounding-design-r1..r3`) |
| Planning | RM forecast buffer: named buffers, one active (CRUD; forecast effect later) | `forecast` | implemented | - | [`2026-11-03-forecast-buffer`](../plans/2026-11-03-forecast-buffer.md) ([`docs/modules/forecast/buffer/`](../modules/forecast/buffer/README.md)) |
| Planning | Prodev: New Launching FG planning (Projection, own forecast, separate RM Recommendation, Prodev Work Orders); Purchasing keeps one PO flow | `prodev` | implemented | - | [`2026-11-05-prodev-new-launching`](../plans/2026-11-05-prodev-new-launching.md) ([`docs/modules/prodev/`](../modules/prodev/README.md); design reviews `docs/reviews/2026-11-05-prodev-new-launching-design-r1..r9`) |
| Planning | Prodev: new FG created from the reference group, adoption of a `NEW_LAUNCHING` group, soft delete of a created FG (BR23–BR27) | `prodev` | implemented | - | [`2026-11-06-prodev-fg-from-reference`](../plans/2026-11-06-prodev-fg-from-reference.md) ([`docs/modules/prodev/`](../modules/prodev/README.md); design reviews `docs/reviews/2026-11-06-prodev-fg-from-reference-design-r1..r6`) |
| Planning | RM forecast buffer applied to Forecast RM M1–Mn while FG Forecast is inactive | `forecast` | implemented | - | [`2026-11-04-forecast-buffer-apply`](../plans/2026-11-04-forecast-buffer-apply.md) ([`apply.md`](../modules/forecast/buffer/apply.md)) |
| Planning | RM notes per month: "Catatan" per RM and month on Master RM, Recommendation, and Discontinue material, with revision history | `forecast` | implemented | - | [`2026-11-11-rm-notes`](../plans/2026-11-11-rm-notes.md) ([`docs/modules/forecast/rm-notes/`](../modules/forecast/rm-notes/README.md)) |
| Planning | RM category filter on Forecast RM (Master RM and Recommendation), reports and bulk follow it | `forecast` | implemented ([plan](../plans/2026-11-13-wo-bulk-approve-selection.md)) | - | [`rm-category-filter/`](../modules/forecast/rm-category-filter/README.md) |
| Planning | FG safety stock: Safety Stock Gudang, Toko and Gudang in Forecast M1, RM safety from FC Safety, Sales History display filter and MoM | `forecast` | implemented | - | — (inline build, no plan; [`docs/modules/forecast/fg-safety-stock/`](../modules/forecast/fg-safety-stock/README.md)) |
| Planning | Forecast FG run horizon on the table: a completed global run shows its horizon and start period for the runner only (URL), the shared horizon stays | `forecast` | implemented | - | [`2026-11-17-forecast-run-horizon-display`](../plans/2026-11-17-forecast-run-horizon-display.md) ([`docs/modules/forecast/fg-safety-stock/`](../modules/forecast/fg-safety-stock/README.md), BR18, BR21–BR23) |
| Planning | Forecast Discontinue: anchor per Discontinue FG, loss check, material view, Discontinue Work Order as the third Work Order source, CSV export | `forecast/discontinue` | implemented | - | [`2026-11-11-forecast-discontinue`](../plans/2026-11-11-forecast-discontinue.md) |
| Planning | Signatures on the Recommendation and the WO approval: sign-off per Recommendation unit with a stored signature, approver signature on each WO, shown on screen and print | `forecast`, `prodev`, `purchase/po/candidates` | implemented | - | [`2026-11-23-wo-recommendation-signature`](../plans/2026-11-23-wo-recommendation-signature.md) ([`docs/modules/forecast/wo-signature/`](../modules/forecast/wo-signature/README.md)) |
| Planning | Issuance mode: RM Issuance follows FG Forecast (inactive: every RM, usage = RM Issuance + BOM with a hover breakdown; active: RM Issuance off, every RM plans through FG + BOM), FG picker without PENDING | `inventory`, `forecast`, `auth`, `rbac` | implemented | - | [`2026-11-30-issuance-forecast-eligibility`](../plans/2026-11-30-issuance-forecast-eligibility.md) ([`docs/modules/forecast/issuance-mode/`](../modules/forecast/issuance-mode/README.md)) |
| Procurement | Suppliers, fragrance suppliers, import, sheet sync | `suppliers` | implemented | - | — (legacy: `apps/api/docs/application/suppliers/`) |
| Procurement | Purchase orders | `purchase` | implemented; simplify: implemented ([plan](../plans/2026-10-27-purchase-simplify.md)); wo-single-approval: implemented ([plan](../plans/2026-10-28-wo-single-approval.md)); PO header: implemented ([plan](../plans/2026-11-03-po-header-navigation.md)); PO below WO + gap marker: implemented ([plan](../plans/2026-11-06-po-wo-qty-gap.md)); PO discount as a deduction: implemented ([plan](../plans/2026-11-10-po-discount-deduction.md)); manual PO draft idempotency: implemented ([plan](../plans/2026-11-12-po-draft-idempotency.md)); bulk WO approval from the selection toolbar + Purchase print host: implemented ([plan](../plans/2026-11-13-wo-bulk-approve-selection.md)); Purchase flow redesign: implemented ([plan](../plans/2026-11-19-purchase-flow-simplify.md)); ready WO endpoint removal: implemented ([plan](../plans/2026-11-20-purchase-ready-wo-endpoint-removal.md)); "Catatan" term: qa, Next: QA ([module](../modules/purchase/catatan-term/README.md), [plan](../plans/2026-11-23-purchase-catatan-term.md)) | QA | [`docs/modules/purchase/`](../modules/purchase/README.md), [`simplify/`](../modules/purchase/simplify/README.md), [`wo-single-approval/`](../modules/purchase/wo-single-approval/README.md), [`po-draft-idempotency/`](../modules/purchase/po-draft-idempotency/README.md), [`flow-simplify/`](../modules/purchase/flow-simplify/README.md) (legacy: `docs/App/purchase/`, `apps/api/docs/application/purchase/`) |
| Procurement | Purchase Order Tracking | `purchase/tracking` | implemented | - | [Plan](../plans/2026-11-18-purchase-order-tracking.md) · [Change 3 plan](../plans/2026-11-23-qc-count-decision-ux.md) · [Module](../modules/purchase/tracking/README.md) |
| Procurement | Purchase receipt flow (one delivery record, PO Open after QC, destination chosen by QC) | `purchase/receipt-flow` | implemented | - | [Module](../modules/purchase/receipt-flow/README.md), [Plan](../plans/2026-11-21-purchase-receipt-flow.md) |
| Procurement | PO month and PO number edit: PO date locked to the WO month, Add To PO date from the WO month, change action for the PO date and number with a retired-number alias | `purchase/po-number-edit` | qa | QA | [Module](../modules/purchase/po-number-edit/README.md), [Plan](../plans/2026-11-25-po-number-edit.md) |
| Procurement | PO and Purchase receipt number with six digits: new numbers `PO-YYYYMM-NNNNNN` and `RCV-YYYYMM-NNNNNN`, cap 999999, 6-digit manual number in the amend, numeric sort; no backfill | `purchase/po-number-six-digits` | implemented | - | [Module](../modules/purchase/po-number-six-digits/README.md), [Plan](../plans/2026-11-26-po-number-six-digits.md) |
| Procurement | Quality control: incoming, issue, handover, attachments | `qc` | implemented; Surat Jalan document at arrival (Tandai Tiba): implemented ([plan](../plans/2026-11-20-arrival-sj-document.md)) | QA | [`arrival-sj-document/`](../modules/qc/arrival-sj-document/README.md) (legacy: `apps/api/docs/application/qc/`) |
| Procurement | QC count and decision entry (Sesuai or Kurang/Lebih, GOOD = HOLD − REJECT), no recount, attachment preview | `qc/count-decision-ux` | implemented | - | [`count-decision-ux/`](../modules/qc/count-decision-ux/README.md), [plan](../plans/2026-11-23-qc-count-decision-ux.md) |

Add a row before the design session starts. Rename nothing after a module folder exists: the
module name is the key.

## Design session scope

A design session can take one of two scopes. Say which one in the `feature-design` batch.

| Scope | When | Output |
|---|---|---|
| `product` | A new product area with several modules, designed together so the contracts agree from the start | One row per module here; one `docs/modules/<module>/` folder per module; shared entities named once in `data.md` of the owning module |
| `module` | One module, for example a new report or a change to the purchase order flow | One row here; one module folder |

Both scopes produce the same module docs. The plan that follows may cover one module or the
whole area (`docs/team.md` → Rules that change from `solo`).
