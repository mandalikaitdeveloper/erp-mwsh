# Plan: Supplier production in batches (partial production) on PO Tracking

Branch: `feature/purchase-production-batch` (stacked on `feature/purchase-tracking-inline-production`) · Tier: Full · Module: `docs/modules/purchase/tracking/`
Status: approved 2026-12-14 (start bundle: design and plan, mode 1, A5 confirmed, executors this session).

## Discovery

### Problem and impact

- **Problem.** A supplier can produce one ordered item in several partial runs. PO Tracking keeps one production record per PO item, with one start, one finish (ATA), and one stage. An item ships only after that record is finished (termin-tracking BR37, BR38). A finished run cannot ship while the next run is still in production.
- **Who.** Purchasing (tracking write key). Readers see the batches.
- **Outcome.** Purchasing records each partial run as a batch of one PO item. A batch that is finished can ship, up to its quantity, before the other batches finish.
- **Success signal.** An item of 1.000 pcs with a finished batch of 600 pcs and an open batch of 400 pcs can ship 600 pcs. A 601 pcs shipment is refused.
- **Non-goals (first slice).** No link between a batch and a shipment row. No change to the shipment form, QC Incoming, receipt, or payment terms. No supplier lot number.
- **Affected.** `apps/api` tracking module, `apps/api/prisma` (new table, data migration), `@erp/shared` tracking contract, `apps/web` tracking (cards, dialog, lists), docs of `purchase/tracking` and `purchase/termin-tracking`.

### Codebase findings

Full list with `path:line`: `/tmp/purchase-production-batch/findings.md` (16 consumers of production, 4 link options, overlap table). Key facts:

- `PurchaseTrackingProduction` has one row per PO item (`@@unique([po_item_id])`, `schema.prisma:2237`) and no quantity column.
- The shipment gate checks only `actual_finish_date` (`tracking.service.ts:926-950`, BR37). The FE mirror is `canShipItem`.
- The first payment starts production on its own (`tracking-auto-start.shared.ts:66-131`, BR30), sets `check_required`, and is the base of the badge `Cek Produksi`.
- `purchase_tracking_shipment_items` is unique on `[shipment_id, po_item_id]` and has no batch link.
- The docs disagree: tracking BR15 allows a shipment without a production update, termin-tracking BR37 refuses it. This design follows BR37 (the newer rule).
- Parallel job `Items-S4` (`feature/item-s4-po-qc`) moves `production-items.shared.ts` and the coverage helpers, and adds item fields to `tracking.schema.ts`. Merge conflict risk: high. Name the new table with the prefix `purchase_tracking_` (the job `Manufacture-s` adds `Production*` models for internal production).

### Weak points of the request

1. [Certain] "Batch" has no definition in the docs or the schema. Q1 fixes it.
2. [Certain] The production row has no quantity. A batch needs one.
3. [Certain] The gate is the real pain. A batch only helps if a finished batch may ship alone (Q2).
4. [Certain] Payment start (BR15), average production days (BR16), status BR21, and finish status BR33 assume one start and one finish per item.
5. [Likely] The CHECK `planned_finish = planned_start + days` and the day bounds must be repeated on the new table (L261: grep the migrations before the design loosens a CHECK).
6. [Certain] This job rebuilds the item cards shipped on the parent branch the same day. The PR base changes to `main` after the parent merges.
7. [Certain] A production DB exists. The migration must keep every row (memory: production DB is never reset; only `migrate deploy`).

### Business rules (prefix `PB-`)

