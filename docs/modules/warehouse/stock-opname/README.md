# Warehouse stock opname

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history.

Revision 2026-11-28 (planned, [ux-flow](../ux-flow/README.md)): the list tab "Perlu Tindakan Saya", the menu badge, the stepper, the card "Menunggu", and the tab "Stock Opname" in Detail Gudang (ux-flow BR20–BR22). The server flow does not change (ux-flow BR19).

Status: implemented ([plan](../../../plans/2026-11-22-stock-opname-gudang.md), branch `feature/stock-opname-gudang`)
Owner modules: backend `apps/api/src/modules/application/warehouse/stock-opname/`, contract
`packages/shared/src/warehouse/stock-opname/`, frontend `apps/web/src/features/warehouse/stock-opname/`
Base path: `/api/app/warehouse/stock-opname` ([api.md](api.md))
Files: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Plans: [plan](../../../plans/2026-11-22-stock-opname-gudang.md)

## Purpose

A Warehouse team counts the physical stock of one Warehouse and records the count in ERP. ERP
posts the difference against the system balance as one auditable stock opname document. This
replaces the monthly stock count ("SO") that now enters ERP only as a CSV import.

## Problem and impact

- Problem: the monthly stock count of each Warehouse reaches ERP only through the FG and RM
  stock CSV import (`Stock Opname <bulan> <tahun>`). The import sets the balance directly. It
  keeps no count document, no counter, no approver, no count date, and no explanation per
  difference. A person with the import key can set any balance without a second check.
- Who has it: the Warehouse head and staff who count, the Inventory Control team that checks the
  differences, and the management that relies on the balance for Forecast, Recommendation, and PO.
- Outcome: each count of a Warehouse is one document: its items, the system quantity, the
  counted quantity, the difference, the reason, who counted, who approved, and when it posted.
  The posted difference moves the stock through the stock ledger.
- Success signal: every `STANDARD` Warehouse has a posted opname every month; no movement
  `Stock Opname <bulan>` comes from a direct import any more; the Forecast of the next month
  reads no 0 "Belum SO" for a Warehouse (user, Q19).
- Non-goals: outlet stock opname. Outlet stock is not live in ERP: integration clients (POS)
  post it (`docs/modules/integration/stock-document/`). The user limits this change to
  Warehouses (user, 2026-11-22).
- Affected modules and data: `warehouse` (scope keys, detail), `inventory/fg/stock` and
  `inventory/rm/stock` (balances, adjust, import), `lib/stock-ledger.ts` (posting), `fg_stocks`,
  `rm_stocks`, `stock_movements`; readers of the exact-month rule (Forecast FG and RM,
  Recommendation, outlet stock, Integration API) read what the opname posts.

### Revision 2026-12-28: count upload review and extreme differences

- Problem: on 2026-12-02 the count CSV of the GRM Manukan opname `SO-202612-00001` came in with
  the quantity column shifted 127 rows from the item rows. 168 of 169 compared rows match the
  Google Sheet value of the item 127 rows lower. The opname was approved and posted. Example:
  `HTMEX-IRR` posted 12,995; the count sheet says 2,100.
- Why it passed: the upload preview shows only "n baris valid | n baris ditolak", so the PJ
  cannot see the item and quantity pairs before "Terapkan". The approve dialog shows only
  "n item di luar toleransi", so the approver sees no list of the large differences.
- Who has it: the PJ who uploads the count, the approver, and every reader of the posted
  balance (Forecast, Recommendation, PO).
- Outcome: the PJ sees every valid row (SKU, item name, counted quantity) before "Terapkan". The
  approver sees each item with an extreme difference and must confirm the check before the
  posting. The server enforces the confirmation.
- Success signal: an opname with an extreme difference cannot post without an approval that
  confirmed the same number of extreme items.
- Non-goals: a cross-check of a CSV `code` against `item_id` (the legacy format is gone on
  `staging`, S12b); a check of the upload against an external sheet; a per-Warehouse or
  per-class threshold setting; a change to BR10 (blind count).
- Affected modules and data: `warehouse/stock-opname` (count preview, finish and correction
  status, post and approve), `packages/shared/src/warehouse/stock-opname/` (preview response,
  approve request, detail summary), the opname detail screen, the upload dialog, the approve
  dialog. No table change is expected (design decides).

## Codebase findings

- Exists: balances per item, location, condition, and month in `fg_stocks` (integer) and
  `rm_stocks` (`Decimal(18,2)`) (`apps/api/prisma/schema.prisma:1249-1291`). FG has no HOLD.
- Exists: every movement is a row in `stock_movements` with type, qty, qty before and after,
  reason, idempotency key, and `posting_group_id` (`apps/api/prisma/schema.prisma:1293-1333`).
- Exists: `postStockEntries` posts signed deltas in the caller's transaction. It opens a month
  without a row from the latest earlier balance, moves every later month by the same delta, and
  refuses a negative balance (`apps/api/src/lib/stock-ledger.ts:233-301`). Its lock order is
  documented at `apps/api/src/lib/stock-ledger.ts:54-65`.
- Exists: `lockStockWarehouse` takes the Warehouse row FOR SHARE and returns `stock_role`; a
  `QC_INCOMING` Warehouse is refused for adjust (`apps/api/src/lib/stock-ledger.ts:68`,
  `apps/api/docs/application/inventory/fg/stock/README.md` → Adjust).
- Exists: the stock import is the current monthly count. It sets the absolute balance of one
  condition per item and location for one month, writes only that month, and names the movement
  `Stock Opname <month> <year>` (`apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:25-27`,
  `apps/api/docs/application/inventory/fg/stock/README.md` → Import pipeline). The template has
  one column per active non-QC Warehouse of the type (`.../fg/stock/import/import.service.ts:76-78`).
- Exists: the exact-month rule. Every stock read uses the rows of its own month; a month without
  a row reads 0 and shows "Belum SO bulan ini". The user chose a stock count at the start of
  every month instead of a month-opening job (`docs/modules/inventory/rm-stock/README.md` Purpose,
  BR1, BR8, BR10; decision 2026-11-13).
- Exists: manual adjust of GOOD (IN/OUT), one step, no approval, no Warehouse scope, within the
  current month and the 6 months before it (`apps/api/docs/application/inventory/fg/stock/README.md`
  → Adjust; keys `inventory:fg-stock:write`, `inventory:rm-stock:write`,
  `packages/shared/src/rbac/permissions.ts:53`, `:63`).
