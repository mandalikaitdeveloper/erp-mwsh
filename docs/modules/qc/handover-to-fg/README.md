> History: the handover and the pair (FG with a paired RM) are removed (handover 2026-12-14, pair in S12). This folder describes the old behavior. See [`docs/modules/item/release/`](../../item/release/README.md).

# QC — Handover to FG (Kertas Tester)

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: removed 2026-12-14 ([plan](../../../plans/2026-12-14-remove-qc-handover.md)); first implemented by [2026-10-22-kt-receive-to-fg](../../../plans/2026-10-22-kt-receive-to-fg.md). The handover code is gone; the forecast rules BR9 to BR12 ("Di QC") and the Kertas Tester pairing stay in force. A `Penyerahan` to an FG warehouse is back since 2026-12-16 with new rules: [lot-release](../lot-release/README.md) BR16, BR17.
Owner modules: purchase `apps/api/src/modules/application/purchase/po/`, qc `apps/api/src/modules/application/qc/handover/`, forecast `apps/api/src/modules/application/forecast/rm/`; contracts in `packages/shared/src/{purchase/po,qc/handover,forecast/rm}/`; web `apps/web/src/features/{purchase/po,qc/handover,forecast/rm}/`
Related: [Kertas Tester anchor groups](../../forecast/anchor-group/README.md) (BR8)

## Purpose

Kertas Tester (KT) are paper pieces cut by a local producer from imported Kertas Absorb (KA). A KT is bought as a raw material (RM) that is paired with a finished good (FG) through `paired_fg_id`. After QC the pieces are FG stock, not RM stock. This design lets a KT purchase order go to an FG warehouse: QC Incoming and the QC handover stay the same, and the handover receive posts the paired FG stock. The RM Recommendation also counts stock that is still in QC, so a purchase that waits in QC is not bought again.

## Codebase findings

- Exists: the PO destination is one RAW_MATERIAL STANDARD warehouse (`po.service.ts:2522-2540`); the web picker lists RAW_MATERIAL warehouses (`po-editor.tsx:155`).
- Exists: QC Incoming copies the PO destination onto the incoming and every lot (`qc/incoming/incoming.service.ts:400-415,580,851`); the handover must equal the lot destination (`handover.service.ts:289`), enforced by composite FKs (`schema.prisma` QCLot, QCHandoverItem; migration `20261019090000_qc_incoming`).
- Exists: the handover warehouse rule — source QC_INCOMING + RAW_MATERIAL, destination STANDARD + RAW_MATERIAL (`handover.service.ts:249-269`); receive posts RM −qty at the source and RM +qty at the destination (`:683-691`); reverse mirrors it (`:748-776`).
- Reuse: `postStockEntries` (`src/lib/stock-ledger.ts`) posts RM and FG entries in one call and lock order; FG accepts GOOD with whole quantities only (`:82-88`).
- Exists: Recommendation stock = RM GOOD outside QC_INCOMING warehouses (`forecast/internal/forecast.stock.shared.ts:42-62`, rule ST-08); open PO falls when QC Incoming creates the purchase receipt (`incoming.service.ts:797`, `purchase/internal/purchase.coverage.shared.ts`). Stock in QC is in neither number.
- Exists: Recommendation CSV and print use the column enum `RmPlanningColumnSchema` (`packages/shared/src/forecast/rm/rm-planning.schema.ts:16`), the API mapper (`rm-planning.report.shared.ts`), and the web print (`apps/web/src/features/forecast/rm/planning-report.ts`).
- Exists: the FG opening stock of the forecast sums every GOOD `fg_stocks` row with no location filter (`forecast.stock.shared.ts:12-34`), so FG received to an FG warehouse counts at once.
- Not found: any flow that turns RM stock into FG stock.
- Affected: QC Incoming create and the QC-warehouse update require a RAW_MATERIAL destination (`incoming.service.ts:396-417`, called at `:570`, `:641`). The handover editor takes its lots from the Incoming list and detail (`apps/web/src/features/qc/handover/components/handover-editor.tsx:106-113,181`). The PO and RM responses carry no pair (`rm.schema.ts:67-82`, `po.schema.ts:289-296`).
- Affected: a warehouse `type` can change after use (`warehouse.service.ts:196-214` locks only `stock_role`), so the posting kind of a reverse cannot be read from the warehouse.
- Exists: Recommendation print rounds to whole numbers (`apps/web/src/features/forecast/rm/planning-report.ts:12-13`).
- Recommendation: keep the RAW_MATERIAL path untouched. Add an FG destination only for a PO whose every item is a paired RM, keep the lot and FK chain as is (they hold any warehouse id), decide the kind once per lot at QC Incoming, and store the FG of each handover item at receive so the reverse posts exactly what the receive posted.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing | Choose an FG warehouse as the PO destination | existing PO write key of the category | category | implemented |
| QC / RM approver / receiver | Create, approve, receive, reverse a handover to an FG warehouse | existing `qc:handover:*` keys | all | implemented |
| PPIC | Read the "Di QC" column in Recommendation, CSV, and print | existing `forecast:rm:read` | all | implemented |