| ID | Rule | Source |
|---|---|---|
| PB-BR1 | A batch is a quantity slice of one PO item: batch number, quantity, production days, start, ETA, ATA, blocker note, revision. | User Q (2026-12-14) |
| PB-BR2 | Only a user with the tracking write key (and the PO category) creates, changes, or removes a batch. At every batch write the sum of the batch quantities of the item is at most the net ordered quantity (ordered minus cancelled); a database trigger enforces it (D13). A remainder stays unallocated. A PO amendment that lowers the net quantity below the sum changes no batch; the next batch write of that item is refused until the sum fits. | User Q |
| PB-BR3 | An item may ship up to its BR31 shippable quantity (the arrival room) minus the quantity not finished yet (net minus finished batch quantity, an unallocated remainder included). A shipment above that is refused (422 `QUANTITY_NOT_FINISHED`; above the BR31 room the BR31 message comes first). This replaces the condition "the item is finished" of BR37 and BR38 and keeps the follow-up shipment of a QC shortage working (design correction 2026-12-14: "finished minus shipped" would have blocked it). | User Q; termin-tracking BR37, BR38 |
| PB-BR4 | The first payment of a PO starts production as today (BR30): it creates batch 1 with the whole net quantity, start = the payment date, no days, and `check_required`. Purchasing splits it. | ASSUMPTION A1 (default of Q4) |
| PB-BR5 | The item status is `Selesai` when the finished batch quantity equals the net quantity. With an open batch it follows the late or nearest open batch (the status types of BR21 and BR33 do not change). When every batch is finished but the total is below the net quantity (an unallocated remainder), the item has no ATA and is not `Selesai`: its status follows the existing date based rule (BR21) on the latest ETA, and the card shows the unallocated quantity (design correction 2026-12-14: the status `FOLLOW_UP` of BR21 means "past half way", so it cannot also mean an unallocated remainder). The item ETA is the latest ETA of all batches, and the item ATA is the latest ATA, set only when the finished quantity equals the net quantity. | ASSUMPTION A2 (default of Q5) |
| PB-BR6 | Each existing production row of an item with a net ordered quantity above 0 becomes batch 1 of its item with that quantity. Dates, days, blocker note, `check_required`, stage, and revision stay. A row of an item whose net quantity is 0 (fully cancelled) gets no batch and stays as it is. The migration deletes nothing and can run again without a second batch 1. | ASSUMPTION A3 (default of Q6); BR19 |
| PB-BR7 | A finished batch whose quantity is in a shipment is read only (revised 2026-12-14, user rule "hasil produksi yang sudah masuk PO Delivery tidak bisa diubah atau dibatalkan"). A shipment does not choose a batch, so the quantity that left production (net minus the BR31 room) fills the finished batches in batch number order; a finished batch that holds any of it is in delivery. A batch in delivery refuses days, quantity, blocker note, and `Batalkan Selesai` with 422 `QUANTITY_ALREADY_SHIPPED`; a save that changes nothing is still answered. The batch response carries `in_delivery`, and the card shows no change action for such a batch. | ASSUMPTION A4 (default of Q9), revised by the user 2026-12-14 |
| PB-BR8 | The first slice adds no link between a batch and a shipment row. The shipment form, QC Incoming, and receipt do not change. | User Q (Irisan 1) |
| PB-BR9 | The stage of a batch is derived as in the card change: `WAITING` without days, `IN_PRODUCTION` with days, `READY_TO_SHIP` when finished (tracking `IP-BR6`). | `docs/plans/2026-12-14-purchase-tracking-inline-production.md` |
| PB-BR10 | Every batch save checks the revision of that batch (409 `STALE_VERSION`), uses an idempotency key, and writes one entry to the change history that names the batch number. | FS10, FS12, DS-M07; BR20 |
| PB-BR12 | A batch that is not finished can be removed by purchasing (the change history keeps an entry with the operation `DELETE`). A finished batch cannot be removed: undo the finish first. On a completed PO (RECEIVED) a batch can be corrected with a reason but not added or removed (409 `PO_NOT_EDITABLE`). | ASSUMPTION A5 |
| PB-BR11 | The item card on PO Tracking lists its batches. Each batch has its own buttons (`Tandai Selesai`, `Batalkan Selesai`, `Ubah Progres`). `Tambah Batch` sits at the item level. Layout is decided in the design (`ui.md`). | User, item cards request |

