# Plan: Supplier production in batches (partial production) on PO Tracking

Branch: `feature/purchase-production-batch` (stacked on `feature/purchase-tracking-inline-production`) · Tier: Full · Module: `docs/modules/purchase/tracking/`
Status: Ready 2026-12-14. Design and tasks follow.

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
| PB-BR2 | Only a user with the tracking write key (and the PO category) creates, changes, or removes a batch. The sum of the batch quantities may be less than the net ordered quantity (ordered minus cancelled) and never more. A remainder stays unallocated. | User Q |
| PB-BR3 | An item may ship up to the quantity of its finished batches minus the quantity of its active shipments. A shipment above that is refused (422). This replaces the condition "the item is finished" of BR37 and BR38. | User Q; termin-tracking BR37, BR38 |
| PB-BR4 | The first payment of a PO starts production as today (BR30): it creates batch 1 with the whole net quantity, start = the payment date, no days, and `check_required`. Purchasing splits it. | ASSUMPTION A1 (default of Q4) |
| PB-BR5 | The item status is `Selesai` when the finished batch quantities equal the net quantity. Otherwise it follows the late or nearest open batch. The item ETA is the ETA of the last batch and the item ATA is the ATA of the last batch, only when every batch is finished. The status types of BR21 and BR33 do not change. | ASSUMPTION A2 (default of Q5) |
| PB-BR6 | Each existing production row becomes batch 1 of its item with the net ordered quantity. Dates, days, blocker note, `check_required`, stage, and revision stay. The migration deletes nothing. | ASSUMPTION A3 (default of Q6); BR19 |
| PB-BR7 | `Batalkan Selesai` on a batch is refused (422) when active shipments already use its quantity. | ASSUMPTION A4 (default of Q9) |
| PB-BR8 | The first slice adds no link between a batch and a shipment row. The shipment form, QC Incoming, and receipt do not change. | User Q (Irisan 1) |
| PB-BR9 | The stage of a batch is derived as in the card change: `WAITING` without days, `IN_PRODUCTION` with days, `READY_TO_SHIP` when finished (tracking `IP-BR6`). | `docs/plans/2026-12-14-purchase-tracking-inline-production.md` |
| PB-BR10 | Every batch save checks the revision of that batch (409 `STALE_VERSION`), uses an idempotency key, and writes one entry to the change history that names the batch number. | FS10, FS12, DS-M07; BR20 |
| PB-BR12 | A batch that is not finished and has no use in a shipment can be removed by purchasing (history keeps the entry). | ASSUMPTION A5 |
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
| PB-AC9 | PB-BR7 | Given batch 1 (600, finished) with 600 pcs shipped, when purchasing clicks `Batalkan Selesai` on batch 1, then the request is refused (422) and the batch stays finished. |
| PB-AC10 | PB-BR10 | Given a stale batch revision, when purchasing saves, then the response is 409 `STALE_VERSION` and nothing changes. A repeat with the same key returns the first answer. |
| PB-AC11 | PB-BR2 | Given a user without the tracking write key, then the batch controls are absent, and the API refuses the write (403). |
| PB-AC12 | PB-BR9 | Given a batch with 10 days saved, then its stage is `Diproduksi supplier`; after `Tandai Selesai`, `Siap kirim`. |
| PB-AC13 | PB-BR2 | Given a PO amendment that cancels 300 pcs of an item whose batches total 1.000 pcs, then the next batch save is checked against the new net quantity, and existing batches are not changed. |

### Abuse cases

| Case | Handling |
|---|---|
| Forged batch quantity above the net quantity | The server checks the sum (PB-BR2). |
| Two tabs finish and ship at once | Revision and a row lock on the item serialize the gate and the shipment (D11 to D14). |
| Undo a finished batch after it shipped | Refused (PB-BR7). |

### Coverage

| # | Category | Status |
|---|---|---|
| C1 | Problem and outcome | Clear (user) |
| C2 | Actors, permissions | Clear (tracking write key, no new key) |
| C3 | Scope, non-goals | Clear (user: first slice has no shipment link) |
| C4 | Rules and examples | Clear (PB-BR1 to PB-BR11, PB-AC1 to PB-AC13); A1 to A4 are assumptions |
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
- ASSUMPTION A5 (design): an unfinished batch without shipment use can be removed (`DELETE`). Confirm at the start bundle.

### Ready

Ready: 2026-12-14, user (assumptions A1 to A4 accepted). Next: `feature-design` (ARC: `data.md`, `api.md`, `flow.md`; SA: `ui.md`).
Roster: inline, Codex gpt-6-luna medium as the reviewer, cap 5 (Full). Finish: stop before push. GitHub tracking: no.
