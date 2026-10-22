# QC — Handover to FG (Kertas Tester)

Status: planned ([2026-10-22-kt-receive-to-fg](../../../plans/2026-10-22-kt-receive-to-fg.md))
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
- Recommendation: keep the RAW_MATERIAL path untouched. Add an FG destination only for a PO whose every item is a paired RM, keep the lot and FK chain as is (they hold any warehouse id), and branch the handover receive and reverse postings on the destination warehouse type.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing | Choose an FG warehouse as the PO destination | existing PO write key of the category | category | planned |
| QC / RM approver / receiver | Create, approve, receive, reverse a handover to an FG warehouse | existing `qc:handover:*` keys | all | planned |
| PPIC | Read the "Di QC" column in Recommendation, CSV, and print | existing `forecast:rm:read` | all | planned |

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
| BR1 | A PO destination is a STANDARD warehouse that is RAW_MATERIAL, or FINISH_GOODS without RAW_MATERIAL ("FG warehouse"). A QC_INCOMING warehouse is never a destination. | service (create, update, submit) | planned |
| BR2 | A PO with an FG warehouse destination holds only items whose RM has `paired_fg_id` and whose paired FG is not deleted. Adding another item, or choosing an FG warehouse for a PO with another item, answers 422 `PO_FG_DESTINATION_ITEM`. | service (create, update, submit, add to draft) | planned |
| BR3 | QC Incoming and every lot keep the PO destination, as today. The handover destination still equals the lot destination (FK). | existing service + FK | implemented |
| BR4 | A handover destination is a STANDARD warehouse that is RAW_MATERIAL or an FG warehouse. Its type decides the posting kind of the whole handover (one destination per handover). | service | planned |
| BR5 | Receive to an FG warehouse posts, per item, RM GOOD −qty at the QC warehouse and FG GOOD +qty of the paired FG at the FG warehouse, 1:1 (user decision), in one transaction and one posting group. | service + `postStockEntries` | planned |
| BR6 | FG stock is whole. A handover item to an FG warehouse with a fractional qty answers 422 `HANDOVER_FG_QTY_NOT_WHOLE` at create, revise, and receive. | shared schema refine + service | planned |
| BR7 | The paired FG is read at receive. A lot whose RM lost its pair, or whose FG is deleted, answers 409 `HANDOVER_FG_PAIR_INVALID`; nothing is posted. | service | planned |
| BR8 | Reverse of a handover received to an FG warehouse posts FG GOOD −qty at the FG warehouse and RM GOOD +qty at the QC warehouse. Not enough FG GOOD answers 409 `STOCK_INSUFFICIENT` (existing). | service | planned |
| BR9 | "Di QC" of an RM = HOLD + GOOD of that RM in QC_INCOMING warehouses for the read month. REJECT is not counted. It is shown apart from the stock column; the stock column keeps ST-08. | forecast read | planned |
| BR10 | Recommendation = max(0, total need + total safety − stock − total open PO − Di QC). Net stock and "Stok + Open PO" do not change. | forecast read | planned |
| BR11 | Kertas Tester member: "Di QC" is the member RM in QC (RM units). The member cover order uses member FG stock × multiplier + open PO + Di QC (anchor-group BR8). The anchor uses its own RM Di QC. | forecast read (anchor-group) | planned |
| BR12 | CSV export and print of Recommendation have a column "Di QC" (`in_qc`); the default column set includes it after "Stok". | shared enum + report | planned |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given a PO with KT items only, when the destination is an FG warehouse, then the draft saves and submits. Given one item without a pair, then 422 `PO_FG_DESTINATION_ITEM`. | service + route test |
| AC2 | Given a KT PO to an FG warehouse, when QC Incoming receives 100, then a lot of RM HOLD 100 is in the QC warehouse with the FG warehouse as destination. | service test |
| AC3 | Given that lot decided GOOD 90 / REJECT 10, when a handover of 90 is received, then RM GOOD in QC falls by 90 and FG GOOD of the paired FG rises by 90 at the FG warehouse; no RM stock is posted at the FG warehouse. | service test |
| AC4 | Given AC3, when the handover is reversed, then FG −90 at the FG warehouse and RM GOOD +90 in QC. | service test |
| AC5 | Given a handover item qty 10.5 to an FG warehouse, then 422 `HANDOVER_FG_QTY_NOT_WHOLE`. | shared + service test |
| AC6 | Given RM HOLD 60 and GOOD 30 and REJECT 10 in QC, then "Di QC" = 90 and the recommendation falls by 90; the stock column is unchanged. | route test |
| AC7 | Given a KT member with FG stock 0 and 100 in QC, then its uncovered need and the anchor sheets fall by 100. After the handover to FG, the totals stay the same. | service test |
| AC8 | Given the Recommendation table CSV and print, then the column "Di QC" appears with the same values as the list. | API report test + web print test |
| AC9 | Given a handover to an FG warehouse, then detail and print show the FG code and name next to the RM lot. | web UI test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Non-paired RM to FG | Add a normal RM to a PO whose destination is an FG warehouse | 422; nothing saved | BR2 | po destination test | planned |
| AB2 | FG HOLD | Force FG posting from a HOLD lot | Only allocated GOOD is handed over (existing); FG is posted GOOD only | BR5 | handover receive test | planned |
| AB3 | Double receive | Receive the same handover twice in parallel | One posting; the other 409 (existing version lock) | D12 | existing handover race test | implemented |
| AB4 | Reverse after FG issued | Reverse when the FG stock was already issued | 409 `STOCK_INSUFFICIENT`; nothing posted | BR8 | handover reverse test | planned |
| AB5 | Pair changed after PO | Remove `paired_fg_id` before the receive | 409 `HANDOVER_FG_PAIR_INVALID` | BR7 | handover receive test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive contract: a new optional response field, a new error code, a new report column enum value | Old clients keep working |
| D13 | No new table or column: the destination type comes from the warehouse; the FK chain is unchanged | The lot and handover already store any warehouse id |
| D12 | Receive and reverse keep the existing locks; FG rows join the same `postStockEntries` lock order | No new race window |
| S05 | Same permission keys as the RM handover | User decision; the FG warehouse is a destination, not a new scope |

## Open questions

- ASSUMPTION: FG received through a handover counts in the FG forecast opening stock at once (no location filter today). — owner: user