### Acceptance criteria (prefix `PB-`)

| ID | Rule | Example |
|---|---|---|
| PB-AC1 | PB-BR1, PB-BR2 | Given an item of 1.000 pcs and batch 1 of 600 pcs, when purchasing adds batch 2 of 400 pcs, then both batches show and the unallocated quantity is 0. |
| PB-AC2 | PB-BR2 | Given batches of 600 and 400, when purchasing adds a batch of 1 pcs, then the save is refused with the message that the total exceeds the ordered quantity. |
| PB-AC3 | PB-BR3 | Given batch 1 (600, finished) and batch 2 (400, in production), and nothing shipped, when a shipment of 600 pcs is saved, then it is accepted. |
| PB-AC4 | PB-BR3 | Same state, when a shipment of 601 pcs is saved, then it is refused (422). |
| PB-AC5 | PB-BR3 | Same state with 600 pcs already shipped, when a shipment of 1 pcs is saved, then it is refused. After batch 2 is finished, a shipment of 400 pcs is accepted. |
| PB-AC6 | PB-BR4 | Given a PO whose first payment is saved, then each item has batch 1 with its net quantity, start = the payment date, and the badge `Cek Produksi`. |
| PB-AC7 | PB-BR5 | Given batches 600 (finished) and 400 (open), then the item status is not `Selesai`. After batch 2 is finished, it is `Selesai`, and the ATA is the later ATA. |
| PB-AC8 | PB-BR6 | Given a production row with 7 days and a blocker note on an item of 1.000 pcs, when the migration runs, then the item has batch 1 of 1.000 pcs with the same days, note, dates, and revision, and the row count of productions is unchanged. |
| PB-AC9 | PB-BR7 | Given batch 1 (600, finished) with 600 pcs shipped, when purchasing clicks `Batalkan Selesai` on batch 1, then the request is refused (422 `QUANTITY_ALREADY_SHIPPED`) and the batch stays finished. Given 500 pcs shipped, the undo is also refused; given 0 shipped, it is accepted. Given batch 1 (600) and batch 2 (400) both finished and 400 shipped, batch 1 is in delivery (the shipped quantity fills batch 1 first): its undo and any change of its days, quantity, or note are refused, while batch 2 can be undone. With 700 shipped both batches are in delivery. |
| PB-AC10 | PB-BR10 | Given a stale batch revision, when purchasing saves, then the response is 409 `STALE_VERSION` and nothing changes. A repeat with the same key returns the first answer. |
| PB-AC11 | PB-BR2 | Given a user without the tracking write key, then the batch controls are absent, and the API refuses the write (403). |
| PB-AC12 | PB-BR9 | Given a batch with 10 days saved, then its stage is `Diproduksi supplier`; after `Tandai Selesai`, `Siap kirim`. |
| PB-AC14 | PB-BR5 | Given batches 600 and 300 (total 900 of 1.000), both finished, then `Selesai` is not set, the item ATA is empty, the status follows BR21 on the latest ETA, and the card shows `Belum dialokasikan 100 Pcs`. |
| PB-AC15 | PB-BR6 | Given a production row of an item with net quantity 0, when the migration runs, then no batch is inserted and the production row is unchanged; given a second run, then no batch is added twice. |
| PB-AC16 | PB-BR10 | Given the same idempotency key with a different payload, then the response is 409 `IDEMPOTENCY_CONFLICT`. Given the legacy `PUT .../production` on an item with one batch, then it acts on that batch; with two batches, 409 `BATCH_REQUIRED`. Given a completed PO (RECEIVED), then a batch save without a reason is refused and with a reason is accepted. |
| PB-AC17 | PB-BR3 | Given a delivery card of an item with a finished batch of 600 pcs and an open batch, then the button `Kirim` shows (eligibility follows `shippable_qty`, not the item finish). Given no finished batch, then it does not show. |
| PB-AC18 | PB-BR12 | Given an unfinished batch, when purchasing removes it, then it disappears, the unallocated quantity grows, and the history shows `DELETE`. A finished batch has no remove control. |
| PB-AC13 | PB-BR2 | Given a PO amendment that cancels 300 pcs of an item whose batches total 1.000 pcs, then the next batch save is checked against the new net quantity, and existing batches are not changed. |

