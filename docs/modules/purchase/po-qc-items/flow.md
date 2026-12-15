# PO and QC on items — Flow

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2a, S4-2b, and S4-2c implemented (S4-2 complete) (plans [S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md), [S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md), [S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)). States of the PO, the shipment, the QC incoming, and the lot do not change. This file holds the item
path, the unit conversion steps, and the cross-module calls.

## Main path

```mermaid
sequenceDiagram
  participant RM as RM Recommendation (S3b)
  participant C as Kandidat WO
  participant PO as PO (draft → ORDERED)
  participant T as PO Tracking (shipment)
  participant QC as QC Incoming (S4-2)
  participant L as Item stock ledger
  RM->>C: item Work Order (DRAFT/APPROVED, signed stage)
  C->>PO: add-to-draft: line item_id, unit = item unit, qty = open WO qty (BR10)
  PO->>PO: buyer may change unit and qty; save freezes the line ratio n/d (BR8)
  PO->>T: ORDERED; payment auto-starts production (BR25); shipment with document (S4-1: 409 BR22)
  T->>QC: AWAITING_RECEIPT incoming, item lots in the line unit
  QC->>L: Terima Fisik and the rest at the QC Warehouse (S4-2, see Main path S4-2)
```

## Unit conversion steps

| Step | Computation | Rule |
|---|---|---|
| Line insert, draft save or amend that changes the unit | line ratio n/d = exact item-unit quantity of 1 line unit, by unit conversion BR5 on the current conversion (`Ratio`, no decimal step); a unit outside the conversion is refused. A save that keeps the unit keeps the stored ratio, also after a conversion edit | BR6, BR8, design Q2 |
| Every quantity write on the line or its QC rows | `qty × n / d` (exact) must be whole (FG) or have at most 2 decimals (RM), else 422 | BR15 |
| Allocation of Work Orders | `allocated_qty` (item unit) ≤ open line quantity × factor | BR8 |
| Amend unit change with allocations | `manual_qty` (line unit) = new `ordered_qty` − Σ `allocated_qty` × d / n; refused when negative or with more than 2 decimals; refused when the line has a cancelled quantity | BR24 (T11) |
| Open PO in RM Recommendation | Σ open line quantity × factor per item (total outstanding, as the RM variant: staging has no monthly Open PO), by the existing open quantity rules; `itemUnitQuantitySql` in `coverage.ts` divides once per row in NUMERIC | BR17 (T14) |
| Ledger posting | `delta = qty × n / d` (exact, already checked by BR15), `item_type` of the line, at the QC Warehouse (S4-2) or at the main Warehouse (`Penyerahan` in) | BR9, BR14, BR38 |
| AQL lot size | line unit `PCS` → lot qty; else item unit `PCS` → lot qty × factor; else not applicable | BR16 |

## Locks

| Check | Lock |
|---|---|
| One active PO per item per month (BR11) | As `assertNoActivePoLineForRm` today (`po.service.ts:1330-1356`): lock the `items` rows of the draft `FOR UPDATE` in id order (deadlock-free), then look for an item line in another PO with status DRAFT, PENDING_APPROVAL, ORDERED, or PARTIALLY_RECEIVED (`RESERVING_PO_STATUSES`, `purchase-order.shared.ts:31-36`), source not MANUAL, and `po_date` in the same calendar month (`po.service.ts:1290-1300`). Two buyers saving at once: the second waits on the row lock, then finds the first line and gets 422 with the active PO |
| Allocation beyond open Work Order quantity | The existing Work Order and unit locks (`lockUnitsOfWorkOrderId`, `lockFinalizedWorkOrderPeriods`) on item Work Orders |
| Unit change after a shipment (BR24) | The PO row lock of amend, then a read of shipment and receipt rows of the line in the same transaction |
| Stock postings | `postItemStockEntries` row locks per item, location, condition |

## Cross-module calls