- Exists: live postings into Warehouses outside the count: QC handover to an RM or FG Warehouse
  (`QCHandover`, `apps/api/prisma/schema.prisma:3061-3110`), QC issue, FG reject, adjust, and import
  (`postStockEntries` callers in `apps/api/src/modules/application/{inventory,qc}/`).
- Exists: Warehouse access scope. `warehouse:read` = every Warehouse; `warehouse:read:<slug>` =
  one Warehouse; `warehouse:stock:read` shows the stock section of a readable Warehouse
  (`docs/modules/warehouse/access-scope/README.md` BR2, BR9, BR16). The levels "Operator" and
  "Admin stok" were left for the change that adds stock transactions (same README, Q21, Q23).
- Exists: document patterns to reuse: the stock condition document with a monthly number,
  idempotency key, request hash, reversal, and attachments (`StockConditionDocument`,
  `StockDocumentSequence`, `apps/api/prisma/schema.prisma:1335-1378`, `:2004-2012`); the QC
  handover with revision and two-step approval (`QCHandover`, `QCApproval`).
- Exists (development data, 2026-11-22): 8 active Warehouses: 4 `FINISH_GOODS`, 3
  `RAW_MATERIAL`, 1 `QC_INCOMING` (`gudang-qc`, both types); 374 active FG and 451 active RM. In
  the last 60 days the movements are `Stock Opname Oktober 2026` (1,462), `Stock Opname November
  2026` (1,175), and `adjust so` (346).
- Exists: RBAC gives every registry key one level (Lihat, Kelola, Penuh) as data in
  `packages/shared/src/rbac/permission-levels.ts` (for example `qc:handover:approve-rm` is
  `full`, `:184`) and its prerequisites in `permission-dependencies.ts` (`:90-92`); the editor
  selects a level per scope and adds prerequisites (`docs/modules/rbac/README.md` BR1–BR7).
- Exists: the approval standard: any holder of the approve key decides, except the creator and the
  submitter, with no rank or Division hierarchy (`docs/modules/purchase/receipt-flow/README.md`
  BR11; plan `docs/plans/2026-11-22-po-approval-general.md`).
- Not found: a stock opname document, a count sheet, a posting block or freeze per Warehouse, a
  recount, and an approval of stock differences.