### Abuse cases

| Case | Handling |
|---|---|
| Forged batch quantity above the net quantity | The server checks the sum (PB-BR2). |
| Two tabs finish and ship at once | Revision and a row lock on the item serialize the gate and the shipment (D11 to D14). |
| Undo or change a finished batch after it shipped | Refused (PB-BR7, revised 2026-12-14). |

### Coverage

| # | Category | Status |
|---|---|---|
| C1 | Problem and outcome | Clear (user) |
| C2 | Actors, permissions | Clear (tracking write key, no new key) |
| C3 | Scope, non-goals | Clear (user: first slice has no shipment link) |
| C4 | Rules and examples | Clear (PB-BR1 to PB-BR11, PB-AC1 to PB-AC18); A1 to A4 are assumptions |
| C5 | Data, lifecycle, delete | Partial: the removal rule of an unused batch and the CHECK constraints are for the design |
| C6 | States | Clear (PB-BR5, PB-BR9) |
| C7 | UX flow | Partial: the batch layout in the card is for the design (`ui.md`) |
| C8 | Edge, abuse | Clear (PB-AC9, PB-AC10, PB-AC13) |
| C9 | Integrations, jobs | N/A (the auto start of BR30 changes inside the same transaction) |
| C10 | Non-functional | Clear: migration keeps data; no export change |
| C11 | Impact | Clear: contract change in `tracking.schema.ts`; merge order with `Items-S4` |
| C12 | Terminology | `Batch` is new; the user used the word. Confirm at Ready |
| C13 | Completion signal | Clear (PB-AC1 to PB-AC13) |

### Clarifications

#### Session 2026-12-14

- Q1 What is a batch? → A quantity slice of one item (quantity, days, start, ETA, ATA, blocker note).
- Q2 May a finished batch ship before the others finish? → Yes, up to the finished quantity minus what shipped.
- Q3 Who creates batches, and the total? → Purchasing (tracking write). The total may be less than the item quantity, never more.
- Q8/Q7 First slice scope? → Batches in PO Tracking and a quantity based gate. The shipment form does not pick a batch.
- ASSUMPTION A1 (Q4): the first payment creates batch 1 with the whole net quantity.
- ASSUMPTION A2 (Q5): the item status derives from the batches as in PB-BR5.
- ASSUMPTION A3 (Q6): each old production row becomes batch 1.
- ASSUMPTION A4 (Q9): `Batalkan Selesai` is refused when shipments use the batch quantity.
- ASSUMPTION A5 (design): an unfinished batch can be removed (`DELETE`, operation `DELETE`). Confirm at the start bundle.

### Ready

Ready: 2026-12-14, user (assumptions A1 to A4 accepted). Next: `feature-design` (ARC: `data.md`, `api.md`, `flow.md`; SA: `ui.md`).
Roster: inline, Codex gpt-6-luna medium as the reviewer, cap 5 (Full). Finish: stop before push. GitHub tracking: no.

## Change brief