| Caller | Callee | Change |
|---|---|---|
| `purchase/po/candidates` | `forecast/rm/internal/rm-work-order.shared.ts`, `forecast/internal/sign-off/recommendation-stage.shared.ts` | Item Work Orders (filter `item_id IS NOT NULL`, source GENERAL) |
| `forecast/rm/internal/rm-open-po.shared.ts` | `purchase_order_items` | Item variant beside the RM variant; the RM variant stays for Prodev and Discontinue until S9 |
| `qc/incoming`, `qc/issue` (S4-2) | `lib/item-stock-ledger.ts` (`postItemStockEntries`) | Replaces `postStockEntries` for item lots; old lots keep the old ledger. S4-2 detail: [Cross-module calls (S4-2)](#cross-module-calls-s4-2) |
| `qc/internal/lot-unit.shared.ts` (S4-2) | `purchase_order_items.unit_id`, `items.unit_id`, `units` | Replaces the join on `raw_materials` for item lots |
| `item/item-trash.service.ts` | `purchase_order_items` | `ITEM_HAS_PURCHASE` check |
| `purchase/internal/tracking-auto-start.shared.ts` | `purchase_tracking_productions`, `purchase_order_items` | History of planned days by `item_id` on item lines (BR25) |
| `purchase/tracking/production-items.shared.ts` | `purchase_order_items`, `items`, `units` | Item lines only; item identity per row (BR3, BR26) |

## Legacy paths kept

The old RM path keeps its code for old rows until S12: PO receipt replay and reversal (`receipt.service.ts`), the old
QC flow (HOLD, count, decision, handover), `fg-pair.shared.ts`, and the RM variant of Open PO. No reader on items
calls them. Readers that show PO data filter `item_id IS NOT NULL` (BR3).

## Rollout

- S4-1 deploy: reload the web app after the deploy; an open tab of the previous build cannot read PO responses
  without the `rm` object (BR18, H06).
- S4-1 deploy: the migration removes the purchase order scopes from stored API keys; the API key list shows the
  remaining scopes. A client that calls the removed path gets 404.
- Between S4-1 and S4-2 on `staging`, an item PO cannot get a shipment (BR22): every shipment needs a document since
  termin-tracking BR36. Do not release `staging` to `main` between the S4-1 and S4-2 merges. S4-2 rollout:
  [Rollout (S4-2)](#rollout-s4-2).
- The S12 migration script fills the item key and the unit columns on old rows (`data.md`).

## Main path (S4-2)

Status: implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)); release implemented ([S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)). Q = the one QC Warehouse (BR35). Main RM and main FG = the holders of the main mark
([supply flow](../../warehouse/supply/flow.md#main-mark-move-s4-2)). Every stock step posts in the item ledger at the
posting time (BR31), one posting group per row (BR32, [data.md → Posting shape](data.md#posting-shape-s4-2-br32)).

```mermaid
sequenceDiagram
  participant T as PO Tracking (shipment save)
  participant QC as QC Incoming at Q
  participant P as Penyerahan
  participant I as QC Goods Issue
  participant L as Item stock ledger
  participant M as Main RM or main FG
  T->>QC: save with document: incoming at Q, destination type per item (BR13, BR27, BR34)
  QC->>L: Terima Fisik: GOOD + at Q per row (BR14)
  QC->>L: count delta: GOOD +/- at Q. Decision: GOOD - r, REJECT + r at Q
  QC->>P: decision with GOOD: the system adds the lot to the DRAFT of its incoming and type (BR40)
  P->>L: Ajukan: per line GOOD - at Q and GOOD + at the current main holder (BR38, BR44)
  L-->>M: GOOD is usable stock at the main Warehouse
  I->>L: goods issue GOOD - and REJECT + at Q. LOAN return: no stock. Settlement: REJECT - at Q (BR33)
  I->>L: release (P4): REJECT - and GOOD + at Q, lot remaining GOOD + (BR48)
```

REJECT stays at Q (BR46). It leaves Q only by a disposal at Q (BR47), a release (BR48), or a LOAN settlement (BR33).
An opname at Q counts GOOD and changes the item balance only (BR49).

## Penyerahan states (S4-2)

```mermaid
stateDiagram-v2
  [*] --> DRAFT: decision GOOD, or a lot gets remaining GOOD again (system)
  DRAFT --> [*]: last line gone (remaining GOOD 0), hard delete
  DRAFT --> POSTED: Ajukan (qc penyerahan submit)
  POSTED --> REVERSED: Balik with reason (qc penyerahan reverse)
  REVERSED --> [*]
```

DRAFT sync (one internal helper, `qc/internal/penyerahan-draft.shared.ts`, called by each write below in its own
transaction, after the lot update): for each item lot of the write, the line exists in the DRAFT of its incoming and
destination type while the lot `good_qty` > 0, and goes when it is 0. A missing DRAFT is inserted
(`qc_penyerahan_one_draft_key` keeps one). A DRAFT without a line is deleted. A sync that adds or removes a line raises the DRAFT `version`, so a submit from a
stale screen answers 409 `STALE_VERSION` (D12). Callers: decision, decision correction,
goods issue and its reversal, release and its reversal (P4), `Penyerahan` submit and reversal.

ARC addition to BR40 (for SA): the sync also runs after a `Penyerahan` reversal, a release, a goods issue reversal,
and a submit that posts part of a lot or leaves a line out. Without it, such GOOD stays at Q with no DRAFT, and
nobody can create one by hand (BR40).

Submit ("Ajukan"), one transaction:

| # | Step | Rule |
|---|---|---|
| 1 | Replay check of the idempotency key (QC audit event of the incoming, scope `QC_PENYERAHAN_SUBMIT`) | BR41, S11 |
| 2 | Lock the incoming row `FOR UPDATE`, then the lots of every DRAFT line in id order (`lockLots`) | D14 |
| 3 | Read the DRAFT: status DRAFT, `version` = `expected_version`; every request line belongs to it | D12 |
| 4 | Per line: the lot has a decision and `qty` ≤ lot `good_qty` (422 `QC_PENYERAHAN_QTY_INVALID`); `qty × factor` passes BR15 | BR39, BR15 |
| 5 | Resolve the main holder of the DRAFT type and lock Q and the holder `FOR SHARE` in id order (none: 409 `WAREHOUSE_MAIN_NOT_SET`); lock the items `FOR UPDATE` | BR34, BR44 |
| 6 | Per line: `postItemStockEntries` with GOOD − at Q and GOOD + at the holder, own posting group | BR32, BR38 |
| 7 | Update the lots (`good_qty` −, `handed_over_qty` +), the lines (`qty`, `posting_group_id`), and the document (number `QCP`, status POSTED, `destination_warehouse_id`, submitter, `version` + 1); delete the lines not in the request | BR40, BR43 |
| 8 | DRAFT sync for the lots of the DRAFT; audit event per line (`PENYERAHAN_POSTED`); the handler writes the activity log | BR40, BR43 |

Reverse ("Balik"): lock the incoming row, the lots of the lines, then Q and the stored destination `FOR SHARE`, then
the items. Status POSTED and `expected_version`. Per line, GOOD − at the stored destination and GOOD + at Q, own
posting group (the ledger refuses a shortfall of Tersedia with 400 `STOCK_INSUFFICIENT`, BR42). Lots `good_qty` +,
`handed_over_qty` −; the document REVERSED; DRAFT sync; audit events `PENYERAHAN_REVERSED`; activity log.

## Locks (S4-2)

Global order (D14): PO row → shipment → incoming rows (id order) → lots (id order) → goods issue row → Warehouses
`FOR SHARE` (Q and the main holders, id order) → items `FOR UPDATE` (id order) → balance rows (ledger). The incoming
row lock guards its lots and its `Penyerahan` rows: every writer of a lot or a `Penyerahan` row holds the lock of its
incoming first (`lockLotsWithIncomings`, `qc.shared.ts:379-386`). The main mark move locks Warehouses `FOR UPDATE`
only, so it waits for a running QC or Purchase write and never forms a cycle with it.

| Write | Check before the side effect | Lock that holds the check |
|---|---|---|
| Shipment save | Main holder of each needed type exists and matches the slugs (BR13, BR34); Q exists | Main holders and Q `FOR SHARE` after the PO and shipment locks; the holder is read with `WHERE main_kind = $1 FOR SHARE`, and an empty result is read once more (a move that committed during the wait) |
| `Terima Fisik` | Destination changes name a main holder (BR13); Q is live (BR35); no opname at Q (BR49) | Q and the named holders `FOR SHARE`; the opname freeze is read by the ledger under the same lock (`item-stock-ledger.ts` `assertNotFrozen`) |
| Count, decision, corrections | Lot state, `handed_over_qty = 0` for a decision correction (BR45) | Incoming, then lot `FOR UPDATE` |
| Goods issue, return, settlement | Lot remaining GOOD (BR39); LOAN outstanding | Incoming rows, lots, issue row |
| Release (P4) | `qty` ≤ returned − released (BR48) | Incoming rows, lots, issue row; CHECK `qc_issue_items_release_check` as backstop |
| `Penyerahan` submit, reverse | Steps above (BR39, BR41, BR42) | Incoming, lots, Q and holder `FOR SHARE` |
| Item Trash | No open PO line, QC incoming item, LOAN issue, or DRAFT line (BR30) | Item row `FOR UPDATE` first (`item-trash.service.ts:44-58`); every QC posting locks the same item row, and a PO draft save locks it for BR11 |
| Disposal at Q, opname at Q (P4) | As today (item-stock BR70, BR8) | As today; Q joins the allowed Warehouses |

No check runs without a lock before a side effect, so no cleanup step is needed (L233). The shipment save stores its
files only after the checks (termin-tracking BR36 order kept).

## Cross-module calls (S4-2)

| Caller | Callee | Call | Phase |
|---|---|---|---|
| `purchase/tracking` (shipment save) | `qc/incoming/internal/incoming-arrival.shared.ts` (ADR 0030 group G3) | Create the item incoming at Q; resolve and check the main destinations | P2 |
| `purchase/tracking`, `qc/incoming` | `lib/warehouse-destination.ts` | New helper: read and share-lock the main holder of a type (A08: no module import) | P1, P2 |
| `qc/incoming`, `qc/issue`, `qc/penyerahan` | `lib/item-stock-ledger.ts` | `lockItemStockWarehouse`, `lockItemStockItems`, `postItemStockEntries` | P2 |
| `qc/incoming`, `qc/issue`, `qc/penyerahan` | `qc/internal/penyerahan-draft.shared.ts` | DRAFT sync | P2 |
| `qc/incoming`, `qc/issue`, `purchase/po` | `lib/` item-unit quantity helper | The BR15 check of `purchase-order.shared.ts:477-483` moves to `src/lib/` on its second use (DRY) | P2 |
| `qc/internal/lot-unit.shared.ts` | `purchase_order_items.unit_id`, `items.unit_id`, `units` | BR16 by unit id; the `raw_materials` join stays only for old rows | P2 |
| `item/item-trash.service.ts` | `purchase_order_items`, `qc_incoming_items`, `qc_issue_items`, `qc_penyerahan_lines` (own query, no service import) | BR30 guard | P2 |
| `warehouse/stock/disposal`, `warehouse/stock-opname` | `lib/item-stock-ledger.ts` | Accept Q; REJECT reservation at Q | P4 |

## BR22 removal and the N14 closing (S4-2, P2)

- Remove the `itemFlowPending()` check of `prepareShipmentFiles` (`tracking.service.ts:1276-1288`) and the code
  `QC_ITEM_FLOW_PENDING` (`packages/shared/src/purchase/tracking/tracking.schema.ts:52`, web `tracking-errors.ts:19-27`,
  `tracking-shipment-form-body.tsx:22,191`). The AC23 tests retire (BR22 is S4-1 only).
- Apply `itemLinesOnly` to the shipment save (create, update, close): an old-row PO answers 404 before any file is
  read (BR28, AC34). Remove the legacy shapes of N15 and the RM branch of `tracking.shared.ts:472-489`.
- `resolvePoItems` (`incoming-arrival.shared.ts:61-72`) reads item lines; `writeIncomingItems` (`:310-331`) writes
  `item_id`, `item_type`, and the line unit snapshot. The Kertas Tester rule (`fg-pair.shared.ts`,
  `isActivePairFg`) serves old rows only and leaves the item path.
- About 343 `seedTrackingPo` calls in 25 files and 21 QC test files move to item POs (`seedItemTrackingPo`,
  `tracking.fixture.ts:189-211`). The plan sizes this work per test folder.
- Legacy QC branches that only old rows reach become unreachable on `staging` (BR3, BR28). The plan removes a legacy
  branch where the item path replaces the same function, and keeps `receipt.service.ts` (non-goal) and
  `fg-pair.shared.ts`.

## Delivery (S4-2)

| Phase | Content | PR | Can merge alone to `staging`? |
|---|---|---|---|
| P1 | M1 (main mark, one QC Warehouse guard); `POST /warehouse/:slug/main`; supply guards (supply BR9–BR13); BR35 create and role guard; destination readers main only; Detail Gudang badge and action; shipment sheet shows the main RM read only | PR-A | Yes. BR22 still refuses every item shipment, so no item stock moves. The old-row save (open until P2) and old QC dialogs read the main Warehouses only; old rows stop on `staging` anyway (BR3) |
| P2 | M2; contract (BR29 identity, `Penyerahan`, codes); BR22 removal, BR28, BR13 and BR34 checks of the save; arrival at Q; `Terima Fisik`, count, decision, corrections at Q; BR16; goods issue, return, settlement (BR33); `Penyerahan` module, list, detail, print; item Trash (BR30); web QC and `Penyerahan` screens | PR-B | Only as one PR. Without `Penyerahan`, GOOD at Q has no exit; without the BR22 removal, no item reaches Q. So the receipt at Q, the BR22 removal, and `Penyerahan` ship together |
| P4 | M3; disposal at Q (FG and RM); release "Lepas ke Good" and its reversal; opname at Q; the REJECT reservation at Q; stock reads of Q | PR-C | Yes, after PR-B. Between PR-B and PR-C, REJECT at Q has no exit and returned loans stay REJECT. `staging` is not released to `main` before PR-C merges |
| P5 | Texts: remove "Stok di QC (HOLD, GOOD, REJECT) belum menjadi stok operasional" (`po-qc-coverage.tsx:55`, BR37); `qc:incoming:receive` description; "Gudang Utama RM", "Gudang Utama FG", "Gudang QC", "Penyerahan", "Lepas ke Good" in `docs/product-context.md` (plan task, L366) | In PR-B | The texts describe P2 behavior, so they ship with it |

Order: PR-A → PR-B → PR-C. BR22 stays until PR-B merges. The S4-1 PR #930 merges first; each PR then renames its
migration after the newest `staging` migration (L138).

## Rollout (S4-2)

| When | Step | Owner |
|---|---|---|
| Before the PR-A deploy on any server | Check: `SELECT slug, deleted_at FROM warehouses WHERE stock_role = 'QC_INCOMING'` returns at most one row; else M1 stops ([data.md → One QC Warehouse](data.md#one-qc-warehouse-s4-2)) | Deploy owner (user) |
| Before setting a mark | Check the Warehouse that becomes main has no "Dipasok dari" rows; else the set answers 409 `WAREHOUSE_HAS_SUPPLY` (supply BR12). Remove those rows first | Administrator |
| After the PR-A deploy | Set "Gudang Utama RM" and "Gudang Utama FG" in Detail Gudang. Until then the PR-B shipment saves answer 409 `WAREHOUSE_MAIN_NOT_SET` (BR34) | Administrator |
| After the PR-B deploy | Reload the web app: QC and receipt responses drop `rm`, `fg`, `paired_fg` (BR29, H06) | Users |
| After the S4-2b deploy | A QC idempotent replay of a result stored before the deploy fails the new response parse. Old rows are 404 by BR3, and keys live per dialog open. No action | – |
| Production | Gets S4-2 only at the S12 release. Old QC rows on production keep the old flow until S12 fills `item_id` (BR3); the S12 script owns them | – |
| Production feature branch | `feature/production-module` must post output to the main FG holder (README non-goals, point 7) | Owner of that branch |