- Practice: SAP physical inventory uses a document per count. A posting block stops goods
  movements for the counted items. A recount creates a new document that refers to the first
  one. The difference posting runs for every item, also with no difference; the count is complete
  only after it. Tolerances can limit the postable difference per document or item (SAP Help,
  "Posting Inventory Differences",
  <https://help.sap.com/saphelp_46c/helpdata/EN/fd/45c4ed9d6411d189b60000e829fbbd/content.htm>;
  SAP Learning, "Analyzing and Posting Differences",
  <https://learning.sap.com/courses/exploring-foundations-of-physical-inventory-in-sap-s-4hana-cloud-private-edition/analyzing-and-posting-differences>).
- Practice: Odoo records a counted quantity and posts the difference on Apply. Moves between
  the count and the Apply change the on-hand quantity, so the count no longer matches it
  (Odoo docs, "Inventory adjustments",
  <https://www.odoo.com/documentation/saas-15.3/applications/inventory_and_mrp/inventory/management/inventory_adjustments/count_products.html>).
- Practice: the GAO guide on physical counts lists segregation of duties, blind counts, and the
  approval and referral of adjustments as key factors (GAO-02-447G,
  <https://www.govinfo.gov/content/pkg/GAOREPORTS-GAO-02-447G/html/GAOREPORTS-GAO-02-447G.htm>).
  Custody and record keeping are separated, and every difference is investigated and explained
  (University of Colorado, Inventory internal controls,
  <https://www.colorado.edu/controller/policies/guide/ch-11-inventory/internal-controls>).
- Recommendation: one opname document per Warehouse and month that snapshots the system
  quantity, records the count, and posts the difference through `postStockEntries` after
  approval by another user. The questions below decide the details.

### Codebase findings (revision 2026-12-28)

- Preview: `count/count.service.ts:282` `previewItemCounts` already returns every valid row
  (`line_id`, `sku`, `counted_qty`) and `valid_count`; the dialog renders only the counts and
  the rejected rows (`apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx:185`).
- Blind count: `stock-opname.shared.ts:175` `isResultHidden` is true for COUNTING round 1 and
  for a cancel before the first finish. Round 2 and later (after "Kembalikan") show the result.
- Status after finish and after a count change in COUNTED or WAITING_APPROVAL:
  `count/count.service.ts:197` and `:351` choose WAITING_APPROVAL only when `outside_count > 0`.
- Tolerance: `stock-opname.shared.ts:115` `itemResult`; a Warehouse tolerance is 0 to 100 %
  (`warehouses_opname_tolerance_pct_check`), so with 100 % a −100 % difference is within.
- Approve body: `RequestApproveStockOpnameSchema` holds only `idempotency_key`
  (`packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts:139`). The approve dialog
  text: `components/detail/dialogs.tsx:115`.
- BR60 (`docs/modules/warehouse/item-stock/README.md`): the PJ of an ITEM opname may approve it
  with the approve key. The new confirmation applies to that approver too.
- Incident evidence (read-only prod checks, 2026-12-28): nginx log 16:08:38 WIB preview, 16:08:41
  "Terapkan"; posting and ledger match the saved counts exactly (no backend fault).
- Practice: counts are blind for the counter; differences above a threshold get a recount or a
  supervisor review before the adjustment, and the approver and the reason are recorded
  (Cleverence, warehouse cycle count best practices,
  <https://www.cleverence.com/amp/articles/for-business/warehouse-cycle-count-best-practices-4827/>;
  Racklify, cycle count variance,
  <https://racklify.com/encyclopedia/when-numbers-dont-match-understanding-cycle-count-variance/>;
  GAO-02-447G above). Thresholds vary by item class and company risk; no single standard
  sets the number.

### Weak points of the revision (2026-12-28)

1. A warning at the upload in round 1 shows the system quantity indirectly and breaks BR10.
   The warning therefore lives at the approval and in the round 2+ preview (user, Q-R1).
2. A preview list helps only when the PJ compares it with the count sheet. It does not prove
   the file is right; the approval confirmation is the second control.
3. The 100 % threshold is a fixed number without a source for this company ([Guessing], user
   accepted, Q-R2).

### Weak points of the request

1. Exact-month rule versus a partial count. A stock read of a month uses only that month's rows
   (`rm-stock` BR1, BR10). An opname that counts some items leaves every other item at 0 with
   "Belum SO bulan ini". A partial (cycle) count therefore needs a rule for the items it skips.
2. Moves during the count. QC handover, QC issue, FG reject, adjust, and import post into a
   Warehouse at any time. A difference computed at post time against the live balance counts a
   move twice or loses it (Odoo practice above). The count needs a snapshot, a freeze, or both.
3. Two paths to the same balance. If the CSV import and the manual adjust stay open for
   Warehouses, a user can bypass the opname approval. Keeping them weakens the control.
4. Approval was deferred. The access-scope change left stock adjustment approval out of scope
   (Q23). This change brings it back: the user decides it now.
5. Volume. One FG Warehouse can hold 374 items and one RM Warehouse 451 items. A count entered
   row by row on a screen is slow; the entry method matters.

## Actors and permissions

Every key below follows the Role's Warehouse scope
(`warehouse:read` = all Warehouses, `warehouse:read:<slug>` = the named ones; access-scope BR2,
BR16). A Warehouse outside the scope answers 404.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Opname user | Read opname plans and documents | `warehouse:opname:read` (Lihat) | its Warehouses | implemented |
| Opname planner and PJ SO | Create, edit, cancel a plan; as the PJ named in the plan: start, count (screen or CSV), finish, post within the tolerance, cancel | `warehouse:opname:write` (Kelola) | its Warehouses | implemented |
| Opname approver | Approve (post) or return an opname with an item outside the tolerance; never as the PJ of that opname | `warehouse:opname:approve` (Penuh) | its Warehouses | implemented |
| Tolerance administrator | Change the tolerance % of a Warehouse | `warehouse:opname:tolerance` (Penuh) | its Warehouses | implemented |
| RBAC administrator | Give the new keys to a Role in the existing RBAC editor | `system:role:manage` | Roles it may edit | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Opname plan per `STANDARD` Warehouse: schedule, stock period, PJ, tolerance copy.
- Count document: snapshot, Warehouse freeze, blind count, count entry on screen and by CSV
  (template with the items of the Warehouse), finish, difference %, accuracy, tolerance check,
  approval or return, posting through the stock ledger, cancel.
- Tolerance % per Warehouse, changed through a new RBAC key.
- New registry keys `warehouse:opname:{read,write,approve,tolerance}` with their RBAC levels and prerequisites.
- Removal of the FG and RM stock CSV import in Inventory (the count CSV replaces it).

Out of scope:
- Outlet stock opname: integration clients own outlet stock (user, 2026-11-22).
- `QC_INCOMING` Warehouses: only QC documents change their balances (FG stock README → Out of scope).
- Stock adjust with a Berita Acara and an approval: a separate change after this one (user, Q20).
  The manual adjust stays one step until then.
- REJECT and HOLD counts: GOOD only (user, Q14).
- Reversal of a posted opname (user, Q15).
- An as-of stock read and a month-opening job (user, Q13).
- A cycle (partial) count (user, Q1).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An opname runs only for a `STANDARD` Warehouse that the actor can read. An outlet or a `QC_INCOMING` Warehouse is refused. | User 2026-11-22; FG stock README | service | implemented |
| BR2 | Every opname starts as a plan with one Warehouse, a scheduled date, a stock period, and one PJ: an Account whose Role holds `warehouse:opname:write` and can read that Warehouse. | User Q7, Q12, Q13, Q8 (revised) | service + form | implemented |
| BR3 | The stock period of a plan is the count month or the month after it. The count month is the Asia/Jakarta month of "Mulai hitung". The plan stores the period month: create and edit check it against the month of the scheduled date; "Mulai hitung" checks it again against the count month and refuses a period that no longer fits. | User Q13; design 2026-11-22 | shared schema + service | implemented |
| BR4 | A plan copies the tolerance % of its Warehouse when it is created. The plan never changes it; a later change of the Warehouse setting does not reach an existing plan. | User Q23 | service | implemented |
| BR5 | A plan can be edited (date, period, PJ) or cancelled only before "Mulai hitung". | User Q18 | service | implemented |
| BR6 | A Warehouse has at most one active opname: counting, counted, or waiting for approval. | User Q18 | service + DB constraint | implemented |
| BR7 | Only the PJ of the plan, or a system position, starts the count, enters counts, finishes the count, and posts. "Mulai hitung" opens on or after the scheduled date (Asia/Jakarta). | User Q7, Q18 | service | implemented |
| BR8 | "Mulai hitung" takes the snapshot: every active item of the Warehouse type (FG for `FINISH_GOODS`, RM for `RAW_MATERIAL`), each with its GOOD ledger balance of the count month as the system quantity: the count month row, else the latest earlier row, else 0. | User Q1, Q2, Q14; design answer 2026-11-22; `stock-ledger.ts:263-265` | service | implemented |
| BR9 | From "Mulai hitung" until the posting or the cancel, every other stock posting into that Warehouse is refused with 409; the message names the opname. Other Warehouses are not affected. | User Q2, Q6 | stock ledger guard | implemented |
| BR10 | While the opname is counting for the first time, no screen, API response, or CSV template shows the system quantity, the difference, or the difference %. An opname cancelled before its first "Selesai hitung" keeps them hidden. | User Q11; GAO-02-447G; user 2026-11-22 (security finding L6) | service + FE | implemented |
| BR11 | The PJ enters a counted quantity per item on the screen or by a CSV upload. The CSV template lists every item of the opname with its code and name and an empty count column. A later value of the same item replaces the earlier one. | User Q5, Q12 | service + FE | implemented |
| BR12 | A counted quantity is 0 or more: FG a whole number up to 1,000,000,000; RM up to two decimals, within the RM stock quantity limit. | `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts:17-22`; import schemas | shared schema | implemented |
| BR13 | "Selesai hitung" needs a counted quantity for every item (0 allowed). After it, the system quantity, the difference, the difference %, and the accuracy show. | User Q1, Q10, Q11 | service | implemented |
| BR14 | Difference = counted − system. Difference % = difference / system × 100, rounded to two decimals. System 0 and counted 0 is 0 %. System 0 and counted above 0 is outside every tolerance. | User Q10 | service | implemented |
| BR15 | An item is within the tolerance when the absolute difference % is at most the tolerance % of the opname. With tolerance 0 %, only an item without a difference is within. | User Q9, Q10, Q23 | service | implemented |
| BR16 | Accuracy = items without a difference / all items × 100, rounded to two decimals. | User Q10 | service | implemented |
| BR17 | When every item is within the tolerance, the PJ posts at once. When one item is outside, "Selesai hitung" moves the opname to waiting for approval. | User Q9 | service | implemented |
| BR18 | A holder of `warehouse:opname:approve` who can read the Warehouse approves, which posts, or returns the opname to counting with a note. The PJ of an opname never approves it (pattern of `docs/modules/purchase/receipt-flow/README.md` BR11). | User Q9, Q17 (revised), Q21 | service | implemented |
| BR19 | A returned opname is counting again: the freeze stays, the PJ changes counts and runs "Selesai hitung" again. | User Q21 | service | implemented |
| BR20 | The posting puts each item's difference into the count month through the stock ledger in one transaction and one posting group, and writes the count month row of every item. A difference of 0 writes no movement. | User Q1, Q13; `rm-stock` BR6; `stock-ledger.ts:233-237` | service (`postStockEntries`) | implemented |
| BR21 | When the stock period is the month after the count month, the posting also writes the period month row of every item with its counted quantity. A later posting into the count month moves that row too (ledger rule). | User Q13 | service | implemented |
| BR22 | The posting ends the freeze. A posted opname is final: no edit, no reversal. A fix is a new plan (recount) or an adjust. | User Q15 | service | implemented |
| BR23 | The PJ or an approver can cancel a started opname before the posting, with a reason. The cancel posts nothing and ends the freeze. | User Q15; ASSUMPTION (who cancels) | service | implemented |
| BR24 | Each Warehouse has one tolerance %, 0 by default (every difference then needs approval). Only a holder of `warehouse:opname:tolerance` who can read that Warehouse changes it. | User Q21, Q22, Q23 | service | implemented |
| BR25 | The FG and RM stock CSV import of Inventory is removed. The count CSV of an opname replaces it. The manual adjust stays. | User Q4, Q5 | route removal + FE | implemented |
| BR26 | The four opname keys live in the RBAC registry with their levels in `permission-levels.ts` (read Lihat, write Kelola, approve and tolerance Penuh) and their prerequisites in `permission-dependencies.ts` (each needs `warehouse:read`, met by a `warehouse:read:<slug>` key; write, approve, and tolerance also need `warehouse:opname:read`). No new level ladder: the Warehouse Cakupan + Level editor is unchanged. Like the transfer keys (`docs/modules/warehouse/transfer/README.md` BR32, BR33), the opname keys are in `WAREHOUSE_ACCESS_REQUIRED_KEYS`: the Role editor never adds `warehouse:read` for them, and without Warehouse access no opname key can be newly selected. | User Q8, Q17, Q22 (revised 2026-11-22), user 2026-11-22 (transfer merge); `docs/modules/rbac/README.md` BR1, BR3, BR7 | shared registry + RBAC editor | implemented |
| BR27 | Every plan create, edit, cancel, start, count upload, finish, return, approve, post, and tolerance change writes the activity log. | AGENTS.md backend rules | controller | implemented |
| BR28 | The count CSV preview lists every valid row with its line, SKU, item name, and counted quantity, searchable by SKU or name, before "Terapkan". In COUNTING round 1 it shows no system quantity, difference, or extreme mark (BR10). | User Q-R1, Q-R4 (2026-12-28) | service + FE | implemented |
| BR29 | An item has an extreme difference when it is counted and either its system quantity is 0 and its counted quantity is above 0, or the absolute difference % (BR14) is 100 or more. A counted 0 against a system quantity above 0 (−100 %) is extreme. | User Q-R2, Q-R6 (2026-12-28) | service | implemented |
| BR30 | "Selesai hitung" and a count change in COUNTED or WAITING_APPROVAL move the opname to WAITING_APPROVAL when one item is outside the tolerance or has an extreme difference. The PJ posts at once only when every item is within the tolerance and none is extreme. A post of an opname with an extreme item is refused with 409. Refines BR17. | User Q-R7 (2026-12-28) | service | implemented |
| BR31 | When the result is visible (round 2 and later), the count CSV preview also shows per valid row the system quantity, the difference, and the extreme mark. | User Q-R1 (2026-12-28) | service + FE | implemented |
| BR32 | The detail summary and the approve dialog show the number and the list of extreme items. The approve request carries the number of extreme items the approver confirmed. The server refuses the approve with 422 when the opname has extreme items and the confirmed number differs from its own count. The approve dialog enables "Approve" only after the approver ticks the confirmation. | User Q-R3, Q-R5 (2026-12-28) | service + shared + FE | implemented |
## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given the `QC_INCOMING` Warehouse `gudang-qc`, when a planner creates a plan for it, then 400 and no plan | opname plan form | service test |
| AC2 | BR1 | Given a Role with only `warehouse:read:gfg-sby` and `warehouse:opname:write`, when it creates a plan for `gfg-bdg`, then 404 | - | route test |
| AC3 | BR2 | Given an Account whose Role lacks `warehouse:opname:write`, or cannot read `gfg-sby`, when a planner names it as PJ of a `gfg-sby` plan, then 422 on the PJ field | plan form | service test |
| AC4 | BR3 | Given a plan scheduled on 2026-11-28, when the planner sets the period to January 2027, then 422 | plan form | shared schema + service test |
| AC5 | BR4 | Given `gfg-sby` tolerance 2 % and a plan created, when the administrator sets `gfg-sby` to 5 %, then the plan still shows 2 % | plan detail | service test |
| AC6 | BR5 | Given a started opname, when the planner edits its PJ, then 409 | plan detail | service test |
| AC7 | BR6 | Given `gfg-sby` has an opname waiting for approval, when its other plan starts, then 409 and nothing changes | plan detail | service test |
| AC8 | BR6 | Given two plans of `gfg-sby`, when both PJs click "Mulai hitung" at the same time, then one starts and the other gets 409 | - | race test |
| AC9 | BR7 | Given a plan scheduled for 2026-11-30, when its PJ starts it on 2026-11-29 (Asia/Jakarta), then 409 | plan detail | service test |
| AC10 | BR7 | Given a plan with PJ A, when Account B with `warehouse:opname:write` for the same Warehouse enters a count, then 403 | count screen | route test |
| AC11 | BR8 | Given `gfg-sby` with 3 active FG and GOOD balances 200, 50, and 0 in November, when the PJ starts in November, then the opname has 3 items with system quantities 200, 50, and 0 | count screen | service test |
| AC12 | BR9 | Given an opname counting at `grm-kdn`, when a QC handover posts into `grm-kdn`, then 409 with the opname number; an adjust at `grm-prd` still succeeds | - | service test |
| AC13 | BR9 | Given an opname at `grm-kdn` posted, when the QC handover is sent again, then it posts | - | service test |
| AC14 | BR10 | Given an opname counting for the first time, when the PJ opens the detail or downloads the template, then no system quantity, difference, or % is in the response or the file | count screen | route test + QA black box |
| AC15 | BR11 | Given an opname with FG `F1`, when the PJ uploads a CSV with `F1` = 12 and then enters 15 on the screen, then `F1` is 15 | count screen | service test |
| AC16 | BR11 | Given an opname without FG `F9`, when the CSV has a row `F9`, then that row is refused in the preview and the other rows apply | count CSV | service test |
| AC17 | BR12 | Given an FG item, when the PJ enters 12.5, then 422; given an RM item, when the PJ enters 12.555, then 422 and 12.55 is accepted | count screen | shared schema test |
| AC18 | BR13 | Given 3 items and 2 counted, when the PJ clicks "Selesai hitung", then 422 naming the uncounted item | count screen | service test |
| AC19 | BR14 | Given system 200 and counted 196, when the count is finished, then difference −4 and −2.00 % | review screen | service test |
| AC20 | BR14 | Given system 0 and counted 5, when the count is finished, then difference 5 and the item is outside the tolerance (tolerance 2 %) | review screen | service test |
| AC21 | BR15 | Given tolerance 2 %, system 200: counted 196 (−2.00 %) is within; counted 195 (−2.50 %) is outside | review screen | service test |
| AC22 | BR15 | Given tolerance 0 %, system 200 and counted 199 (−0.50 %), then the item is outside | review screen | service test |
| AC23 | BR16 | Given 3 items with differences −4, 0, and 0, then the accuracy is 66.67 % | review screen | service test |
| AC24 | BR17 | Given every item within the tolerance, when the PJ clicks "Selesai hitung", then the PJ can post and the posting needs no approver | review screen | service test |
| AC25 | BR17 | Given one item outside the tolerance, when the PJ clicks "Selesai hitung", then the opname waits for approval and the PJ's post gets 409 | review screen | service test |
| AC26 | BR18 | Given an opname waiting for approval whose PJ also holds `warehouse:opname:approve`, when the PJ approves, then 403 | approval screen | route test |
| AC27 | BR18 | Given an approver of `gfg-sby`, when it approves the waiting opname, then it posts | approval screen | service test |
| AC28 | BR19 | Given an approver returns the opname with a note, then the status is counting, the note shows to the PJ, and a QC handover into the Warehouse still gets 409 | count screen | service test |
| AC29 | BR20 | Given the period is the count month (November), items: system 200 counted 196, system 50 counted 50, system 0 counted 0, when it posts, then November GOOD rows are 196, 50, and 0, one movement (−4), and one posting group | - | service test |
| AC30 | BR21 | Given the count starts on 2026-11-28 with period December, system 100 counted 90, when it posts, then November is 90 and December is 90; when a QC handover of +20 posts into November on 2026-11-29, then November is 110 and December is 110 | - | service test |
| AC31 | BR22 | Given a posted opname, when anyone edits a count or cancels it, then 409 | document detail | service test |
| AC32 | BR23 | Given a started opname, when the PJ cancels with a reason, then no balance changes and a QC handover into the Warehouse posts | document detail | service test |
| AC33 | BR24 | Given a Role with `warehouse:opname:approve` but without `warehouse:opname:tolerance`, when it changes the tolerance of `gfg-sby`, then 403 | Warehouse detail | route test |
| AC34 | BR24 | Given a new Warehouse, then its tolerance is 0 % | Warehouse detail | service test |
| AC35 | BR25 | When a client calls the old FG or RM stock import endpoints, then 404, and the sidebar and the Inventory stock screens show no import link | Inventory stock | route test + visual |
| AC36 | BR26 | Given a Role with the scope "Gudang tertentu" `gfg-sby`, when the administrator selects `warehouse:opname:approve`, then the editor adds `warehouse:opname:read` only. The Role holds no `warehouse:read`, and the level shows Kustom (RBAC AC3). With the level Penuh, the four opname keys are selected, still without `warehouse:read`. Given "Tidak ada akses", the opname controls are disabled and no key changes | RBAC editor | shared test + FE logic test + UI test |
| AC37 | BR27 | Given any write of BR27, then one activity log row names the actor, the opname number, and the action; an idempotent replay writes none | - | route test |
| AC38 | BR8 | Given RM `R1` at `grm-kdn` with GOOD October 100 and no November row, when the PJ starts in November, then `R1` has system quantity 100; counted 90 and posted → November 90, one movement −10 | count screen | service test |
| AC40 | BR10 | Given an opname that the PJ started, counted, and cancelled before "Selesai hitung", when the PJ opens its detail or items, then no system quantity, difference, %, or accuracy is in the response | document detail | route test |
| AC39 | BR3 | Given a plan scheduled 2026-11-28 with period November, when its PJ starts it on 2026-12-01, then 409 `STOCK_OPNAME_PERIOD_INVALID` and the plan stays planned | plan detail | service test |
| AC41 | BR28 | Given an opname in COUNTING round 1 with items `HTMEX-IRR` and `PB2E-GOR`, when the PJ previews a CSV with `HTMEX-IRR,2100` and `PB2E-GOR,12995`, then the preview lists line 2 `HTMEX-IRR` with its name and 2100 and line 3 `PB2E-GOR` with 12995, and the response has no system quantity or difference | Upload CSV dialog | service test + UI test |
| AC42 | BR28 | Given the preview of AC41, when the PJ searches "PB2E", then only the `PB2E-GOR` row shows; "Terapkan" still saves both valid rows | Upload CSV dialog | UI test |
| AC43 | BR29 | Given system 0 and counted 12,995, then the item is extreme; given system 2,100 and counted 4,200 (+100 %), then extreme; given system 2,100 and counted 0 (−100 %), then extreme; given system 2,100 and counted 4,199 (+99.95 %), then not extreme; given system 0 and counted 0, then not extreme | - | service test |
| AC44 | BR30 | Given a Warehouse with tolerance 100 % and an opname whose only difference is system 50, counted 0 (−100 %, within the tolerance), when the PJ runs "Selesai hitung", then the status is WAITING_APPROVAL | document detail | service test |
| AC45 | BR30 | Given an opname in COUNTED with every item within the tolerance, when the PJ corrects one item to an extreme count, then the status is WAITING_APPROVAL, and a post with the old dialog key answers 409 | document detail | service test |
| AC46 | BR31 | Given an opname returned to counting (round 2) with `HTMEX-IRR` system 0, when the PJ previews `HTMEX-IRR,12995`, then the row shows system 0, difference 12,995, and the extreme mark | Upload CSV dialog | service test |
| AC47 | BR32 | Given an opname in WAITING_APPROVAL with 2 extreme items, when the approver approves with confirmed count 2, then it posts; with confirmed count 0 or 1, or without the field, then 422 and nothing posts | document detail | route test |
| AC48 | BR32 | Given an opname in WAITING_APPROVAL with 0 extreme items, when the approver approves without the field or with 0, then it posts | document detail | route test |
| AC49 | BR32 | Given an opname with 2 extreme items, when the approver opens "Approve", then the dialog lists both items (SKU, name, system, counted, difference) and "Approve" stays disabled until the confirmation is ticked | Approve dialog | UI test |

QA scope: report needed: black box AC1–AC40, white box BR1–BR27. Revision 2026-12-28: black box AC41–AC49, white box BR28–BR32.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Server-computed values | The client sends `system_qty`, `difference`, `tolerance`, or `status` in a body | 422 `VALIDATION_ERROR` (strict object); the server computes them | S10, BR4, BR14 | shared schema + route test | implemented |
| AB2 | Double post | The same post or approve sent twice, or in parallel | One posting; the second gets the same result or 409; balances move once | S11, BR20 | race test | implemented |
| AB3 | Freeze bypass | Adjust, QC handover, or FG reject into a frozen Warehouse, also in parallel with "Mulai hitung" | The posting either commits before the snapshot (and is in it) or gets 409 | D12–D14, BR8, BR9 | held-lock race test | implemented |
| AB4 | Cross-scope read | An actor with another Warehouse's scope requests an opname id or slug | 404 `NOT_FOUND`; absent from the list | S09, BR1 | route test | implemented |
| AB5 | Self approval | The PJ, who also holds `warehouse:opname:approve`, approves its own opname | 403 | BR18 | route test | implemented |
| AB6 | Blind count leak | The PJ reads the detail, the list, the CSV template, or an export while counting | No system quantity or difference in any response | BR10 | route test | implemented |
| AB7 | Non-PJ count | Another Account with `warehouse:opname:write` uploads counts | 403 | BR7 | route test | implemented |
| AB8 | CSV formula injection | A code or name that starts with `=`, `+`, `-`, or `@` in the template or upload | Written with a leading `'`; the upload strips it | S18 | service test | implemented |
| AB9 | Tolerance loosening | A planner changes the tolerance in a plan body, or an approver without the tolerance key changes the setting | 422 for the body field; 403 for the setting | BR4, BR24 | route test | implemented |
| AB10 | Blind count leak through the preview | The PJ previews a CSV in COUNTING round 1 to read the extreme mark or the system quantity | No system quantity, difference, or extreme mark in the preview response | BR10, BR28 | route test | implemented |
| AB11 | Approve without the check | A client calls approve directly without the confirmed number, or with a guessed number, on an opname with extreme items | 422; nothing posts; the confirmed number must equal the server count | BR32 | route test | implemented |
| AB12 | Extreme bypass through the PJ post | The PJ posts an opname that holds an extreme item (a stale COUNTED status or a race with a correction) | 409; nothing posts | BR30 | service test | implemented |
## SOP decisions

| Choice | Decision | Rule ID |
|---|---|---|
| Delete strategy | Never deleted: a plan ends `CANCELLED` or `POSTED`; items and decisions stay ([data.md](data.md#delete-strategy-d11)) | D11, S13 |
| Ownership scope | Rows follow the Warehouse scope; outside it 404 and absent from the list. PJ actions check the PJ account | S05, S09 |
| Queue job or direct call | In the request: start, counts, CSV preview, posting (at most about 450 items, batch statements) | J01, J02 |
| List pagination | Opname list paged, 25, at most 500 (ADR 0026); item table infinite and virtual, take 100 | D10, FD04 |
| Concurrency | Opname row `FOR UPDATE`, Warehouse `FOR NO KEY UPDATE` at start, share lock for posting; partial unique index for one active opname | D12–D14 |
| Freeze | Guard inside `postStockEntries`, exempt only for the opname's own posting ([flow.md](flow.md#freeze-guard-br9)) | D13, BR9 |
| Server-computed fields | System quantity, difference, %, accuracy, tolerance copy, status: never from the client; strict bodies | S10 |
| Idempotency | Plan create, post, and approve carry an `idempotency_key` with a stored request hash; a replay returns the first result; another payload gets 409 | S11 |
| Contract compatibility | New endpoints; additive field on the Warehouse detail; the stock import endpoints are removed with their only client | H06 |
| CSV safety | Template escapes formula cells; upload strips one leading `'`; 1 MB, 2,000 lines | S18 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-22, Q19 |
| C2 | Actors, permissions, scope | Clear | user Q7, Q8, Q17, Q22, Q23; access-scope BR2, BR16 |
| C3 | Scope and non-goals | Clear | user 2026-11-22, Q1, Q4, Q5, Q14, Q15, Q20 |
| C4 | Rules and examples | Clear | BR1–BR32, AC1–AC49 (BR28–BR32 and AC41–AC49: revision 2026-12-28, Q-R1–Q-R7) |
| C5 | Data, lifecycle, delete strategy | Clear | Q15 (posted is final, S13), Q18 (edit or cancel before start); a plan is cancelled, never deleted (ASSUMPTION A6) |
| C6 | States and transitions | Clear | Q9, Q18, Q21: planned → counting → (counted ready to post \| waiting approval → counting) → posted; planned or started → cancelled |
| C7 | UX flow and list mode | Clear | Q16 (paged list, infinite virtual items); screens in `ui.md` (design) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB12, AC8, AC12, AC30, AC43–AC48 |
| C9 | Integrations and background work | Clear | count CSV (Q5, Q12); integration API untouched (outlets only); queue need decided in design (ASSUMPTION A7) |
| C10 | Non-functional, privacy, compliance | Clear | up to 451 items per opname (dev data); no personal data beyond Account names; activity log (BR27) |
| C11 | Impact on modules and the contract | Clear | findings: `stock-ledger.ts` freeze guard, FG and RM stock import removal, QC handover/issue and FG reject callers, warehouse registry and editor |
| C12 | Terminology | Clear | user: "stock opname (SO)", "PJ SO", "plan", "toleransi"; `docs/product-context.md` gets them in design |
| C13 | Completion signal | Clear | AC1–AC39 and Q19 |

## Clarifications

### Session 2026-11-22

- Q: Which locations? → A: Warehouses only, no outlets; only Warehouse stock is live in ERP. (user)
- Q1: Which items does one opname count? → A: full count: every active item of the Warehouse
  type is on the document; each item needs a counted quantity (0 allowed), and each item gets
  its row for the month. (user, recommended default)
- Q2: How are stock moves during the count handled? → A: snapshot and freeze: the system
  quantity is taken at "Mulai hitung", and every other posting into the frozen stock is refused
  until the opname posts or is cancelled (SAP posting block). (user, recommended default)
- Q3: Who posts the difference? → A: one step: the counter posts; no second approver. (user)
  Risk recorded: no segregation of duties between count and record (GAO-02-447G key factor 5);
  the activity log and the document keep who posted.
- Q4: Do the stock CSV import and the manual adjust stay for `STANDARD` Warehouses? → A: not
  closed but moved: the import that now sits in Inventory moves into the stock opname, under
  the Warehouse scopes. New: an opname schedule (plan): a user creates the plan first; when the
  person in charge (PJ SO) clicks "count", the stock freezes. (user) Follow-up in round 2: what
  moves (import only or adjust too), what freezes (one Warehouse or all), and who is the PJ.
- Q5: What moves from Inventory into the opname? → A: the CSV import becomes the count entry of
  an opname: the PJ uploads the counted quantity per item into a counting opname. The CSV upload
  stays, because the migration period still has users with spreadsheets. It no longer sets the
  balance directly: the upload goes through the difference percentage and the opname approval,
  as the business standard does. The manual adjust stays in Inventory. (user) Conflict with Q3
  (one step): round 3 asks it.
- Q6: What freezes at "Mulai hitung"? → A: only the Warehouse of that opname. (user, recommended
  default)
- Q7: Who is the PJ SO? → A: the plan names one PJ (an Account). Only that PJ, or a system
  position, starts the count, enters the counts, and posts. The plan creator can be another
  user. (user, recommended default)
- Q8: Which access? → A (superseded by the revised Q8, Q17, Q22 below): a new level "Stock opname" in the Warehouse Cakupan + Level editor:
  new keys follow the Role's Warehouse scope; a "Gudang tertentu" Role runs an opname only in
  its Warehouses. Cumulative order: Lihat data < Lihat data + stok < Stock opname < Kelola
  master. (user, recommended default)
- Q9: Which approval rule (Q3 one step versus Q5 approval)? → A: tolerance based: when every
  item is within the tolerance, the PJ posts at once; when one item is outside it, the opname
  waits for another user with the approve key; the PJ cannot approve its own opname. Replaces
  Q3. (user, recommended default; SAP tolerance groups, GAO-02-447G)
- Q10: How are the percentage and the tolerance computed and set? → A: per item: difference %
  = (counted − system) / system × 100; system 0 with a counted quantity above 0 is outside the
  tolerance. One tolerance % for FG and one for RM, a global setting that an administrator
  changes; default 2%. The document also shows the accuracy = items without a difference /
  all items. (user, recommended default; the 2% default was labeled [Guessing]; industry range
  2–5%, <https://quickbooks.intuit.com/r/growing-complex-businesses/cycle-count/>)
- Q11: Blind count? → A: yes: while counting, the screen and the CSV template hide the system
  quantity; after "Selesai hitung" the system quantity, the difference, and the % show for the
  review and the posting. (user, recommended default; GAO-02-447G key factor 8)
- Q12: Can an opname start without a plan? → A: no: every opname comes from a plan; a plan can
  be created and started on the same day. Also: provide a CSV template for the count import;
  the PJ fills the data; the template already lists the FG or RM items of the Warehouse. (user)
- Q13: The count runs in November, but Forecast needs the December stock. Which solution? → A:
  a stock period in the plan: the count month or the next month. The posting puts the
  difference into the count month and opens the period month with the counted balance; later
  postings in the count month reach the period month through the ledger. The exact-month rule
  stays. (user, recommended default; `apps/api/src/lib/stock-ledger.ts:233-237`) Rejected: an
  as-of read (reverses the 2026-11-13 decision) and a month-opening job (rejected 2026-11-13).
- Q14: Which conditions are counted? → A: GOOD only; REJECT keeps its own documents. (user,
  recommended default; dev data: `STANDARD` Warehouses hold only GOOD, 2026-11-22)
- Q15: How is a wrong posted count fixed? → A: a posted opname is final; the fix is a new
  opname plan in the same month (recount) or an adjust. Cancel is possible only before the
  posting, and it ends the freeze. (user, recommended default) The user added: the stock adjust
  with a Berita Acara (BA) and an approval still comes. Round 5 asks whether it is part of this
  branch.
- Q16: List mode? → A: the opname plan and document list is paged, 25 per page; the item table
  of a document is infinite and virtual (up to 451 rows). (user, recommended default)
- Q17: Who approves an opname with items outside the tolerance? → A (superseded by the revised Q8, Q17, Q22 below): a new level "Approve SO"
  above "Stock opname" in the cumulative order: Lihat data < Lihat data + stok < Stock opname <
  Approve SO < Kelola master. It follows the Warehouse scope. The PJ never approves its own
  opname. (user, recommended default)
- Q18: Schedule and overlap? → A: one active opname (counting or waiting for approval) per
  Warehouse. "Mulai hitung" opens on or after the scheduled date. A plan can be edited or
  cancelled before the start. The freeze has no time limit; it ends at the posting or the
  cancel. (user, recommended default)
- Q19: Success signal? → A: every `STANDARD` Warehouse has a posted opname every month; no
  movement `Stock Opname <bulan>` comes from a direct import any more; the Forecast of the next
  month reads no 0 "Belum SO" for a Warehouse. (user, recommended default)
- Q20: Is the stock adjust with a Berita Acara and an approval part of this branch? → A: no, a
  separate change after the opname; it reuses the opname keys and approval pattern. (user,
  recommended default)
- Q21: What does an approver do when it does not agree? → A: return the opname to the PJ with a
  note; it is counting again and the freeze stays. (user, recommended default) The first answer
  also asked for a tolerance per Warehouse: Q23.
- Q22: Who changes the tolerance? → A: through RBAC: a separate permission key. (user)
- Q23: Which tolerance model? → A: a tolerance % per Warehouse, 0 % by default (every difference
  needs approval); a Role with the tolerance key changes it within its Warehouse scope; a plan
  copies it at create and keeps it. Replaces the global FG and RM setting of Q10. (user,
  recommended default)
- Q8, Q17, Q22 (revised): Which access model? → A: registry keys with the existing RBAC levels,
  not new levels in the Warehouse editor: `warehouse:opname:read` (Lihat), `warehouse:opname:write`
  (Kelola: plan, start, count, post within the tolerance, cancel), `warehouse:opname:approve`
  (Penuh), `warehouse:opname:tolerance` (Penuh). Prerequisites from `permission-dependencies.ts`;
  rows limited by the Warehouse scope; the approver is any approve-key holder except the PJ (PO
  BR11 pattern). Replaces the level answers of Q8 and Q17. (user, recommended default; L243)
- ASSUMPTION A1: the PJ or an approver of that Warehouse cancels a started opname, with a
  reason; the planner or the PJ cancels a plan before the start (BR23).
- ASSUMPTION A2: after a return (BR19) the counting screen shows the system quantity: the PJ
  has already seen it, so the blind count applies only to the first count (BR10).
- ASSUMPTION A3: the items of an opname are fixed at "Mulai hitung"; an FG or RM created or
  activated later is not on it and gets its rows from its own postings.
- ASSUMPTION A4: a `STANDARD` Warehouse with both types counts its FG and its RM items in one
  opname (one active opname per Warehouse, BR6). The development data has no such Warehouse.
- ASSUMPTION A5: the frozen postings are every caller of `postStockEntries` into that
  Warehouse: FG and RM adjust, FG reject and its reversal, QC handover receive and reverse into
  it. The integration API posts only at outlets and is not affected.
- ASSUMPTION A6: a plan is never deleted; it ends as cancelled or posted (D11, S13).
- ASSUMPTION A7: whether the count CSV upload and the posting of up to 451 items run in a BullMQ
  job or in one request is a design decision (J01).
- ASSUMPTION A8: the posting is allowed after the count month ends (for example started
  2026-11-28, posted 2026-12-02); the difference still goes to the count month, inside the
  6-month correction window of the stock ledger.
- ASSUMPTION A9: the movement reason of a posting is `Stock Opname <document number>`; the
  removal of the Inventory import (BR25) also ends the outlet columns of the FG import (0 outlet
  stock rows since October 2026 in the development data).

### Session 2026-11-22 (design)

- Q: Where does the snapshot take the system quantity? → A: the ledger balance of the count
  month: its row, else the latest earlier row, else 0. With the exact-month display value (0
  "Belum SO"), the posting would add the full count on top of the carried balance. Refines BR8;
  adds AC38. (user, recommended default)
- Q: How does the count CSV apply? → A: the server parses the file without a write and shows
  valid and rejected rows; "Terapkan" sends the valid rows to the same count save as the screen.
  (user, recommended default)
- Q: How does the screen save counts? → A: "Simpan hitungan" sends the changed rows in one
  request; the page warns before it loses unsaved rows. (user, recommended default)
- Q: Where are the screens? → A: a sidebar item "Stock Opname" under "Gudang", a list, and one
  detail page per opname; the tolerance sits on the Warehouse detail. (user, recommended default)
- Design decision (no question): start and posting run in the request, not in a BullMQ job
  (SOP decisions, J02). The plan stores the period month and "Mulai hitung" checks it again
  (BR3, AC39).

### Session 2026-11-22 (build)

- Q: The BE security review (L6) found that a cancel before "Selesai hitung" opened the system
  quantity, so a PJ could cancel, read it, and recount. Extend BR10? → A: yes, an opname cancelled
  before its first "Selesai hitung" keeps the result hidden; adds AC40. (user, recommended default)

- Q: PR #399 (warehouse transfer) made "Gudang" a sidebar group and added BR32: the Role editor never
  adds `warehouse:read` for a key that needs Warehouse access. Where does "Stock Opname" go, and do the
  opname keys follow BR32? → A: "Stock Opname" is a child of the group "Gudang" (Daftar Gudang, Transfer
  Stok, Stock Opname); the four opname keys join `WAREHOUSE_ACCESS_REQUIRED_KEYS`. Changes BR26 and AC36.
  (user, recommended defaults)

### Session 2026-12-28 (revision: count upload review and extreme differences)

- Q-R1: Where does the extreme-difference warning show, given BR10? → A: at the approval (detail
  and approve dialog) and in the upload preview of round 2 and later; never in round 1. (user,
  recommended)
- Q-R2: When is a difference extreme? → A: system 0 and counted above 0, or |difference %| ≥ 100;
  a fixed number in code. (user, recommended; [Guessing] for 100)
- Q-R3: What must the approver do for extreme items? → A: tick a required confirmation in the
  approve dialog. (user, recommended)
- Q-R4: What does the upload preview show? → A: a searchable table of every valid row: line, SKU,
  item name, counted quantity. (user, recommended)
- Q-R5: Does the server enforce the confirmation? → A: yes: the approve body carries the confirmed
  number of extreme items; the server compares it with its own count and answers 422 on a
  mismatch. (user, recommended)
- Q-R6: Is a counted 0 against system above 0 (−100 %) extreme? → A: yes. (user, recommended)
- Q-R7: Does an extreme item always force WAITING_APPROVAL, also with tolerance 100 %? → A: yes;
  refines BR17. (user, recommended)
- Q-D1 (design): How does the approve dialog list the extreme items? → A: every extreme item, 100 per
  page, largest absolute difference first; the checkbox enables after all pages are loaded. (user, recommended)
- Q-D2 (design): Item table filter and badge? → A: badge "Ekstrem", filter "Hanya selisih ekstrem", and the
  summary card "Selisih ekstrem", shown after the first finish. (user, recommended)

## Ready

Ready: 2026-11-22, user

Ready (revision 2026-12-28, count upload review and extreme differences): 2026-12-28, user. Implemented on `feature/so-upload-review` ([plan](../../../plans/2026-12-28-so-upload-review.md)); QA next.

Design 2026-11-22: [ui.md](ui.md) first, then [api.md](api.md), [data.md](data.md), and [flow.md](flow.md). The design
answers refine BR3 and BR8 and add AC38 and AC39; the start bundle repeats them for the user.

## Open questions

- None. The ASSUMPTION rows A1–A9 show in the Ready stop and the start bundle.