- **What.** Purchasing records supplier production as batches of a PO item. A finished batch can ship up to its quantity. The item level production row stays as a summary written by the batch command.
- **Why.** A supplier produces in partial runs. Today the shipment gate waits for the whole item (termin-tracking BR37, BR38).
- **Design.** Delta in [data.md](../modules/purchase/tracking/data.md), [api.md](../modules/purchase/tracking/api.md), [flow.md](../modules/purchase/tracking/flow.md), [ui.md](../modules/purchase/tracking/ui.md) (sections `Change 2026-12-14 (implemented: production batches)`). Rules PB-BR1 to PB-BR12 and examples PB-AC1 to PB-AC13 are in `## Discovery`.
- **Contract.** New table `purchase_tracking_production_batches` with a data migration, the CHECK of `purchase_tracking_changes.target` gets `PRODUCTION_BATCH` (L525), new shared request and response schemas, additive response fields (`batches[]`, `finished_qty`, `unallocated_qty`), new error codes. No new permission key.
- **Non-goals.** No batch link on shipment rows, no change to the shipment form, QC, receipt, or payment terms.
- **Codebase findings.** `/tmp/purchase-production-batch/findings.md` and `## Discovery`. Recommendation followed: option A (summary row stays).
- **Risk.** Merge order with `Items-S4` (`feature/item-s4-po-qc`): it moves `production-items.shared.ts` and edits `tracking.schema.ts`. The batch job adds code beside them and touches `tracking.service.ts`. Rebase on the one that merges second.
- **Test infrastructure.** `apps/api/src/test/setup.ts` resets the production table; the new table joins that list (L462).

## Per position