No new permission key (user decision 2026-10-22). Texts that say "gudang RM" become "gudang tujuan".

## Scope

In scope:
- PO destination: an FG warehouse (type FINISH_GOODS only, STANDARD) is allowed when every PO item is an RM with `paired_fg_id`.
- QC handover to that FG warehouse: receive posts RM GOOD −qty at the QC warehouse and FG GOOD +qty of the paired FG at the FG warehouse; reverse mirrors it.
- Recommendation "Di QC" for every RM: HOLD + GOOD in QC_INCOMING warehouses; it lowers the recommendation. Kertas Tester member stock adds its member RM in QC.
- CSV export and print of Recommendation; handover detail and print show the FG.

Out of scope:
- Direct PO receipt without QC (already blocked: `QC_RECEIPT_REQUIRED`).
- A conversion other than 1:1, and FG without a paired RM.
- A warehouse that is RAW_MATERIAL and FINISH_GOODS at once: it stays an RM destination (user decision).

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | A PO destination is a STANDARD warehouse that is RAW_MATERIAL, or FINISH_GOODS without RAW_MATERIAL ("FG warehouse"). A QC_INCOMING warehouse is never a destination. | service (create, update, submit) | replaced 2026-11-22 by [receipt flow BR7, BR8](../../purchase/receipt-flow/README.md#business-rules): a PO has no destination; QC picks the destination at the handover; the FG pair rule is checked there |
| BR2 | A PO with an FG warehouse destination holds only items whose RM has `paired_fg_id` and whose paired FG is not deleted. Adding another item, or choosing an FG warehouse for a PO with another item, answers 422 `PO_FG_DESTINATION_ITEM`. | service (create, update, submit, add to draft) | replaced 2026-11-22 by [receipt flow BR7, BR8](../../purchase/receipt-flow/README.md#business-rules): a PO has no destination; QC picks the destination at the handover; the FG pair rule is checked there For incomings of the arrival-document part B (`DIRECT`) the Kertas Tester goes to its FG warehouse at `Terima Fisik` (arrival-document BR13, BR15), without Penyerahan RM. |
| BR3 | QC Incoming create and the QC-warehouse update accept a PO destination that is RAW_MATERIAL or an FG warehouse (BR1); the incoming and every lot keep it, as today. The incoming stores `destination_kind` (`RM` or `FG`) once, at create, from the warehouse type; it never changes. Existing incomings are backfilled `RM`. A lot of an `FG` incoming is an "FG lot". The handover destination still equals the lot destination (FK). | service (`resolveWarehouses`) + column `qc_incomings.destination_kind` + FK | replaced 2026-11-22 by [receipt flow BR7, BR8](../../purchase/receipt-flow/README.md#business-rules): a PO has no destination; QC picks the destination at the handover; the FG pair rule is checked there |
| BR4 | A handover destination is a STANDARD warehouse that is RAW_MATERIAL or an FG warehouse. The handover kind is the `destination_kind` of its lots' incoming (all lots share one destination, so one kind); it is stored on the handover at create (`qc_handovers.destination_kind`, backfill `RM`). Receive and reverse use the stored kind and never read the warehouse type. | service + column `qc_handovers.destination_kind` | replaced 2026-11-22 by [receipt flow BR7, BR8](../../purchase/receipt-flow/README.md#business-rules): a PO has no destination; QC picks the destination at the handover; the FG pair rule is checked there |
| BR5 | Receive of an FG handover posts, per item, RM GOOD −qty at the QC warehouse and FG GOOD +qty of the paired FG at the FG warehouse, 1:1 (user decision), in one transaction and one posting group. The item stores the FG id it posted (`fg_id`, set once at receive). | service + `postStockEntries` + column `qc_handover_items.fg_id` | implemented |
| BR6 | An FG lot holds whole quantities only: QC Incoming receive, count, correction, and decision; QC Goods Issue, its return, settlement, and reversal; and the handover qty answer 422 `QC_FG_QTY_NOT_WHOLE` for a fraction. No silent rounding. | service | implemented |
| BR7 | The paired FG is read at receive under the lot locks. An RM without a pair, or a deleted FG, answers 409 `HANDOVER_FG_PAIR_INVALID`; nothing is posted. | service | implemented |
| BR8 | Reverse of an FG handover posts, per item, FG GOOD −qty of the stored `fg_id` at the destination and RM GOOD +qty at the QC warehouse. It never re-reads the pair or the warehouse type. Not enough FG GOOD answers 400 `STOCK_INSUFFICIENT` (existing ledger error). | service | implemented |
| BR9 | "Di QC" of an RM = HOLD + GOOD of that RM in QC_INCOMING warehouses, the exact read month (the same month rule as the stock, `forecast.stock.shared.ts:54`). REJECT is not counted. It is shown apart from the stock column; the stock column keeps ST-08. | forecast read | implemented |
| BR10 | Recommendation = max(0, total need + total safety − stock − total open PO − Di QC). Net stock and "Stok + Open PO" do not change. | forecast read | implemented; the open PO becomes the forecast Open PO without the received but not counted quantity (implemented, [arrival-document](../arrival-document/README.md) BR6) |
| BR11 | Kertas Tester member: member RM in QC whose incoming kind is `FG` counts like the FG it becomes, so its handover does not change the cover: member available = (FG stock + member RM in QC of kind FG) × multiplier + open PO. Member RM in QC of kind `RM`, and member RM stock, are not counted (anchor-group BR8: cut KT become FG stock; an RM destination for a KT is a setup mistake). The read month uses the exact-month RM in QC snapshot (BR9) less the HOLD + GOOD of member lots of kind `RM` received by the end of that month, so a later handover does not change a past month. The member row shows "Di QC" = member RM in QC of kind FG × multiplier. The anchor uses its own RM in QC (all kinds). | forecast read (anchor-group) | implemented |
| BR12 | CSV export and print of Recommendation have a column "Di QC" (`in_qc`); the default column set includes it after "Stok". It uses the same precision as the stock column (2 decimals in list and CSV; the print keeps its whole-number rule for every quantity column). | shared enum + report | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given a PO with KT items only, when the destination is an FG warehouse, then the draft saves and submits. Given one item without a pair, then 422 `PO_FG_DESTINATION_ITEM`. | service + route test |
| AC2 | Given a KT PO to an FG warehouse, when QC Incoming is created and receives 100, then a lot of RM HOLD 100 is in the QC warehouse with the FG warehouse as destination. Changing the QC warehouse of that incoming keeps the FG destination. | service test |
| AC3 | Given that lot decided GOOD 90 / REJECT 10, when a handover of 90 is received, then RM GOOD in QC falls by 90, FG GOOD of the paired FG rises by 90 at the FG warehouse, the item stores that `fg_id`, and no RM stock is posted at the FG warehouse. | service test |
| AC4 | Given AC3, when the RM pair changes and the warehouse type gains RAW_MATERIAL, then reverse still posts FG −90 of the stored FG and RM GOOD +90 in QC. | service test |
| AC5 | Given an FG lot, when QC Incoming receives 10.5, or counts or decides 10.5, or a Goods Issue takes 0.5, or a handover asks 10.5, then 422 `QC_FG_QTY_NOT_WHOLE`. An RM lot still accepts 10.5. | service test |
| AC6 | Given RM HOLD 60 and GOOD 30.25 and REJECT 10 in QC in October, then October "Di QC" = 90.25 and the recommendation falls by 90.25; the stock column is unchanged; November without a QC row shows 0 (exact month). | route test |
| AC7 | Given a KT member, yield 10, FG stock 0, need 400, and 100 member RM in QC of kind FG: multiplier 1 → uncovered 300, anchor sheets 30; multiplier 2 → member available 200, uncovered 200, sheets 20; multiplier 0.5 → available 50, uncovered 350, sheets 35. After a handover of the 100 to FG 1:1, each case gives the same numbers. The same 100 of kind RM is not counted. | service test |
| AC8 | Given Di QC 10.25, then the list and the CSV show 10.25 and the print shows 10, like the other quantity columns. | API report test + web print test |
| AC9 | Given a handover to an FG warehouse, then detail and print show the FG code and name next to the RM lot. | web UI test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Non-paired RM to FG | Add a normal RM to a PO whose destination is an FG warehouse | 422; nothing saved | BR2 | po destination test | implemented |
| AB2 | FG HOLD | Force FG posting from a HOLD lot | Only allocated GOOD is handed over (existing); FG is posted GOOD only | BR5 | handover receive test | implemented |
| AB3 | Double receive | Receive the same handover twice in parallel | One posting; the other 409 (existing version lock) | D12 | existing handover race test | implemented |
| AB4 | Reverse after FG issued | Reverse when the FG stock was already issued | 400 `STOCK_INSUFFICIENT`; nothing posted | BR8 | handover reverse test | implemented |
| AB5 | Pair changed after PO | Remove `paired_fg_id` before the receive | 409 `HANDOVER_FG_PAIR_INVALID` | BR7 | handover receive test | implemented |
| AB6 | Warehouse type changed after receive | Add RAW_MATERIAL to the FG warehouse, then reverse | Reverse posts the stored FG; no RM is created at the destination | BR8 | handover reverse test | implemented |
| AB7 | Fraction into FG | Count 10.5, or issue 0.5, on an FG lot to leave a remainder that never leaves QC | 422 at the count or the issue | BR6 | incoming count test, issue test | implemented |
| AB8 | Kind changed by warehouse edit | Add RAW_MATERIAL to the FG warehouse between incoming and receive | Receive still posts FG (stored kind) | BR3, BR4 | handover receive test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive contract: a new optional response field, a new error code, a new report column enum value | Old clients keep working |
| D13 | Three columns: `qc_incomings.destination_kind` and `qc_handovers.destination_kind` (enum `QCDestinationKind` RM/FG, NOT NULL, backfill RM) and nullable `qc_handover_items.fg_id` (FK to `finish_goods`, set at FG receive); the FK chain is unchanged | The kind and the FG must be immutable snapshots, because a warehouse type and an RM pair can change later (S13) |
| D12 | Receive and reverse keep the existing locks; FG rows join the same `postStockEntries` lock order | No new race window |
| S05 | Same permission keys as the RM handover | User decision; the FG warehouse is a destination, not a new scope |

## Open questions

- ASSUMPTION: FG received through a handover counts in the FG forecast opening stock at once (no location filter today). — owner: user

## Change 2026-12-14 (implemented: [remove the QC handover](../../../plans/2026-12-14-remove-qc-handover.md))

The QC handover (Penyerahan RM) is removed, including the handover to an FG warehouse described above. The user said it is no longer used.

- Removed: the routes `/api/app/qc/handover/*`, the service, the shared contract `packages/shared/src/qc/handover/`, the web feature and routes, the permission keys `qc:handover:*`, and the sidebar entry. BR1 to BR12 of this document no longer apply to code.
- Kept: the Kertas Tester pairing `resolvePairedFgs` (BR2). It moves from `qc/handover/internal/` to `qc/internal/`. `Terima Fisik` uses it to post FG GOOD on the FG destination (`qc/internal/direct-stock.shared.ts`), so a Kertas Tester is received by the normal rule.
- Kept dormant (no migration of the schema): `QCHandover`, `QCHandoverItem`, `QCLot.handed_over_qty`, `qc_audit_events.handover_id`, and the handover enums in `schema.prisma`. A later change drops them after the production check.
- Data change: one data-only migration removes the keys `qc:handover:*` from `roles.permissions`. The role save refuses a key that is not in the registry (`role.service.ts:56-64`), so a stale key would block the save of that role.
- Rollout note for the deploy owner: before the deploy, check that production has no handover in a state other than `RECEIVED`, `REJECTED`, `CANCELLED`, or `REVERSED`, and no GOOD lot waiting in a QC warehouse. That stock has no exit path after the removal.