Team mode, one holder: Mikael Aditya N (SA, ARC, BE, FE, QA).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1-T3 | Ready stop passed; SA hand-off note | ARC |
| ARC | Mikael Aditya N | T4-T6, T20-T21 | Start bundle approved, `self-review ARC`, contract lock commit with `packages/shared gate` green; records: module docs `implemented`, PRD row | BE, FE; QA after T20 |
| BE | Mikael Aditya N | T7-T11 | `be` tasks in the ledger, API tests and type check green, security self-review | ARC |
| FE | Mikael Aditya N | T12-T15 | `fe` tasks in the ledger, web tests and type check green, security self-review | ARC |
| QA | Mikael Aditya N | T22-T25 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gates (`backend-verify`, `frontend-verify`) run once on the final commit in `branch-finish`. They are not tasks.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan (Discovery), `docs/modules/purchase/tracking/ui.md` | `feature-discovery`, `feature-design` | – | Ready stop 2026-12-14 (done) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every PB-BR has a PB-AC, PB-AC2, PB-AC4, PB-AC9, PB-AC10 are negative cases | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note to ARC | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_tracking_production_batches/migration.sql`, `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts`, `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/purchase-production-batches.migration.test.ts` (new) | `backend-database`, `backend-module` | D01, D11, D13, H01, H06 | One contract-lock commit (L111). The migration also adds: the trigger that keeps the batch quantity sum at most the net ordered quantity at every batch write (D13), the operation `DELETE` and the target `PRODUCTION_BATCH` in the CHECKs of `purchase_tracking_changes` (read the latest definition of both CHECKs first, L525, L261), and the shared enum `PURCHASE_TRACKING_CHANGE_OPERATION` gets `DELETE`. The migration test asserts: source and target row counts, copied fields, a zero net row gets no batch, a second run adds no second batch 1, the trigger refuses a sum above the net quantity. Phase 1: schema edit. Phase 2: `migrate dev --create-only` by this session, SQL reviewed (table, CHECKs, `purchase_tracking_changes_target_valid` with `PRODUCTION_BATCH`, the insert of batch 1 per production row, no `DROP`). Then from `apps/api`: `env DATABASE_URL=<dev url> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; test DB migrate; `bun run --cwd apps/api test:migration`; `cd packages/shared && bun test src/purchase/tracking` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, every endpoint has a consumer | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off: contract SHA, next BE and FE | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/purchase/tracking/internal/production-batch.shared.ts` (new), `apps/api/src/test/purchase/tracking/tracking.batch-shared.test.ts` (new) | `backend-module`, `backend-database`, `backend-testing` | A04, D11, D14, S10 | `bun run --cwd apps/api test src/test/purchase/tracking/tracking.batch-shared.test.ts` (fails first: quantity sum rule PB-AC2, summary recompute and item status PB-AC7 and PB-AC14, shippable quantity PB-AC3 to PB-AC5, undo guard on item totals PB-AC9, stage derivation PB-AC12); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | endpoint | `tracking.service.ts`, `tracking.controller.ts`, `tracking.route.ts`, `tracking.shared.ts` (read: batches, `finished_qty`, `unallocated_qty`), `apps/api/src/test/purchase/tracking/tracking.batch.test.ts` (new), `tracking.routes.test.ts`, `tracking.read.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S11, D12 | `bun run --cwd apps/api test src/test/purchase/tracking/tracking.batch.test.ts src/test/purchase/tracking/tracking.routes.test.ts src/test/purchase/tracking/tracking.read.test.ts` (401, 403, 404, 409 stale, 422, replay, same key with another payload PB-AC16, RECEIVED PO correction with and without a reason, `POST` and `DELETE` refused on a RECEIVED PO, DELETE with its key PB-AC18; PB-AC1, PB-AC2, PB-AC9 to PB-AC11, PB-AC13 fail first); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `tracking.service.ts` (shipment gate replaces `assertProductionFinished`, legacy `PUT .../production` acts on the only batch or returns 409 `BATCH_REQUIRED`), `apps/api/src/modules/application/purchase/internal/tracking-auto-start.shared.ts` (batch 1 on the first payment), `apps/api/src/test/purchase/tracking/tracking.shipping.fixture.ts`, `tracking.write.test.ts`, `tracking.shippable.test.ts`, `apps/api/src/test/purchase/po/payment/payment.auto-start.test.ts`, `payment.fixture.ts` | `backend-endpoint`, `backend-testing` | D11, D14, S10, S12 | `bun run --cwd apps/api test src/test/purchase/tracking/tracking.write.test.ts src/test/purchase/tracking/tracking.shippable.test.ts src/test/purchase/po/payment/payment.auto-start.test.ts` (PB-AC3 to PB-AC6 and the legacy PUT with one and two batches PB-AC16 fail first; two parallel shipments cannot both use the same room); `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; evidence file `docs/reviews/2026-12-14-purchase-production-batch-be-security.md`; ledger row `self-review BE` | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Whole-branch CODE review follows after FE; BE stops | T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/purchase/tracking/tracking.service.ts`, `use.tracking.ts`, `tracking-form.schema.ts` (also `canShipItem`: eligibility follows `shippable_qty` above 0, not the item finish), `apps/web/src/test/purchase/tracking/tracking.service.test.ts`, `use.tracking.test.tsx`, `tracking-form.test.ts` | `frontend-api-client`, `frontend-testing` | FA02, FS10, FS12, FQ07 | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking.service.test.ts src/test/purchase/tracking/use.tracking.test.tsx src/test/purchase/tracking/tracking-form.test.ts` (batch calls, key per payload, converter of batch fields; fail first); `bun run --cwd apps/web typecheck` | T6 |
| T13 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-item-card.tsx`, `tracking-batch-row.tsx` (new), `tracking-batch-dialog.tsx` (new, replaces `tracking-production-dialog.tsx`), `tracking-status-button.tsx`, `tracking-item-list.tsx`, `tracking-detail.tsx`, `apps/web/src/test/purchase/tracking/tracking-item-list.test.tsx`, `tracking-status-button.test.tsx`, `tracking-production-dialog.test.tsx`, `tracking-batch-dialog.test.tsx` (new), `tracking-detail.test.tsx`, `tracking-shipment-sheet.test.tsx`, `tracking-delivery-list.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-design`, `frontend-testing` | DS-G04, DS-B01, DS-M07, DS-O04, FS12, FQ07 | `bun run --cwd apps/web test:ui --maxWorkers=2 src/test/purchase/tracking` (PB-AC1, PB-AC2, PB-AC7, PB-AC9 to PB-AC12, PB-AC17, PB-AC18 on the rendered rows and the delivery card; fails first); `bun run --cwd apps/web typecheck` | T12 |
| T14 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and typecheck green; evidence `docs/reviews/2026-12-14-purchase-production-batch-fe-security.md`; each `ui.md` `Elements` row and permission matrix line checked against the components (L230); `bun run check:parity` | T13 |
| T15 | fe | FE | hand-off | – | none (hand-off) | – | FE stops; next ARC for records | T14 |
| T16 | be | BE | other readers | `apps/api/src/modules/application/purchase/tracking/internal/production-items.shared.ts`, `tracking-timeline` readers in `packages/shared` are read only | `backend-endpoint`, `backend-testing` | D01 | Inspect: the summary row keeps every reader of production unchanged (list, timeline, BR16 average); `bun run --cwd apps/api test src/test/purchase/tracking/tracking.production-items.test.ts` stays green with batch fixtures | T9 |
| T20 | docs | ARC | docs | `docs/modules/purchase/tracking/` (set the batch deltas to `implemented`; `README.md`: mark BR15 superseded by termin-tracking BR37 and the batch rule PB-BR3), `docs/modules/purchase/termin-tracking/README.md` (BR37, BR38 note), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T11, T15, T16 |
| T21 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off to QA | T20 |
| T22 | qa | QA | black box | `docs/qa/2026-12-14-purchase-production-batch.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per PB-AC with negative and permission cases; live QA on a clone database; every row PASS | T21 |
| T23 | qa | QA | white box | `docs/qa/2026-12-14-purchase-production-batch.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per PB-BR with `path:line` and test; CODE branch review `APPROVED` | T21 |
| T24 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T22, T23 |
| T25 | qa | QA | hand-off | `docs/qa/2026-12-14-purchase-production-batch.md` → Sign-off | none (hand-off) | – | Sign-off, then `branch-finish`, end stop to the user | T24 |

Notes:
- N1: T7 holds the pure rules (sum check, summary recompute, shippable quantity) in `internal/production-batch.shared.ts` with the transaction client as input, so T8 and T9 share them. Present code: the production command is `tracking.service.ts:711-805`, the shipment gate `assertProductionFinished` is `:930-950`, the BR31 check `assertShippable` is `:826-856`. T9 changes the gate to: requested quantity of an item (new or raised) at most `finished_qty` minus the quantity of the item in the other shipments, under the PO row lock.
- N2: the first payment auto start (`tracking-auto-start.shared.ts`) creates batch 1 with the whole net quantity and keeps `check_required` (PB-BR4). The migration of T4 gives every existing production row batch 1 (PB-BR6).
- N3: the web card change shipped on the parent branch; T13 builds on `tracking-item-card.tsx` and `tracking-status-button.tsx` of that branch.
- N4: T16 is a read-only check plus tests; it has no new code unless a reader of production breaks.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` holder (this session) | `feature/purchase-production-batch` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/purchase/tracking/`, `apps/api/src/test/setup.ts` | `apps/web/`, `apps/api/src/modules/` |
| be | `BE` holder (this session) | same | `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/modules/application/purchase/internal/tracking-auto-start.shared.ts`, `apps/api/src/test/purchase/` | `apps/web/`, `packages/` |
| fe | `FE` holder (this session) | same | `apps/web/src/features/purchase/tracking/`, `apps/web/src/test/purchase/tracking/` | `apps/api/`, `packages/` |
| docs | plan owner (`ARC`) | same, after the tracks | `docs/modules/purchase/`, `docs/prd/README.md`, Postman collection, the plan ledger | `apps/*/src/`, `packages/` |
| qa | `QA` holder | same, after records | `docs/qa/2026-12-14-purchase-production-batch.md`, `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (full execution)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:sonnet-5.5`
- Doc reviewer: `codex:gpt-6-luna medium`
- Main executor: `claude:sonnet-5.5 (this session)`
- Parallel executors: `be = claude:sonnet-5.5 (this session); fe = claude:sonnet-5.5 (this session)`
- Code reviewer: `codex:gpt-6-luna medium`
- Review cap: `5`
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-12-14-purchase-production-batch.md`
- Contract SHA: `PENDING`
- Fork SHA: `n/a` (one worktree, tracks run in order in this session)
- Base commit: `fdf7fa116` (HEAD of `feature/purchase-tracking-inline-production` at the fork)
- Environment per track: `PENDING` (a development database `flamboyan_production_batch`, a test database `flamboyan_production_batch_test`, `REDIS_DB` index to check with `redis-cli -n <n> dbsize`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| design | T1 | claude:sonnet-5.5 | f8633dbb6 → fae3550d6 | discovery, design delta, plan; Codex DESIGN+PLAN review r1 (REVISE, 10 findings), r2 (REVISE, 1 finding); all fixed | – | `/tmp/purchase-production-batch/out-doc-r1.md`, `out-doc-r2.md`; two rounds on a Full plan, the last finding fixed without a third round |
| self-review SA, ARC | T2, T5 | claude:sonnet-5.5 | – | checklists | 0 | every PB-BR has a PB-AC; PB-AC2, AC4, AC9, AC10 are negative cases; no endpoint without a consumer |
| T4 | T4 | claude:sonnet-5.5 | 6cda7fefd → 5698acef3 | `migrate deploy` dev and test, `test:migration` (625), `packages/shared gate`, `check:parity` | 0 | migration SQL edited by hand: the `DROP INDEX` lines of `migrate dev` (drift of raw indexes) were removed; the migration test was written after the SQL, not before; typecheck of api and web failed only in the listed caller `OPERATIONS_OF_TARGET` (fixed in T7) and `tracking-change.ts` (T12) |
| T7 | T7 | claude:sonnet-5.5 | 5698acef3 → 2142ede36 | `tracking.batch-shared.test.ts` (19), `typecheck` | 0 | RED (module missing), then green |
| T8, T9, T16 | T8, T9, T16 | claude:sonnet-5.5 | 2142ede36 → a5677068e | `tracking.batch.test.ts` (25), `tracking.write.test.ts` (71), `tracking.shippable.test.ts` (16), 72 related API files one by one, `api gate` | 0 | design correction found in T9: the gate is "BR31 room minus unfinished quantity", not "finished minus shipped" (it would block the QC shortage follow-up); item status for an unallocated remainder follows BR21; seedProduction and finishProduction fixtures create batch 1; two files in one serial process interfere (run them one at a time); T16 found no reader to change: the summary row keeps them working |
| T12 | T12 | claude:sonnet-5.5 | a5677068e → 09fd6bd1b | `test:logic src/test/purchase/tracking`, `typecheck` | 0 | RED then green |
| T13 | T13 | claude:sonnet-5.5 | 09fd6bd1b → 1f9e46d40 | `test:ui src/test/purchase/tracking` (457), `web gate` | 0 | old production dialog and status button removed with their tests; dialog and row tests written after the components |
| security | T10, T14 | claude:sonnet-5.5 | – | `bun run check:security` | 0 | `docs/reviews/2026-12-14-purchase-production-batch-be-security.md` and `-fe-security.md`, Status PASS |
| review | – | codex:gpt-6-luna medium | 1f9e46d40 → 04185a816 | CODE review slices be and fe r1 (REVISE x2), r2, r3 (REVISE), r4 (APPROVED) | 0 | `docs/reviews/2026-12-14-purchase-production-batch-code-branch-r1.md`, `-r2.md`: 2 findings fixed (uncertain answer lock, close guard), 3 rejected with evidence, dead production helpers removed |
| QA | T22 | claude:sonnet-5.5 + haiku | – | live QA on `flamboyan_pbqa` (9 steps, 0 mismatch), DB cross-check | 0 | `docs/qa/2026-12-14-purchase-production-batch.md`, screenshots `.design-board/qa/purchase-batch/shots/` |
| T20 | T20 | claude:sonnet-5.5 | – | docs, Postman (3 requests), `postman:validate` | 0 | module docs set to implemented; tracking BR15 superseded; termin-tracking BR37 noted; PRD row |
