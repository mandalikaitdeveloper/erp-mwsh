# Plan: back-merge main (QC final decision #995) into staging, Penyerahan on items

Date: 2026-12-21 · Branch: `feature/qc-back-merge-items` (flow §2.0) · Tier: Full (migrations, shared contract, permission key, cross-module stock posting) · Job: feature
Modules: [qc/final-decision](../modules/qc/final-decision/README.md) (from main), [purchase/po-qc-items](../modules/purchase/po-qc-items/README.md) (staging S4-2)

## Discovery

### Problem and impact

- Problem: `origin/main` `ed062d6ff` (PR #995, QC receiving final decision) and `staging` `2997cb497` both built a `Penyerahan` (QC → destination warehouse) in the same paths (`qc/penyerahan/`), on different tables and different stock ledgers. A plain merge gives 135 conflicting paths and two data models.
- Who: QC staff and warehouse staff on the staging server; every developer who merges into `staging` next.
- Outcome: `staging` holds #995 behavior. The #995 `Penyerahan` model (`qc_handovers`, status `SENT`, receipt by the destination warehouse) is the only one. Its stock posting runs on the item stock ledger (`items`, `item_stocks`), not on the old stock ledger.
- Success signal: no conflict marker; every #995 BR of `docs/modules/qc/final-decision/README.md` still passes on `staging`; the item ledger, the item unit, and the PO line factor of staging S4-2 still hold (BR2, BR5); the S4-2c exits answer 404 (AC11); all gates of the backend and frontend Definition of done are green.
- Non-goals: no new behavior beyond #995 and the item posting; no change to `main`; no production deploy (the user owns it).
- Affected modules: qc (incoming, penyerahan, issue, attachment, internal), forecast (stock helpers, RM planning tests), warehouse (stock opname, archive guards), item (trash open documents), purchase (tracking internal files), shared (qc, rbac, enums, purchase compat), web (qc features, sidebar, permission scopes, routes), docs, skills, lessons.
- User decision (2026-12-21, prompt): the #995 model wins over the staging `qc_penyerahan`; stock posting moves to items; the 12 main migrations get new dates after `20261218120000`.

### Codebase findings (checked 2026-12-21; merge base `3a20e5205`; main +324 commits, staging +3270)

- Trial merge (`git merge-tree --write-tree HEAD ed062d6ff`): 135 paths. 112 content, 14 add/add, 7 modify/delete, 2 file location. List: `/tmp/qc-back-merge/conflicts.txt`.
- Conflicts per layer: API tests 37, web features 34, web tests 24, API modules 15, shared 11 (rbac 4, qc 4, purchase 2, enums 1), docs and lessons 3, skills 2, web routes 2 + `routeTree.gen.ts`, Prisma schema 1, Postman 1, `apps/api/package.json` 1, `docs/DESIGN.md` + `design.rules.json` 2, `apps/api/src/lib` 1, web components 1.
- add/add on the same `penyerahan` paths (API controller, route, service, route test; shared schema and test; web route, detail, form schema, queries, service, hook, fixtures, service test). Main: 600-line service on `qc_handovers`. Staging: 434-line service on `qc_penyerahan`.
- modify/delete: staging deleted `apps/api/src/lib/stock-ledger.ts`, its test, `qc/internal/fg-pair.shared.ts`, `qc-flow.fixture.ts`, `incoming.fg.test.ts`, `incoming.direct-lot-destination.test.ts`, and lesson L488. Main edited them.
- Main's `penyerahan.service.ts:7` uses `lockStockWarehouse` and `postStockEntries` from `lib/stock-ledger.ts`. Staging posts QC stock with `postItemQcGroups` and `itemQtyOfLine` (`qc/internal/direct-stock.shared.ts:23-75`) on `lib/item-stock-ledger.ts`.
- file location: main added two files under `purchase/tracking/internal/`; staging moved that folder up one level.
- Schema: staging has both `QCHandover`/`QCHandoverItem` (dormant since #925, `schema.prisma:4056-4135`) and `QCPenyerahan`/`QCPenyerahanLine` (`schema.prisma:4136+`, migration `20261215100000_qc_item_flow_penyerahan`). Main has only `QCHandover*` and adds `SENT`, `received_qty`, `difference_reason`, and three CHECKs (`20261217140000`, `20261217140100`).
- `20261215100000_qc_item_flow_penyerahan` also adds non-Penyerahan columns: `purchase_receipt_items.item_stock_movement_id`, `qc_issue_items.posting_group_id`/`reverse_posting_group_id`, `qc_loan_settlements.posting_group_id`, and the audit kinds `PENYERAHAN_POSTED`/`PENYERAHAN_REVERSED`. These stay whatever the fate of `qc_penyerahan` is.
- Lot place: main tracks it on `qc_lots.stock_place` (`QCLotStockPlace`, added by `20261216094251`, NOT NULL by `20261216133617`). Staging has no such column; it keeps QC stock as item stock in the QC warehouse (S4-2b). Two models of "where the GOOD stock sits".
- Permission keys: both sides have `qc:penyerahan:read|submit|reverse`; main adds `qc:penyerahan:receive` (`packages/shared/src/rbac/permissions.ts`, main line 205).
- `qc_penyerahan` readers on staging outside the module: `item/item-trash.open-documents.test.ts`, `warehouse/stock-opname`, `forecast/rm` (2 tests), `purchase/tracking`, `qc/incoming` (4), `qc/issue` (2), `setup.ts` and `setup.reset.test.ts`, migration tests `qc-item-flow-penyerahan` and `qc-warehouse-reject-flows`.
- Practice (L138, folded in `branch-finish` §1): after a merge of the base, rename an *unreleased* migration that sorts before the base's newest migration. The 12 main migrations (`20261216074707` to `20261219090000`) sort before staging's `20261218120000` except the last one.
- Mapping gaps `qc_penyerahan` → `qc_handovers` (`schema.prisma:4136-4200` vs main `QCHandover`): `handover_number`, `occurred_on`, `created_by`, `created_by_id` are NOT NULL in the target, but `penyerahan_number` and `submitted_*` are nullable in the source (DRAFT rows). The target has one `receive_posting_group_id` per document (unique); the source has one `posting_group_id` per line. The target has `fg_id` per item; the source has none (items model). Staging status `POSTED` has no `SENT` step.
- Backfill risk: main's `20261216133617` sets `stock_place` from `coverage_rule` only (DIRECT → DESTINATION, else QC_WAREHOUSE). On staging, a lot already moved by a POSTED `qc_penyerahan` is in the destination; this backfill marks it QC_WAREHOUSE.
- Data: the local dev database `erp_v1` stops at `20261122140000` and has no `qc_penyerahan` table. The row counts of `qc_penyerahan` on the staging server and of `qc_handovers` in production are unknown.

### Weak points of the request (challenge)

1. **[Certain → answered Q1: not deployed] Renaming the 12 migrations breaks production if they are already applied there.** Main is production. If #995 is deployed, `_prisma_migrations` in production holds the old names. The next release PR (`staging` → `main`) then carries the renamed folders as new migrations, and `migrate deploy` fails on `ADD VALUE 'SENT'` (already exists). L138 allows the rename only for unreleased migrations. → Q1.
2. **[Certain] Two lot-place models.** Main's `stock_place` (QC_WAREHOUSE / DESTINATION) and staging's QC warehouse item stock describe the same fact. After the merge both exist; the design must say which one is the source of truth and keep the other in step, or derive one from the other. → Q3.
3. **[Likely] `qc_penyerahan` rows on the staging server.** If staging users posted Penyerahan documents, dropping the table loses posted item stock movements' parent documents. → Q2.
4. **[Certain] Size.** 135 paths plus a rewrite of the #995 stock posting is not a mechanical back-merge. It needs the Full flow (design delta, plan, reviews), not a chore plan mini like `2026-12-14-back-merge-handover-removal.md`.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | After the merge, `staging` has one Penyerahan model: `qc_handovers` and `qc_handover_items`, with the #995 statuses (`SENT` → `RECEIVED` / `REJECTED` / `REVERSED`) and the receipt by the destination warehouse (final-decision BR37–BR40). | User 2026-12-21 |
| BR2 | Every stock movement of a Penyerahan (receipt, partial receipt, reverse) posts on the item stock ledger (`item_stocks`, item stock movements), never on the old stock tables. | User 2026-12-21 |
| BR3 | The 12 main migrations run after `20261218120000` on a fresh `staging` database, in their original relative order. | User 2026-12-21; L138 |
| BR4 | The non-Penyerahan columns of `20261215100000` stay. | Codebase finding |
| BR5 | Main wins over the staging S4-2b/S4-2c QC flow too. A receipt posts HOLD in Gudang QC and the decision moves it (#995). The S4-2c QC exits are removed: "Lepas ke Good" (`qc_issue_releases`), the return without a stock move, and the settlement REJECT exit. The issue REJECT refusal stays, because main refuses REJECT too (BR9; T7 decision, 2026-12-21). The QC flow keeps only the item ledger (BR2) and the item unit with the frozen factor of the PO line. | User 2026-12-21 (D1 reopens BR5) |
| BR6 | Every `qc_penyerahan` row and its lines move into `qc_handovers` and `qc_handover_items` in one migration. Then `qc_penyerahan`, `qc_penyerahan_lines`, and `QCPenyerahanStatus` are dropped. The item stock movements of the moved rows stay and stay linked. | User 2026-12-21 (Q2) |
| BR7 | `item_stocks` hold the real balance. `qc_lots.stock_place` stays as the lot status that #995 reads; every write that moves lot stock sets it in the same transaction. | User 2026-12-21 (Q3) |
| BR9 | Main wins for QC. The #995 QC code, contract, screens, and migration SQL stay as in `ed062d6ff`. Staging adapts to them. The only changes to #995 code: stock posting on the item ledger (BR2), the migration folder names (BR8), and what staging-only checks demand. | User 2026-12-21 (Q5–Q8) |
| BR10 | Moved `qc_penyerahan` rows: a DRAFT is not moved; it has no number, no destination, no line quantity, and no stock effect (`20261215100000` `qc_penyerahan_draft_check`). The migration reports the count it drops. Each line of a POSTED or REVERSED document becomes one `qc_handovers` document with one item. Its number is the old number for the first line by `created_at`, then `<number>-2`, `<number>-3`. Status POSTED → `RECEIVED`, REVERSED → `REVERSED`. `received_qty` = `qty`, `surrendered_by` = `submitted_by`, `received_at` = `submitted_at`, `received_by_id` NULL, `received_by_name` "Penyerahan lama (langsung diterima)", `receive_posting_group_id` = the line's `posting_group_id`, `reverse_posting_group_id` = the line's `reverse_posting_group_id`. The #995 CHECKs stay unchanged. | User 2026-12-21 (Q5, Q6; F1, F2 of DESIGN r1) |
| BR11 | No extra `stock_place` update. Staging Penyerahan already keeps `handed_over_qty` (`penyerahan.service.ts:280`, `:348` at HEAD), and the #995 model marks a handed-over lot `QC_WAREHOUSE` with `handed_over_qty` > 0 (`20261216094251` lines 179-182, 206-209). The #995 backfill is correct as it is. | User 2026-12-21 (Q7, main wins); F3 of DESIGN r1 |
| BR12 | Audit rows `PENYERAHAN_POSTED` → `HANDOVER_RECEIVED`, `PENYERAHAN_REVERSED` → `HANDOVER_REVERSED`, linked to the moved document. Then `QCAuditEventType` has the main value set (no `PENYERAHAN_*`). | User 2026-12-21 (Q8); BR9 |
| BR13 | A Kertas Tester lot has no FG pair on items. A Penyerahan to an FG destination posts the lot's own item (item_type FG) at the FG warehouse. `qc_handover_items.fg_id` stays NULL. | User 2026-12-21 (D2); po-qc-items ID3 |
| BR14 | Once per environment, after the migrations: a staging lot with `quality_status` NULL after the #995 backfill and `accepted_qty` > 0 is undecided. Its eligible quantity is `good_qty` when `issued_permanent_qty`, `loan_outstanding_qty`, `handed_over_qty`, `allocated_good_qty`, and `reject_qty` are 0. For each eligible lot: lot `good_qty` → 0, `hold_qty` += that quantity, and the item ledger posts GOOD − / HOLD + in its QC warehouse, in one transaction. A lot with an undecided quantity and any downstream value is not moved; the script lists it for a manual decision and exits non-zero. | Derived from BR5 (A2 withdrawn); F6 of DESIGN r1 |
| BR15 | The QC part of the English names of `docs/modules/item/release/data.md` §10 (S12f at `1425db521`; README Q59, Q64, BR36; S12f Q66 moved it here) lands in this branch: `qc_incomings.sj_number`, `sj_date`, `sj_document_required` → `delivery_note_number`, `delivery_note_date`, `delivery_note_document_required`; `qc_incoming_items.sj_qty` → `delivery_note_qty`; `qc_counts.matches_sj` → `matches_delivery_note`; `QCAttachmentDocumentType.SURAT_JALAN` → `DELIVERY_NOTE`; the function `qc_arrival_sj_document_check`, its three constraint triggers, the indexes `qc_incomings_sj_date_idx` and `qc_incomings_sj_number_trgm_idx`, the CHECK `qc_incomings_sj_after_receipt_check` when it still exists, and the PostgreSQL 18 named NOT NULL constraints take the `delivery_note` names. Rename only; every value is kept. Wire fields and code follow with no alias. UI text stays Indonesian ("Surat Jalan", "SJ"). `pj_account_id` and the company terms (opname, penyerahan, bardat, rekap, acuan, edar) stay out of scope. | User 2026-12-21 (scope hand-off from S12f) |
| BR16 | The planning stock of an item (RM planning, RM Open PO, discontinue) is its GOOD plus its HOLD in a QC Warehouse (Gudang QC). REJECT does not count, and HOLD outside a QC Warehouse does not count. Reason: in the #995 flow a receipt posts HOLD in Gudang QC until the decision; without it the planning sees received goods as missing (main tests `rm-open-po.received` AC14–AC16 expect them). This replaces staging's "HOLD does not count" (`src/test/forecast/discontinue/material.service.test.ts:70`) and A4. | User 2026-12-21 (T8b gap) |
| BR8 | The 12 main migrations get new names `20261221090000` to `20261221091100` (one minute apart, original order). Production has not applied them. | User 2026-12-21 (Q1) |

### Acceptance criteria

| ID | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1 | Given a RELEASE lot with GOOD 10 in Gudang QC, when QC sends a Penyerahan, then the document is `SENT` and the 10 are reserved; a Goods Issue for them is refused. |
| AC2 | BR1, BR2 | Given that `SENT` document, when a holder of `qc:penyerahan:receive` on the destination receives 8 with a reason, then the item stock of the destination rises by 8, Gudang QC falls by 8, and 2 are free GOOD in Gudang QC. |
| AC3 | BR1 | Given that `SENT` document, when the sender tries to receive it, then the API refuses it (final-decision BR39). |
| AC4 | BR2 | Given a `RECEIVED` document, when it is reversed, then the item stock movements of the receipt are reversed and no old stock table row changes. |
| AC5 | BR3 | Given an empty `_test` database, when `migrate deploy` runs, then all migrations apply and `test:migration` passes. |
| AC7 | BR10 | Given a staging `qc_penyerahan` POSTED `QCP-001` with lines of 5 and 3, and a DRAFT, when the data migration runs, then `qc_handovers` holds `QCP-001` (RECEIVED, received_qty 5) and `QCP-001-2` (RECEIVED, received_qty 3), each with its line's posting group; the DRAFT is gone; the notice says 1 draft dropped; `qc_penyerahan` does not exist. |
| AC8 | BR11 | Given a non-DIRECT lot with `handed_over_qty` 10 from a staging Penyerahan, when the migrations run, then its `stock_place` is `QC_WAREHOUSE` and `qc_lots_stock_place_check` passes. |
| AC10 | BR14 | Given an undecided lot with `good_qty` 10 and no downstream, when the script runs twice, then the lot has `good_qty` 0 and `hold_qty` 10, Gudang QC has GOOD −10 and HOLD +10 once, and the second run posts nothing. Given an undecided lot with `issued_permanent_qty` 2, then the script lists it, moves nothing for it, and exits 1. |
| AC11 | BR5 | Given the merged API, when a client calls each S4-2c route (`/qc/issue/:slug/release`, its reversal, the return without a stock move), then the API answers 404; the #995 issue, return, and settlement tests of main pass on the item ledger. |
| AC12 | BR2 | Given a DIRECT lot of 10 at an RM destination, when QC releases it back with the #995 release step, then the destination GOOD falls 10 and Gudang QC HOLD rises 10 in the item ledger; with the destination under stock opname the API answers 409 `STOCK_WAREHOUSE_FROZEN` and nothing moves. |
| AC13 | BR15 | Given an incoming with `sj_number` "SJ-1" and `sj_date` 2026-12-01, an item with `sj_qty` 10, a count with `matches_sj` true, and an attachment of type `SURAT_JALAN`, when the migrations run, then the same rows hold `delivery_note_number` "SJ-1", `delivery_note_date` 2026-12-01, `delivery_note_qty` 10, `matches_delivery_note` true, and type `DELIVERY_NOTE`; the catalog of schema `public` (column, enum value, function name and body, trigger, index, constraint) has no name with `sj_` or `SURAT_JALAN` and has each new name (the S12f N0 check, AC58); the arrival document check still refuses a receipt without its required document; `rg -e sj_number -e SURAT_JALAN apps/api/src apps/web/src packages/shared/src apps/api/prisma/schema.prisma` finds only `src/test/migration/` and the accepted BR15 exception: `apps/api/src/modules/application/qc/incoming/internal/incoming-stored-result.shared.ts` and its test (a result stored before the rename keeps its old keys; ledger rows of the S12f exception). |
| AC14 | BR16 | Given an RM item with GOOD 40 in its main warehouse, HOLD 60 and REJECT 5 in Gudang QC, and HOLD 7 in a non-QC warehouse, when RM planning and the discontinue material report read the stock, then both show 100. |
| AC9 | BR12 | Given an audit row `PENYERAHAN_POSTED`, when the migration runs, then it is `HANDOVER_RECEIVED` with `handover_id` set, and `PENYERAHAN_POSTED` is not an enum value. |
| AC6 | BR5 | Given a lot received 10 (PO line factor 1000, RM item unit gram), when QC receives it, then the item stock of Gudang QC has HOLD +10000 and GOOD 0; `POST .../release` of S4-2c returns 404. |

### Coverage

| Category | Status | Source / question |
|---|---|---|
| Problem and outcome | Clear | User 2026-12-21 |
| Users and roles | Clear | final-decision BR39; permission keys |
| Data model | Clear | Q2, Q3, Q5–Q8 (user 2026-12-21) |
| Business rules | Clear | BR1–BR14 |
| Migration and rollout | Clear | Q1, Q2, BR8, BR10–BR12 |
| Integrity and concurrency | Clear | #995 CHECKs; item ledger locks (`lib/stock-lock.ts`) |
| Permissions | Clear | `qc:penyerahan:receive` added from main |
| UI | Clear | #995 screens win (BR1) |
| Errors | Clear | #995 service messages |
| Reporting and planning | Clear | main's forecast stock helpers win (BR9) on item stock (BR7) |
| Audit | Clear | BR12 |
| Performance | N/A | no new query shape beyond #995 |
| Organization scope | N/A | no organization boundary |

### Clarifications

### Session 2026-12-21

- Q: Which Penyerahan model wins? → A: #995 (`qc_handovers`, `SENT` → warehouse receipt); stock posting moves to items. (user prompt)
- Q: Migration order? → A: new dates after `20261218120000` for the 12 main migrations. (user prompt)
- Q1: Are the 12 #995 migrations applied in production? → A: not deployed; rename is safe (L138).
- Q2: Fate of `qc_penyerahan`? → A: move the data into `qc_handovers`, then drop.
- Q3: Lot place source of truth? → A: item stock is the balance; `stock_place` stays in step as the lot status.
- Q4: Run shape? → A: Pipeline (orchestrator); the roster is asked at orchestrator O0.
- Q5: DRAFT rows? → A: "1; main wins, it is the latest revision" → CANCELLED with a reason (BR10).
- Q6: POSTED rows? → A: "do not change main" → RECEIVED with receiver NULL; #995 CHECKs unchanged (BR10). [Likely] interpretation.
- Q7: stock_place backfill? → A: "main is the latest" → #995 migration unchanged; fix in the new data migration (BR11). [Likely] interpretation.
- Q8: old audit kinds? → A: "main" → remap to `HANDOVER_*`, drop `PENYERAHAN_*` (BR12). [Likely] interpretation.

- D1: S4-2c QC REJECT exits vs main? → A: remove them; main wins fully (BR5 changed; Ready asked again).
- D2: Kertas Tester pair? → A: no pair on items (BR13).
- D3: Port method? → A: one adapter in `qc/internal/`.
- D4: Posting group? → A: one group per document action; entries summed per ledger key.
- F1 (DESIGN r1): DRAFT rows cannot meet the `qc_handovers` NOT NULL columns → A: do not move them (user 2026-12-21).
- F2 (DESIGN r1): one group per line vs one per document → A: one target document per source line (user 2026-12-21).
- Q: "Follow Kujangga's decision" vs the note of another session to keep `qc_penyerahan` names → A: Q2 stands; drop `qc_penyerahan` (user 2026-12-21).
- ASSUMPTION A1: the S4-2c schema (`qc_issue_releases`, `qc_issue_items.released_qty`, audit kinds `ISSUE_RELEASED*`) stays dormant; no drop migration (precedent #925 BR7). The warehouse disposal part of `20261215120000` stays live.
- ~~ASSUMPTION A2~~ withdrawn 2026-12-21: the #995 backfill gives a status only to lots with an active decision (`20261216094251` lines 184-196). An undecided staging lot keeps its quantity in GOOD, but the #995 decision takes it from HOLD. Replaced by BR14.

#### Open for ARC (design, not business)

- One `receive_posting_group_id` per document vs one `posting_group_id` per source line: how the moved POSTED rows keep their item stock movement links.
- `fg_id` per handover item vs the item model on staging.
- Postgres cannot drop an enum value in place: BR12 needs a type rebuild.

### Ready

Ready: 2026-12-21, user (Mikael Aditya N) — reopened 2026-12-21 by D1 (BR5); Ready asked again

Next: ARC (no new screen: the #995 screens win, BR9).

#### SA hand-off note

- Self-review: 12 BR, 9 AC, every coverage category Clear or N/A. Q6–Q8 answers are interpretations marked [Likely]; the user accepted them at the Ready stop.
- Open for ARC: the three design items above; the item posting map of the #995 service; the conflict resolution per path (`/tmp/qc-back-merge/conflicts.txt`).
- SA executor: claude:opus-5-5 (this session, inline).

## Design

Scope: `module` (qc), with touched neighbors (warehouse stock opname, item trash, forecast RM tests, purchase tracking).
The module folder `docs/modules/qc/final-decision/` arrives with the merge commit, so this section holds the design delta. Task T-docs copies it into that folder after the merge.

### Approach

| Approach | Cost | Risk | Reversible |
|---|---|---|---|
| **A. Merge with main's QC files, port the ledger calls through one `qc/internal` adapter** (chosen, D3) | Medium: 13 files, about 20 call sites | Low drift from #995: each call site changes one import and one call | Yes, plain code |
| B. Keep the staging QC files, re-apply #995 behavior on them | High: #995 rewrote `incoming.service` (−1586 lines) | High: #995 BR37–BR47 rebuilt by hand | Yes, but long |

### Conflict resolution per layer (135 paths, `/tmp/qc-back-merge/conflicts.txt`)

| Group | Rule |
|---|---|
| `qc/**` API, shared `qc/**`, web `features/qc/**`, `app/(application)/qc/**`, their tests | Take main (BR5, BR9). Then apply the item port (below). Delete staging-only QC files of the `qc_penyerahan` and S4-2c flows. |
| `qc/internal/direct-stock.shared.ts` | Keep the staging item functions (`postItemQcGroups`, `readItemLines`, `itemQtyOfLine`). Add main's `postDirectStock` and `directTargets`, ported. |
| `lib/stock-ledger.ts`, its test, `inventory/fg|rm/stock/*` | Stay deleted (staging). |
| `qc/internal/fg-pair.shared.ts`, `qc-flow.fixture.ts`, `incoming.fg.test.ts`, `incoming.direct-lot-destination.test.ts` | Deleted unless a ported main test needs the fixture; then port the fixture to items. FG pairing is gone (BR13). |
| `purchase/tracking/internal/*.shared.ts` (file location) | Move to the staging folder `purchase/tracking/`. |
| Outside qc: `warehouse`, `item`, `forecast`, `purchase`, `integration` | The merge commit keeps the staging side of each conflict hunk and every non-conflicting hunk of main. Those conflict hunks of main are #995 features too (T11 shippable quantity, T17 surplus and shortage flag, T20 Di QC, T28, T33): the owner task re-applies each on the item model (N7, BR9). Reads of `qc_penyerahan` move to `qc_handovers`. |
| `packages/shared/rbac/*` | Union: staging keys plus `qc:penyerahan:receive` with main's level and dependency rows. Remove the S4-2c keys (BR5). |
| `packages/shared/enums.ts` | Main's QC enums. Remove `QCPenyerahanStatus`. Keep the S4-2c Prisma enum values in shared while Prisma keeps them (A1, parity). |
| `schema.prisma` | Union, then: main's QC models win; drop `QCPenyerahan*` (BR6); S4-2c models stay (A1). |
| `routeTree.gen.ts` | Regenerate. |
| docs, lessons, skills, `DESIGN.md`, `design.rules.json`, Postman | Keep both; renumber colliding lesson ids to the next free id (precedent 2026-12-14 plan, Design 4). L488: keep deleted. |

### Revision R (2026-12-21, after the T6 report)

The T6 launch proved that D3's premise was wrong: #995 QC code is built on RM and FG (main has no items), so the port changes the item identity, not only the ledger calls. User 2026-12-21: keep main's files as the base (option 1, BR9). Inventory at the Fork SHA: API qc non-test files hold about 72 RM/FG references in 10 files (`incoming-arrival.shared.ts` 16, `release-step.shared.ts` 13, `penyerahan.service.ts` 12, `handover.shared.ts` 11, `incoming-read.shared.ts` 10, the rest 1–4); `packages/shared/src/qc` holds 15 (`incoming.schema.ts` 9, `penyerahan.schema.ts` 6); web qc about 47 in 10 files.

- R1 Contract item shape. The RM/FG identity fields at HEAD `c8269e56a`+ (grep of `packages/shared/src/qc`, 2026-12-21): `incoming.schema.ts` — `QCRawMaterialReferenceSchema` (:73), `QCFinishedGoodReferenceSchema` (:82), `QCLotReferenceSchema.fg` (:118), `QCIncomingLotResponseSchema.fg` (:492), `QCIncomingItemResponseSchema.rm` (:518) and `.paired_fg` (:531); `penyerahan.schema.ts` — `ResponseQCPenyerahanLotSchema.rm`/`.fg` (:130, :132) and `QCPenyerahanItemResponseSchema.rm`/`.fg` (:162, :164). Each `rm` becomes the staging item fields: spread `purchaseItemLineFields` (as staging did at `2997cb497`, `incoming.schema.ts:88-90`, `:422`, `:434`). Each `fg` and `paired_fg` field is removed (BR13: no FG pair on items; the item itself carries `item_type`). Then `QCRawMaterialReferenceSchema` and `QCFinishedGoodReferenceSchema` have no user and are removed. Main's other fields stay (BR9). Task T2c; its tests assert the item fields and the absence of `rm`, `fg`, `paired_fg` on each of these schemas.
- R2 Helpers that main code imports and staging does not have. Each maps to a staging primitive, owned by T6a in `qc/internal/`: `lot-unit.shared` (`effectiveLotUnit`, `readLotUnits`) → the PO line unit and the item unit through `qcItemFields` and `itemQtyOfLine`; `destination-warehouse.shared` `isActivePairFg` → removed (BR13); `qc.shared` `lockLots`, `LockedLot` → `lockItemLots`, `LockedItemLot` (staging `qc.shared.ts:287`, `:384`); `assertFgWholeQuantities` → the item unit check of `itemUnitQuantity` (whole for an FG item); `destinationMismatch` → main's rule on the item type; `purchase/internal/purchase.coverage.*` → `lib/purchase-coverage` (staging).
- R3 Receipt movement. `purchase_receipt_items.item_stock_movement_id` is unique per row, so a receipt posts one group per receipt row (no sum), as staging `postItemQcGroups` did. The T5 adapter gets a mode without the sum for that caller (T6a). Other callers keep D4.
- R4 Task split of the old T6 (one large backend task per launch, L215). Every file of `qc/incoming/` and `qc/internal/` at the be branch has one owner:
  - T6a: `qc/internal/qc.shared.ts`, `qc/internal/qc-item-stock.shared.ts`, new R2 helpers in `qc/internal/`, `qc/incoming/internal/incoming-lock.shared.ts`, `incoming-stored-result.shared.ts`, `incoming-destination.shared.ts`.
  - T6b: `qc/incoming/incoming.receive.service.ts`, `internal/incoming-arrival.shared.ts`, `incoming-arrival-files.shared.ts`, `incoming-arrival-lock.shared.ts`, `incoming-receive.shared.ts`, `incoming-receive-correction.shared.ts`, `incoming-multipart.shared.ts`, `incoming-shipment-list.shared.ts`.
  - T6c: `qc/incoming/incoming.count.service.ts`, `incoming.decision.service.ts`, `incoming.final-decision.service.ts`, `incoming.supplier-batch.service.ts`, `internal/incoming-count-posting.shared.ts`, `incoming-count-view.shared.ts`, `incoming-decision-correction.shared.ts`, `incoming-decision-photos.shared.ts`, `incoming-decision-posting.shared.ts`, `incoming-decision-rules.shared.ts`, `incoming-decision-view.shared.ts`, `incoming-undecided-stock.shared.ts`.
  - T6d: `qc/incoming/incoming.service.ts`, `incoming.controller.ts`, `incoming.route.ts`, `incoming.decision.controller.ts`, `incoming.decision.route.ts`, `incoming.schema.ts`, `internal/incoming-read.shared.ts`.
  - T6e: `qc/internal/release-step.shared.ts`, `qc/internal/direct-stock.shared.ts`.
  - T7: `qc/internal/goods-issue.shared.ts`, `qc/issue/**`. T7b: `qc/internal/handover.shared.ts`, `qc/penyerahan/**`, `qc/qc.route.ts`, `qc/attachment/**`, and any other `qc/internal/` file not listed above.
  - Outside qc, QC contract consumers: API `purchase/tracking/tracking-quantity-flag.shared.ts`, `purchase/po/reject-followup/*`, `purchase/internal/reject-followup.shared.ts` (T8b); web `features/purchase/tracking/*`, `features/purchase/po/po.service.ts` (T15b). `apps/web/src/features/forecast/rm` imports no `@erp/shared/qc` schema (grep 2026-12-21), so R1 needs no change there; its `.rm` names are the forecast domain. T7, T7b, T8b also replace RM/FG by the item fields in their files. The web continuation T15b replaces them in `apps/web` after T2c.

### Item ledger adapter (D3, D4, BR2)

- New file `apps/api/src/modules/application/qc/internal/qc-item-stock.shared.ts`. It takes main's entry shape keyed by lot (`lot_id`, `warehouse_id`, `stock_condition`, `delta` in the PO line unit, `path`).
- It reads the lot's `item_id`, `item_type`, and the frozen line factor in one statement. It converts each delta with `itemQtyOfLine`. It sums entries with the same ledger key (`item_id`, `warehouse_id`, `stock_condition`) and drops a zero sum (D4).
- Lock order (F5), unchanged for each #995 caller: the document row (for example `qc_handovers` `FOR UPDATE`), then the incoming, then the lots in id order, as main does (`penyerahan.service.ts:502-505` at `ed062d6ff`). The adapter then locks each distinct Warehouse with `lockItemStockWarehouse` in id order, then the distinct items with `lockItemStockItems` (sorted), then posts. It never locks a document, incoming, or lot.
- It posts one group per document action through `postItemStockEntries`, and returns the group id and the movement id per ledger key. The caller stores the group id where main stores it (for example `receive_posting_group_id`). Per-lot provenance stays where #995 keeps it: the document item rows (`qc_handover_items.qty`, `received_qty`) and the lot counters; the old ledger keyed by RM or FG had no lot either (F4).
- Idempotency (F4): the adapter passes the caller's idempotency context to `postItemStockEntries` unchanged. A #995 action that has an idempotency key on main keeps its scope, key, and request hash; one without keeps none. The adapter adds no new key.
- It maps `STOCK_INSUFFICIENT` to `DIRECT_STOCK_SHORT_MESSAGE` (as `postItemQcGroups`).
- Opname freeze (F5): the item ledger refuses a frozen Warehouse after its replay check (`item-stock-ledger.ts:8-12`). `release-step.shared.ts` keeps its preflight and its plan report: it imports `assertWarehouseNotFrozen` from staging `lib/stock-lock.ts` (`item-stock-ledger.ts:4`) and keeps main's `frozenWarehouses` read as a local query in `qc/internal/` if `lib/stock-lock.ts` has no map form.
- The adapter lives in `qc/internal/`, not `lib/`: it reads QC lots (A08).

### Migrations (BR3, BR6, BR8, BR10–BR12)

1. Rename the 12 main folders to `20261221090000` … `20261221091100`, same order. Do not edit their SQL (BR9).
2. New `20261221100000_qc_penyerahan_to_handovers` (data, hand-written):
   - Precheck: every `qc_penyerahan` line lot exists in `qc_lots`, and each moved document has one source and one destination warehouse.
   - Prechecks (each `RAISE EXCEPTION` names the rule): every non-DRAFT line has `qty` > 0, `posting_group_id` NOT NULL, and its lot in `qc_lots` with `qc_warehouse_id` = the line's; every REVERSED line has `reverse_posting_group_id`; no target number (`<number>` or `<number>-n`, at most 30 characters) exists in `qc_handovers`; no line group is already a `receive_posting_group_id` or `reverse_posting_group_id` in `qc_handovers`.
   - `RAISE NOTICE` the count of DRAFT documents and lines that are dropped (BR10).
   - Insert one `qc_handovers` row per non-DRAFT line (BR10): `source_warehouse_id` = the line's `qc_warehouse_id`, `destination_warehouse_id` and `destination_kind` from the document, `occurred_on` = `submitted_at::date`, `created_by`/`created_by_id` = `submitted_by`/`submitted_by_id` (NOT NULL by `qc_penyerahan_submit_check`), `surrendered_by_id`/`surrendered_by_name` = the same, reversal fields from the document.
   - Insert its one `qc_handover_items` row: `qty`, `received_qty` = `qty`, `fg_id` NULL (BR13).
   - Target CHECKs that each row must meet, proved by the prechecks: `qc_handovers_receive_check` (`20261216094251` lines 171-176), `qc_handovers_sent_check` and `qc_handovers_receiver_check` (`20261217140100`), `qc_handover_items_received_qty_check`.
   - Remap audit rows (BR12, F11 of DESIGN r2): staging writes `source_id` = the source document and `posting_group_id` = the line's group (`penyerahan.service.ts:300-304`, `:364-369` at HEAD). Match a `PENYERAHAN_POSTED` row by its `posting_group_id` to the line's `posting_group_id`, and a `PENYERAHAN_REVERSED` row to the line's `reverse_posting_group_id`. Set `handover_id` to that line's new document, `source_type` and `source_id` to the new document, and the kind per BR12. Precheck: every such row matches exactly one moved line; else `RAISE EXCEPTION`.
   - Drop `qc_penyerahan_lines`, `qc_penyerahan`, `QCPenyerahanStatus`.
3. New `20261221100100_qc_audit_event_type_main_values`: rebuild `QCAuditEventType` without `PENYERAHAN_POSTED` and `PENYERAHAN_REVERSED` (create the new type, alter the column with a cast, drop the old type, rename). It runs after step 2, because no row may hold a removed value. `ISSUE_RELEASED` and `ISSUE_RELEASE_REVERSED` stay (A1).

Final enum sets (F7, F12). Inventory of the QC enums that differ between HEAD and `ed062d6ff` (2026-12-21, parsed from both `schema.prisma`):

| Enum | Staging-only values | Main-only values | Final set (Prisma and `packages/shared`) |
|---|---|---|---|
| `QCAuditEventType` | `PENYERAHAN_POSTED`, `PENYERAHAN_REVERSED`, `ISSUE_RELEASED`, `ISSUE_RELEASE_REVERSED` | `LOT_PLACE_DECIDED` | Main's set + `ISSUE_RELEASED`, `ISSUE_RELEASE_REVERSED` (A1: `qc_audit_events` rows of the dormant release flow keep them). `PENYERAHAN_*` removed by migration 3 after the remap |
| `QCPenyerahanStatus` | `DRAFT`, `POSTED`, `REVERSED` | – | Removed (migration 2) |
| `QCHandoverStatus`, `QCIssuePurpose`, `QCAttachmentOwnerType`, `QCAttachmentDocumentType` | none | `SENT`; `PRODEV`; `DECISION`, `COUNT`; `BERITA_ACARA` | Main's set |
| `QCCountOutcome`, `QCDecisionRecommendation`, `QCDecisionResult`, `QCDefectSource`, `QCLotQualityStatus`, `QCLotStockPlace` | – (new on main) | all | Main's set |

Every other QC enum is equal on both sides. No staging-only value other than those above exists, so no other cast or backfill is needed.

Migration name map (F8). Each runs after `20261218120000_remove_legacy_permission_keys`. The 12 main migrations touch only QC tables, `notifications`, and enums; none touches an object that a staging migration after `3a20e5205` changed (checked 2026-12-21 for `notifications_source_check`, `qc_attachments_*_check`, `qc_arrival_sj_document_check`, `qc_counts_*`, `qc_decisions_*`, `NotificationType`, `QCAttachmentOwnerType`). T-migration proves it with `test:migration` on an empty `_test` database.

| Main name | New name |
|---|---|
| `20261216074707_qc_count_notification_type` | `20261221090000_qc_count_notification_type` |
| `20261216074827_qc_lot_count` | `20261221090100_qc_lot_count` |
| `20261216094034_qc_lot_quality_enum_values` | `20261221090200_qc_lot_quality_enum_values` |
| `20261216094251_qc_lot_quality` | `20261221090300_qc_lot_quality` |
| `20261216133617_qc_lot_stock_place_required` | `20261221090400_qc_lot_stock_place_required` |
| `20261217090000_qc_check_outcome_enum_values` | `20261221090500_qc_check_outcome_enum_values` |
| `20261217090100_qc_check_outcome` | `20261221090600_qc_check_outcome` |
| `20261217100000_qc_lot_box_lines` | `20261221090700_qc_lot_box_lines` |
| `20261217120000_qc_receive_packing_list` | `20261221090800_qc_receive_packing_list` |
| `20261217140000_qc_handover_sent_status` | `20261221090900_qc_handover_sent_status` |
| `20261217140100_qc_handover_receipt` | `20261221091000_qc_handover_receipt` |
| `20261219090000_qc_lot_batch_changes` | `20261221091100_qc_lot_batch_changes` |
4. BR14 HOLD move: not SQL. A one-off script `apps/api/scripts/qc-hold-backfill.ts` (`bun run qc:hold-backfill`). Per eligible lot, one transaction: lock the lot `FOR UPDATE`, re-read the BR14 predicate, update the lot counters, and post GOOD − / HOLD + with the item ledger idempotency context (scope `qc-hold-backfill`, key = lot id, `request_hash` of lot id + quantity; `item-stock-ledger.ts:56-65`). A replay returns the stored result and changes no counter. The ledger refuses a frozen warehouse with 409; the script then lists the lot and goes on. It runs after `migrate deploy` on each environment; the rollout note goes in the PR.

### Caller matrix (F10; port map 2026-12-21, paths at `ed062d6ff`)

| Caller | Old calls | Movement after the port (item ledger, item unit) |
|---|---|---|
| `incoming/incoming.receive.service.ts:240,265` | lock 1, post 1 | Receipt: HOLD + at Gudang QC |
| `incoming/incoming.service.ts:117` | lock 1 | Lock only |
| `incoming/internal/incoming-arrival.shared.ts:138,155,227` | lock 3 | Lock only (`lockItemStockWarehouse`) |
| `incoming/internal/incoming-decision-posting.shared.ts:30-35` | lock 1, post 1, direct 1 | Gudang QC: HOLD −(good+reject), GOOD +, REJECT +. DIRECT: GOOD → REJECT at the destination |
| `incoming/internal/incoming-undecided-stock.shared.ts:22-23` | lock 1, post 1 | ± HOLD at Gudang QC, or ± GOOD at the destination (DIRECT) |
| `internal/direct-stock.shared.ts:76-78` | lock 1, post 1 | `postDirectStock`: GOOD at the RM or FG destination (item_type decides; BR13) |
| `internal/goods-issue.shared.ts:83,201` | lock 1, post 1 | Issue: GOOD or HOLD − at Gudang QC or the destination |
| `internal/handover.shared.ts:67,151` | lock 1, post 1 | SENT: no movement. RECEIVED: GOOD − at Gudang QC, GOOD + of the same item at the destination (BR13) |
| `internal/release-step.shared.ts:80,118,121,141` | freeze 2, lock 1, post 1 | DIRECT lot back: GOOD − at the destination, HOLD + at Gudang QC (AC12) |
| `issue/issue.service.ts:434,527,599` | post 3 | Loan return HOLD/GOOD +, issue reversal, return reversal |
| `penyerahan/penyerahan.service.ts:529,580` | lock 1, post 1 | Reversal of RECEIVED: opposite of the receipt |
| `internal/fg-pair.shared.ts` | type only | Deleted (BR13) |
| `internal/qc.shared.ts:146` | comment | Keep staging item fields (`LockedItemLot`, `:299-332` at HEAD) with main's additions |

Outside qc (main did not change them since `3a20e5205`): keep staging. Readers of `qc_penyerahan` move to `qc_handovers`: `test/item/item-trash.open-documents.test.ts`, `warehouse/stock-opname`, `forecast/rm` (2 tests), `purchase/tracking`, `setup.ts`, `setup.reset.test.ts`; migration tests `qc-item-flow-penyerahan` and `qc-warehouse-reject-flows` stay for the history and add the drop.

### Frozen legacy tables (staging S12b)

- `qc_handover_items` is on the frozen list (`apps/api/src/test/arch/frozen-legacy-tables.arch.test.ts:29`, `docs/modules/item/release/data.md` §5). It becomes live again: T-port removes it from `FROZEN_TABLES` and from data.md §5, with a correction note that names this plan. `qc_handovers` is not on the list.
- The #995 code must name no other frozen table (`finishGood`, `rawMaterial`, `stockMovement`, `rMStock`, `fGStock`, ...). The FG pairing reads (`RawMaterial.paired_fg_id`, `FinishGood`) go with BR13. The arch test is the check.

### Contract and permissions

- Wire contract: main's `packages/shared/src/qc/**` wins. Remove the `qc_penyerahan` schemas and the S4-2c schemas.
- New key `qc:penyerahan:receive` (main). The role rows on staging get no automatic grant; an admin grants it. ASSUMPTION A3: as on main, no seed grant.

### Web

- Main's `features/qc/**` and `app/(application)/qc/**` win. Sidebar and permission scopes: union plus `receive`, minus S4-2c.
- No new screen beyond #995. `ui.md` of final-decision comes from main unchanged.

### SOP decisions

| Choice | Rule |
|---|---|
| Adapter in `qc/internal/`, not `lib/` | A08 |
| One group per document action, sum per key | Item ledger key (N4); D4 |
| Data migration hand-written, enum rebuild in its own migration | `backend-database`; L072 |
| HOLD move as an idempotent script, not SQL | Item ledger month rows (L238); idempotency S11 |
| Lock order Warehouse then items | `item-stock-ledger.ts` lock order |

## Change brief

- Merge `ed062d6ff` (PR #995) into this branch. The #995 QC model wins (BR1, BR5, BR9). Its stock posting moves to the item ledger through one `qc/internal` adapter (BR2, D3, D4).
- Rename the 12 #995 migrations after `20261218120000` (BR8). Add a data migration from `qc_penyerahan` to `qc_handovers` and an enum rebuild (BR6, BR10, BR12). Add the one-off HOLD script (BR14).
- Remove the staging `qc_penyerahan` and S4-2c QC code (BR5). Make `qc_handover_items` live again (Design → Frozen legacy tables).
- Design: `## Design` above (DESIGN review APPROVED at `e07830be6`). The module folder `docs/modules/qc/final-decision/` arrives with T1; T13 writes the item ledger delta there.
- Non-goals: no new #995 behavior, no change to `main`, no deploy, no drop of the S4-2c schema (A1).

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | – (discovery done) | Ready stop passed; SA hand-off note in `## Discovery` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T0–T2, T2b, T2c, T3, T4, T22, T13–T14 | Start bundle approved; merge commit; contract lock SHA; records | BE, FE (Mikael Aditya N); after T14: QA |
| BE | Mikael Aditya N | T5, T6a–T6f, T7, T7b, T8, T8b, T8c, T8d, T9–T12 | `be` tasks in the ledger, affected tests and API typecheck green, security evidence, CODE track review APPROVED, merged | ARC (records) |
| FE | Mikael Aditya N | T15, T15b, T16, T17 | `fe` task in the ledger, web gate and `test:ui` qc green, security evidence, CODE track review APPROVED, merged | ARC (records) |
| QA | Mikael Aditya N | T18–T21 | CODE branch review APPROVED, QA report PASS, sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T0 | docs | ARC | docs | `docs/plans/2026-12-21-back-merge-qc-final-decision.md` (Execution Context: approval, mode, executors) | `feature-plan` | – | Commit `docs(plan): back-merge QC final decision approved` exists before T1; `bun scripts/base-branch.ts --fetch --require` exits 0 | T3 |
| T1 | contract | ARC | merge | merge commit of `ed062d6ff`. Mechanical resolution only (N4): per path take the side that the rules of Design → Conflict resolution per layer name, keep or delete per those rules, move the two `purchase/tracking/internal/*.shared.ts` files, renumber colliding lesson ids. No hand edit inside a `apps/api/src` or `apps/web` file | `backend-dev-flow`, `frontend-dev-flow` | A08 | `git diff --name-only --diff-filter=U` prints nothing; `rg -n -e '^<<<<<<< ' -e '^>>>>>>> ' apps packages docs` finds nothing (positive control: `rg -c -e '^#' AGENTS.md`); the side picked per path is in the ledger; `git diff --stat HEAD^2 HEAD -- apps/api/src apps/web/src` shows only side picks (no new lines that neither parent has). Typecheck is expected red until T10 (N1) | T0 |
| T2 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`; `apps/api/prisma/migrations/2026122109*` (12 renamed folders), `20261221100000_qc_penyerahan_to_handovers/`, `20261221100100_qc_audit_event_type_main_values/`; `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts` (#995 hunks of N7), `packages/shared/src/qc/**` (main schemas as T1 took them; the S4-2c shared schemas stay until T22, L246), `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, their `.test.ts` | `backend-database`, `backend-auth` | D01, D06, D13, H01, S01 | One contract-lock commit (L111), two phases (O4; hand-written data SQL, L072). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the caller list; T2 writes that list from this typecheck output into the ledger (file, error count, owner task) (N1, L566) | T1 |
| T2b | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`; `apps/api/prisma/migrations/20261221100200_qc_delivery_note_names/`; `packages/shared/src/qc/**`, `packages/shared/src/purchase/tracking/**`, `packages/shared/src/enums.ts` (BR15 wire names; the lot reference with item fields, N8) | `backend-database` | D13, H01, H06 | Catalog scan of `sj_` and `SURAT_JALAN` objects on the contract dev database before the edit, in the report; an object outside BR15 stops the task (N8). From `apps/api`: `migrate deploy` on the dev and test slots; `migrate status`; `bunx prisma generate`. `bun run --cwd packages/shared gate`; `rg -n -e sj_number -e sj_date -e sj_qty -e sj_document_required -e matches_sj -e SURAT_JALAN packages/shared/src apps/api/prisma/schema.prisma` finds nothing (positive control: `rg -c delivery_note_number packages/shared/src`); `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`: the caller list grows only by files with a BR15 name | T2 |
| T2c | contract | ARC | shared contract | `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/penyerahan/penyerahan.schema.ts` and their `.schema.test.ts` (the schemas listed in R1) | `backend-endpoint` | H01, H06 | Tests fail first, then green: `bun run --cwd packages/shared gate`; `rg -n -e QCRawMaterialReference -e QCFinishedGoodReference -e paired_fg packages/shared/src/qc` finds nothing (positive control: `rg -c purchaseItemLineFields packages/shared/src/qc`); `bun run check:parity`; typecheck caller list in the report | T2b |
| T3 | contract | ARC | self-review | – | `feature-plan` | – | Ledger rows `self-review SA` and `self-review ARC`: plan checklist and plan-checks greps (done before the start bundle) | – |
| T4 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA (the T2b commit), the T2 and T2b caller lists with an owner task per file, next BE and FE (Mikael Aditya N). ARC stops | T2b |
| T5 | be | BE | service | `apps/api/src/modules/application/qc/internal/qc-item-stock.shared.ts`, `apps/api/src/test/qc/internal/qc-item-stock.shared.test.ts` | `backend-database`, `backend-testing` | A08, D03, D09, S11 | `bun run --cwd apps/api test src/test/qc/internal/qc-item-stock.shared.test.ts` fails first: unit conversion by the frozen factor, sum per key, zero sum dropped, lock order (N2), STOCK_INSUFFICIENT message, caller idempotency context passed through; held-lock test: a second post of the same item waits on the first and sees its balance (T07, L381); then green; `bun run --cwd apps/api typecheck` limited to this file's errors (N1) | T4 |
| T6a | be | BE | service | the T6a files of R4 (R2 helpers, the adapter receipt mode of R3, `qc.shared.ts` with main's additions of N7); tests `src/test/qc/internal/` | `backend-database`, `backend-testing` | A08, D03, D09 | Tests fail first, then green: `bun run --cwd apps/api test src/test/qc/internal/` (receipt mode posts one group per row; one real-lot integration test without a stub); typecheck of T6a files clean | T2c, T5 |
| T6b | be | BE | service | the T6b files of R4; tests of main for the receive in `src/test/qc/incoming/` | `backend-endpoint`, `backend-testing` | D03, D13, S11, T07 | Main's receive tests ported to items fail first, then green: AC6 (receipt HOLD + in the item unit), one movement per receipt row (R3), BR15 names; typecheck of T6b files clean | T6a |
| T6c | be | BE | service | the T6c files of R4; tests in `src/test/qc/incoming/` | `backend-endpoint`, `backend-testing` | D03, D12, S11, T07 | Main's count, decision, and final decision tests ported fail first, then green: decision buckets HOLD −, GOOD +, REJECT +; held-lock tests of the decision and the undecided-stock correction; typecheck of T6c files clean | T6b |
| T6d | be | BE | endpoint | the T6d files of R4; tests in `src/test/qc/incoming/` | `backend-endpoint`, `backend-testing` | A01, S01, D09 | Main's list, detail, and coverage tests ported fail first, then green (item fields of R1, 401/403 per route); `bun run --cwd apps/api test src/test/qc/incoming/`; typecheck of `qc/incoming/**` clean | T6c |
| T6e | be | BE | service | the T6e files of R4; tests in `src/test/qc/` | `backend-database`, `backend-testing` | D03, D13, T07 | AC12 (DIRECT release: destination GOOD −, Gudang QC HOLD +; frozen destination 409, nothing moves) fails first, then green; `bun run --cwd apps/api test src/test/qc/incoming/ src/test/qc/internal/`; typecheck of T6 files clean | T6d |
| T7 | be | BE | service | `qc/internal/goods-issue.shared.ts`, `qc/issue/**` (main's version with the item fields of R1; S4-2c release, return without move, settlement REJECT exit removed); tests `apps/api/src/test/qc/issue/` | `backend-endpoint`, `backend-testing` | A01, S01, S11, D12, T07 | Tests fail first, then green: main's issue, loan return, and reversal tests on the item ledger; AC11 (`/qc/issue/:slug/release` and its reversal answer 404); held-lock test of the issue idempotency key; `bun run --cwd apps/api typecheck` (errors only outside T7 files) | T6e |
| T7b | be | BE | endpoint | `qc/internal/handover.shared.ts`, `qc/penyerahan/**` (main's version with the item fields of R1), `qc/qc.route.ts`, `qc/attachment/**`, `qc/internal/fg-pair.shared.ts` stays deleted; tests `apps/api/src/test/qc/{penyerahan,attachment}/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S05, S11, D12, T07 | Tests fail first, then green: AC1 (SENT reserves; Goods Issue refused), AC2 (receive 8 of 10 with reason: destination +8, Gudang QC −8, 2 free GOOD), AC3 (sender refused, main's status code), AC4 (reversal on the item ledger, no old table row), 401/403 per route, held-lock race of receive vs reverse, idempotency replay of send and receive; `bun run --cwd apps/api typecheck` | T7 |
| T6f | be | BE | tests | the main QC test files that T6b–T7b left unported (their reports list each: count, decision, sampling, supplier batch, BA number, body limit, decision photos, shipment sync, reject follow-up, arrival), ported to items with the T6a–T6d fixtures; `apps/api/src/test/qc/**` | `backend-testing` | T07, T08, T09 | Every main test file of `src/test/qc/` at `ed062d6ff` is ported, or deleted with its cases mapped to a replacing test or to "dropped by BR13/BR5" in the report; a mutation check per ported test group (N9) in the report; `bun run --cwd apps/api test src/test/qc/` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` has no error under `src/test/qc/` | T7b, T8b |
| T8 | be | BE | service | `apps/api/src/modules/application/item/item-trash.service.ts`; `apps/api/src/test/item/item-trash.open-documents.test.ts`, `apps/api/src/test/forecast/rm/rm-open-po.qc-stock.test.ts`, `apps/api/src/test/purchase/tracking/tracking.fixture.ts`, `apps/api/src/test/warehouse/stock-opname/stock-opname.qc-warehouse.test.ts`, `apps/api/src/test/setup.ts`, `apps/api/src/test/setup.reset.test.ts`, `apps/api/src/test/arch/frozen-legacy-tables.arch.test.ts` (`qc_handover_items` removed) (grep list of 2026-12-21, N5) | `backend-database`, `backend-testing` | A08, D09 | `rg -n -e qc_penyerahan -e qCPenyerahan apps/api/src packages/shared/src` finds only `src/test/migration/` (positive control: `rg -c qc_handovers apps/api/prisma/schema.prisma`); each listed test green one by one; `bun run --cwd apps/api test src/test/arch/`; `bun run --cwd apps/api typecheck` green | T7b |
| T8b | be | BE | service | #995 hunks outside qc (N7): `apps/api/src/modules/application/purchase/tracking/{tracking.shared,tracking.service}.ts`, `purchase/internal/reject-followup.shared.ts`, `purchase/tracking/tracking-quantity-flag.shared.ts`, `purchase/po/reject-followup/*` (R1 item fields), `forecast/internal/forecast.stock.shared.ts`, `apps/api/package.json`; tests `src/test/purchase/tracking/{tracking.shippable,tracking.quantities}.test.ts`, `src/test/purchase/receipt/receipt.routes.test.ts`, `src/test/purchase/po/reject-followup.fixture.ts`, `src/test/forecast/forecast.stock.shared.test.ts`, `src/test/forecast/rm/{rm-open-po.direct,rm-open-po.received}.test.ts`, `src/test/migration/notifications.migration.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D09, H06, T07 | Each N7 file: main's hunk (`git diff 3a20e5205 ed062d6ff -- <file>`) is present on the item model or recorded as not applicable with the reason; main's tests of T11, T17, T20, T28 fail first, then green: `bun run --cwd apps/api test src/test/purchase/tracking/ src/test/purchase/receipt/ src/test/forecast/` and `bun run --cwd apps/api test:migration` for `notifications.migration.test.ts`; `bun run --cwd apps/api typecheck` | T8 |
| T8d | be | BE | service | `apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts` (`loadLiveStockOfItems`) and its readers where they need it: `forecast/rm/internal/rm-forecast.read.shared.ts`, `rm-forecast.run.shared.ts`, `rm-forecast.mutation.shared.ts`, `forecast/rm/buffer/buffer.read.shared.ts`, `forecast/discontinue/discontinue.service.ts`, `forecast/discontinue/material/material.service.ts` (all readers of 2026-12-21 grep; each follows BR16); tests `src/test/forecast/forecast.stock.shared.test.ts`, `src/test/forecast/discontinue/material.service.test.ts` (the "HOLD does not count" case becomes BR16), the `current_stock` assertions of `src/test/forecast/rm/rm-forecast.read.shared.test.ts` (:170-171) and `src/test/forecast/forecast.service.test.ts` (:3763, :3775), plus every other stock assertion a run of `src/test/forecast/` shows, `src/test/forecast/rm/rm-open-po.{received,direct,qc-stock}.test.ts`, `src/test/warehouse/transfer/transfer.cross-module.test.ts` when it asserts the stock | `backend-database`, `backend-testing` | D09, T09 | AC14 fails first, then green; main's `rm-open-po.received` AC14–AC16 and `rm-open-po.direct` AC38 green; `bun run --cwd apps/api test:serial src/test/forecast/`; typecheck clean in T8d files | T8b |
| T8c | be | BE | service | BR15 names in every `apps/api/src` and `apps/api/scripts` file that T5–T8b did not touch, and their tests | `backend-endpoint`, `backend-testing` | H06 | `rg -n -e sj_number -e sj_date -e sj_qty -e sj_document_required -e matches_sj -e SURAT_JALAN apps/api/src apps/api/scripts` finds only `src/test/migration/` (positive control: `rg -c delivery_note_number apps/api/src`); affected tests green; `bun run --cwd apps/api typecheck` | T8b |
| T9 | be | BE | tests | `apps/api/src/test/migration/qc-penyerahan-to-handovers.migration.test.ts`, `qc-audit-event-type-main-values.migration.test.ts`, `qc-delivery-note-names.migration.test.ts` (AC13); `qc-item-flow-penyerahan.migration.test.ts`, `qc-warehouse-reject-flows.migration.test.ts` adjusted | `backend-database`, `backend-testing` | D13 | `bun run --cwd apps/api test:migration`: AC5, AC7 (2 lines → `QCP-001`, `QCP-001-2`, DRAFT dropped with notice), AC8 (`stock_place` QC_WAREHOUSE with `handed_over_qty`), AC9 (audit remap by group, enum without `PENYERAHAN_*`), AC13 (values equal before and after, catalog free of `sj_` and `SURAT_JALAN`, arrival check still refuses); each precheck raises on a bad row; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | jobs | `apps/api/scripts/qc-hold-backfill.ts`, `apps/api/package.json` (`qc:hold-backfill`), `apps/api/src/test/scripts/qc-hold-backfill.test.ts` | `backend-database`, `backend-testing` | D03, D13, S11 | Test fails first, then green: AC10 (move 10 once, second run posts nothing; lot with downstream listed, exit 1), frozen warehouse listed; held-lock test: two concurrent runs move each lot once (lot `FOR UPDATE`, ledger idempotency); `bun run --cwd apps/api typecheck` | T8c |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests, `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`, security evidence file `docs/reviews/2026-12-21-back-merge-qc-final-decision-be-security.md`; ledger row `self-review BE` | T9, T10, T8b, T8d, T6f |
| T12 | be | BE | hand-off | – | none (hand-off) | – | CODE track review (codex:gpt-6-luna) APPROVED; track merged into the branch; next ARC. BE stops | T11 |
| T15 | fe | FE | ui, api-client | `apps/web/src/features/qc/**`, `apps/web/src/app/(application)/qc/**`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`, #995 hunks outside qc (N7): `apps/web/src/features/purchase/tracking/components/{tracking-item-card,tracking-shipment-card}.tsx`, `features/purchase/po/components/po-reject-followups.tsx`, `features/purchase/po/components/actions/submit-financials-recap.tsx`, `features/forecast/rm/components/{planning-columns,recommendation-columns}.tsx` and tests `src/test/purchase/tracking/{fixtures.ts,tracking-detail.test.tsx,tracking-form.test.ts,tracking-shipment-sheet.test.tsx}`, `src/test/forecast/rm/components/recommendation-columns.test.tsx`, `apps/web/src/test/{qc,layout,rbac}/**`; staging Penyerahan UI replaced by main's; S4-2c release UI removed (`features/qc/issue/components/issue-release-dialog.tsx`, `issue-release-section.tsx`, their uses in `issue-detail.tsx`, `issue.service.ts`, `use.issue.ts`, `qc-labels.ts`, and tests `src/test/qc/issue/issue-release-dialog.test.tsx`, `issue-detail.test.tsx`, `issue-item-display.test.tsx`, `issue.service.test.ts`, `use.issue.test.tsx`) | `frontend-dev-flow`, `frontend-api-client`, `frontend-auth`, `frontend-testing` | FA02, F002, FT02, DS-N01 | UI cases (N6), main's qc web tests, and the N7 web tests (`test:ui src/test/purchase/tracking`, `test:ui src/test/forecast/rm`) fail first on the removed staging DTOs, then green: `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc`, `src/test/layout/sidebar.permissions.test.ts`, `src/test/rbac/permission-scopes.test.ts`; `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web build`; `bun run check:parity`; BR15 names: `rg -n -e sj_number -e sj_date -e sj_qty -e sj_document_required -e matches_sj -e SURAT_JALAN apps/web/src` finds nothing (positive control: `rg -c delivery_note_number apps/web/src`); UI text keeps "Surat Jalan" and "SJ" | T4 |
| T15b | fe | FE | ui, api-client | `apps/web/src/features/qc/**`, `apps/web/src/features/purchase/tracking/**`, `apps/web/src/features/purchase/po/po.service.ts`, (forecast/rm needs no change: R4), `apps/web/src/test/qc/**` hits of `rm`, `fg`, `paired_fg` (R1); merge of the contract fixes `2ec9c1588`, `041df27f3`, T2c into the fe branch by the orchestrator first | `frontend-api-client`, `frontend-testing` | FA02, FT02 | The T15 Verification commands, all green: `test:logic src/test/qc`, `test:ui src/test/qc`, `test:ui src/test/purchase/tracking`, `test:ui src/test/forecast/rm`, layout and rbac tests, `typecheck`, `build`, `check:parity`; `rg -n -e '\.rm\b' -e paired_fg apps/web/src/features/qc` finds nothing (positive control: `rg -c item_unit apps/web/src/features/qc`) | T15, T2c |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; security evidence file `docs/reviews/2026-12-21-back-merge-qc-final-decision-fe-security.md`; ledger row `self-review FE`; visual: the N6 screens in the browser at 1440×900 with seed data, one screenshot each in the ledger (not a redesign, so no before/after pair) | T15b |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review APPROVED; track merged; next ARC. FE stops | T16 |
| T22 | contract | ARC | shared contract | `packages/shared/src/qc/issue/issue.schema.ts`, `issue.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/enums.ts` (S4-2c wire schemas and DTOs removed; Prisma enum values stay, A1) | `backend-endpoint` | H01, H06 | After both tracks merge (L246): `rg -n -e IssueRelease -e issueRelease packages/shared/src apps/api/src apps/web/src` finds nothing (positive control: `rg -c QCIssue packages/shared/src/enums.ts`); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green; `bun scripts/check-parity.ts --strict` | T12, T17 |
| T13 | docs | ARC | docs | `docs/modules/qc/final-decision/{data,flow}.md` (item ledger delta, adapter, migrations), `docs/modules/purchase/po-qc-items/README.md` (S4-2b/S4-2c superseded), `docs/modules/item/release/data.md` §5 (correction note) and §10 (QC rows done here, BR15), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; statuses `implemented`; `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T22 |
| T14 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; rollout note (BR8 order, then `bun run qc:hold-backfill` per environment) in the PR draft; next QA. ARC stops | T13 |
| T18 | qa | QA | black box | `docs/qa/2026-12-21-back-merge-qc-final-decision.md` → Black box | `backend-testing`, `frontend-testing` | – | One BB case per AC1–AC14 with negative and permission cases; every row PASS | T14 |
| T19 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR16 with `path:line` and its test; security evidence PASS; CODE branch review APPROVED | T14 |
| T20 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round APPROVED | T18, T19 |
| T21 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish`; push + draft PR to `staging` + CI check; end stop to the user | T20 |

Notes:

- N1. A merge commit cannot hold the port: #995 QC code imports the deleted `lib/stock-ledger.ts` (Design → Caller matrix). T1 is red by design. The branch is green only after T10 and T15. Each track task checks the typecheck of its own files; T11 and T16 run the full gates. The T2 hand-off lists the remaining typecheck errors per file as the caller list.
- N2. Lock order: caller document → incoming → lots (id order) → Warehouses (id order, `lockItemStockWarehouse`) → items (sorted, `lockItemStockItems`) (Design → Item ledger adapter).
- N4. T1 is a merge commit of one holder who holds every position (`docs/team.md` Positions; the CI ownership check counts a merge commit only where it differs from the automatic merge, `docs/team.md:317`). It runs before fan-out, so no other writer exists. It makes no hand edit in BE or FE paths: each code change after the side pick is a BE or FE task.
- N5. Readers outside qc, from `rg -l -i -e qc_penyerahan -e qCPenyerahan -e QCPenyerahan -e PENYERAHAN_POSTED` over `apps/api/src`, `apps/api/scripts`, `packages/shared/src`, `apps/web/src` on 2026-12-21: `item/item-trash.service.ts` and the tests listed in T8; `src/test/migration/*` (T9); `routeTree.gen.ts` (T15); `enums.ts` (T2).
- N6. UI cases (T15, `test:ui`): Penyerahan list shows status `SENT` as "Menunggu diterima gudang"; detail shows sent and received quantity per lot; the receive dialog requires a reason when received < sent; the "Terima" action is hidden without `qc:penyerahan:receive`; the issue detail shows no release section. QA T18 repeats them as black box cases.
- N7. Main lines that the merge commit `f60aa5fc0` left out (main hunks of a conflict where T1 took the staging side; counted 2026-12-21 as main-added lines absent from the merged file). Recompute any file with `git diff 3a20e5205 ed062d6ff -- <file>` against the file at the Fork SHA. ARC (T2): `enums.ts` 30, `tracking.schema.test.ts` 34, `tracking.schema.ts` 2, `permissions.test.ts` 9, `permissions.ts` 4, `permission-levels.ts` 1, `permission-dependencies.ts` 1, `schema.prisma` 6. BE (T6, T8, T8b): `direct-stock.shared.ts` 16, `qc.shared.ts` 15 (T6); `setup.reset.test.ts` 4 (T8); `tracking.shippable.test.ts` 65, `forecast.stock.shared.ts` 25, `tracking.shared.ts` 18, `tracking.quantities.test.ts` 15, `forecast.stock.shared.test.ts` 9, `rm-open-po.direct.test.ts` 4, and the T8b files with 1–2 lines. FE (T15): `recommendation-columns.test.tsx` 34, `permission-scopes.test.ts` 6, `po-reject-followups.tsx` 6, the tracking tests 1–5, `sidebar.permissions.test.ts` 3, and the components with 1–2 lines. ARC (T13): `docs/design.rules.json` 1. `apps/api/docs/postman/erp-flamboyan.postman_collection.json` took the staging file whole (a hunk merge broke the JSON); T13 adds the #995 requests.
- N8. T2b, decided by ARC on 2026-12-21 from the T2 report: (a) main's `QCLotReferenceSchema` carries `rm` (main `packages/shared/src/qc/incoming/incoming.schema.ts:84`). On staging the lot reference carries the item fields (`item`, item unit, PO line unit, frozen factor), because `rm` reads the frozen `raw_materials` (Design → Frozen legacy tables) and BR5 keeps the item unit. T2 changed `issue.schema.test.ts` to expect `rm`; T2b restores the item fields and that test. (b) The data migration of T2 sets `incoming_id` NULL on each remapped audit row, because `qc_audit_events_owner_check` allows one owner (T2 report); the incoming stays readable through the new handover's items. (c) The pre-rename catalog scan names every `sj_` and `SURAT_JALAN` object; one outside BR15 stops T2b, and the orchestrator tells the S12f session before any choice.
- N9. The QC import graph spans T6b–T7b (T6b report): no QC test file loads until T7b lands. T6b–T7b commit source and ported tests as checkpoints. A ported test was written after its code, so testing-policy's rule for that case applies: once the graph loads, T6f runs a mutation check per ported test group (break the behavior, run the test, see it fail, restore) and records it; T6f ports the rest and runs `src/test/qc/` as one suite (2026-12-21).
- N10. Parallel run (user 2026-12-21): W1 T6f-A in QC-New-be, W2 T6f-B + T8c in QC-New-be2, W3 T9 + T10 in QC-New-be3, T8d in QC-New-be4 after this delta review; each owns only its listed files, runs `test:serial` on its own slot (no shared Redis 6380), and the orchestrator merges the branches into the be branch.
- N3. Fork SHA = the T2b contract SHA. `be` and `fe` run in parallel worktrees from it. `fe` imports only `@erp/shared` (locked in T2).

## Ownership

| Track | May write | Owner |
|---|---|---|
| contract | everything in T1 (merge commit only); then `apps/api/prisma/**`, `packages/shared/src/**` | ARC |
| be | `apps/api/src/**`, `apps/api/scripts/qc-hold-backfill.ts`, `apps/api/package.json` | BE |
| fe | `apps/web/**` | FE |
| docs | `docs/modules/**`, `docs/prd/README.md`, `apps/api/docs/postman/**`, the plan ledger | ARC |
| qa | `docs/qa/2026-12-21-back-merge-qc-final-decision.md`, `docs/reviews/*qa*` | QA |

## Execution Context

- Plan approved: user 2026-12-21 (start bundle: "Setuju"; DESIGN r3 and PLAN r2 APPROVED)
- Execution mode: 1 (Full execution)
- Transport: orca (Orca 1.x session `term_064c461c…`)
- Orchestrator: claude:opus-5-5 (this session)
- Doc author: claude:opus-5-5 (this session; SA and ARC)
- Doc reviewer: codex:gpt-6-luna, effort medium (user 2026-12-21)
- Contract executor (ARC): claude:sonnet-5-5 (user: "sonnet")
- be executor (BE): claude:sonnet-5-5
- fe executor (FE): claude:sonnet-5-5
- Code reviewer: codex:gpt-6-luna, effort medium; fallback agy:gemini-4-neon-high
- Review cap: none, loop until APPROVED (user 2026-12-21)
- Finish: push + draft PR + CI check (after APPROVED)
- GitHub tracking: no
- Team mode: team
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: docs/qa/2026-12-21-back-merge-qc-final-decision.md (AC1–AC14, BR1–BR16)
- Base commit: 2997cb497 (origin/staging, checked 2026-12-21 with `bun scripts/base-branch.ts --fetch --require`)
- Contract SHA: `c8269e56a` (T2 `da9c11958` + T2b); Fork SHA: the T4 hand-off commit (records only after the contract SHA)
- Environment per track (O3, 2026-12-21; local Postgres 127.0.0.1:5432, Redis 6379; parallel test Redis 6380):

| Owner | Worktree | Dev database (REDIS_DB) | Test database (REDIS_DB serial) | Command scope |
|---|---|---|---|---|
| contract (ARC) | `QC-New` | `flamboyan_qcbm_contract` (15) | `flamboyan_qcbm_contract_test` (4) | T1, T2: migrate, generate, `test:migration`, shared gate |
| be (BE) | `QC-New-be` (from the Fork SHA) | `flamboyan_qcbm_be` (14) | `flamboyan_qcbm_be_test` (5) | T5–T12; O7 reuses it after the track settles |
| fe (FE) | `QC-New-fe` (from the Fork SHA) | – | – | Vitest only |

## Rollout note

T14 copies this note into the PR draft. Run the steps in this order on each environment (staging server first, production with the release PR). Run each command from the repo root and read its output before the next step.

1. **Back up the database.** Stop the API and the worker. An old API cannot save a `Terima Fisik` on the new schema (lot-release Deploy step 2).
2. **Migrate.** `cd apps/api && bunx prisma migrate deploy`. The folder holds 227 migrations. A database at `20261218120000` applies 15 new ones, in this order: the 12 renamed #995 migrations `20261221090000` to `20261221091100` (the name map is in Design → Migrations), then `20261221100000_qc_penyerahan_to_handovers`, `20261221100100_qc_audit_event_type_main_values`, and `20261221100200_qc_delivery_note_names`. Success: `All migrations have been successfully applied.` Then `bun run --cwd apps/api prisma migrate status` prints `Database schema is up to date!`. Migration `20261221100000` prints one notice: `qc_penyerahan: <n> DRAFT documents with <m> lines are dropped (BR10)`. Copy the numbers into the PR. A precheck failure raises an exception that names its rule, and the whole migration rolls back. A database that applied the #995 migrations under their old `20261216…` names (a local copy of `main`) is not supported: recreate it (BR8, user Q1).
3. **HOLD move of undecided lots.** `bun run --cwd apps/api qc:hold-backfill` (BR14, AC10). Success: `Dipindah ke HOLD: <n> lot` with one line per lot, then `Dilewati, putuskan manual: 0 lot`, exit code 0. Exit code 1 means the report lists a lot with a quantity outside GOOD, a frozen warehouse, or a ledger refusal: decide it by hand, then run the script again. A second run moves nothing it moved before.
4. **Release step for DIRECT lots.** `bun run --cwd apps/api release:qc-lots` first without `--apply` (it only reads: `DRY RUN`, then `Pindah ke Gudang QC sebagai HOLD`, `Tetap alur lama`, and `Menunggu` with a count and a line per lot, then `GOOD di Gudang QC tanpa gudang tujuan: <n> lot`, then `No row written. Re-run with --apply to write.`). Read the plan with the user. Then run it with `--apply` (`APPLY`, the same sections with the final results). Success: `Menunggu: 0 lot`. A `Menunggu` lot waits for its cause (a warehouse under stock opname); run the script again after the opname ends. A `Tetap alur lama` lot keeps its old flow because the destination holds less GOOD than the lot.
5. **Start the API, the worker, and the web app.** An administrator gives `qc:penyerahan:receive` to the roles of the warehouse staff (A3: no seed grant).

Why step 3 runs before step 4. `qc-hold-backfill.ts` selects lots with `stock_place` `QC_WAREHOUSE`, no quality status, and GOOD left. `release-qc-lots.ts` moves lots with `stock_place` `DESTINATION` to Gudang QC and then sets them to `QC_WAREHOUSE` (`release-step.shared.ts`, `releaseLot`). Run the release first and its lots can join the candidates of the HOLD move when their `good_qty` counter is above 0. The HOLD move would then take GOOD out of Gudang QC, where the release step put HOLD only: the ledger refuses it when the item has too little GOOD there, and it takes the GOOD of another lot when the item has enough. With the HOLD move first, it sees only the lots that sat in Gudang QC before the rollout, and the release step takes the others. The two scripts select disjoint lots at the start, so the order costs nothing. Both need the migrations first, because they read `stock_place` and write through the item ledger. `release:qc-lots` is part of the #995 rollout of `main` (lot-release Deploy step 4); the HOLD move is the only new script of this branch.

## Ledger

| # | When | Who | What | Result |
|---|---|---|---|---|
| 1 | 2026-12-21 | orchestrator | Transport orca; CLIs claude 2.1.353, codex 0.170.0, agy 1.5.18, opencode 2.1.4 | – |
| 2 | 2026-12-21 | SA (claude:opus-5-5) | self-review SA: 14 BR, 12 AC, coverage Clear (copied from the SA hand-off note) | pass |
| 3 | 2026-12-21 | codex:gpt-6-luna medium | DESIGN r1 at `f40a476bc` | REVISE (F1–F10, all accepted) |
| 4 | 2026-12-21 | codex:gpt-6-luna medium | DESIGN r2 at `bd6bbfb1e` | REVISE (F11, F12 accepted) |
| 5 | 2026-12-21 | codex:gpt-6-luna medium | DESIGN r3 at `e07830be6` | APPROVED |
| 6 | 2026-12-21 | ARC (claude:opus-5-5) | self-review ARC: every task has Owner, skill, rules, Verification; AC1–AC4, AC11 → T7; AC5, AC7–AC9 → T9; AC6, AC12 → T6; AC10 → T10; BR1–BR14 each map to a task; tracks share no path (T1 merge is the only cross-path commit, before fan-out; one holder holds every position) | pass |
| 7 | 2026-12-21 | codex:gpt-6-luna medium | PLAN r1 at `4f6a3c19e` | REVISE (P1 partly, P2 partly, P3–P7 accepted) |
| 8 | 2026-12-21 | codex:gpt-6-luna medium | PLAN r2 at `b1926b525` | APPROVED |
| 9 | 2026-12-21 | user | Start bundle: design + plan approved, mode 1 | approved |
| 10 | 2026-12-21 | orchestrator | O3: probe claude:sonnet 2.1.353 on orca pass (docs/testing/agent-transport-probes.md); four track databases created; contract databases migrated to staging; test Redis 6380 started | ready |
| 11 | 2026-12-21 | ARC (orchestrator session, claude:opus-5-5) | T1 merge commit `f60aa5fc0` (L056: merges run in the orchestrator): 135 paths; 86 main file, 41 staging hunks, 4 deleted, 4 union; Postman staging file; lessons L569–L576 of main renumbered L598–L605 with their citations | done |
| 12 | 2026-12-21 | orchestrator | Plan delta after T1: N7 (main #995 hunks outside qc), T8b added, T2 and T15 files extended | PLAN r3 REVISE (P9 rejected, P10 accepted) |
| 13 | 2026-12-21 | codex:gpt-6-luna medium | PLAN r3 at `0e450a11f` | REVISE (P9 rejected with evidence; P10 and the T8b command note accepted) |
| 14 | 2026-12-21 | codex:gpt-6-luna medium | PLAN r4 at `2bf77397b` | APPROVED |
| 15 | 2026-12-21 | ARC (claude:sonnet-5-5) | T2 contract lock `da9c11958`: shared gate 3153 pass (rerun by orchestrator), parity green, typecheck red per N1 (API 457 errors in 91 files, web 124 in 38, each with an owner task); `test:migration` red only in owner files of T6, T8, T9 | done |
| 16 | 2026-12-21 | orchestrator | Plan delta: BR15 and AC13 (QC English names, user scope decision), T2b, T8c, N8 | PLAN r5 REVISE (P12 accepted) |
| 17 | 2026-12-21 | codex:gpt-6-luna medium | PLAN r5 at `c30544f6d` | REVISE (P12 accepted: QA scope AC13, BR15) |
| 18 | 2026-12-21 | codex:gpt-6-luna medium | PLAN r6 at `f0b22272d` | APPROVED |
| 19 | 2026-12-21 | ARC (claude:sonnet-5-5) | T2b `c8269e56a`: migration `20261221100200_qc_delivery_note_names` (rename only; the three constraint triggers are dropped and recreated because ALTER TRIGGER RENAME kept the old name in pg_constraint), BR15 wire names, lot reference with item fields (N8 a); catalog scan found only BR15 objects; shared gate 3154 pass; parity green; caller list 82 API and 50 web files with BR15 names | done |
| 20 | 2026-12-21 | orchestrator | T2b check: the worker applied a SQL revision through `prisma db execute` (checksum drift on the slots, L214). Both contract databases dropped, recreated, `migrate deploy` from zero: green; catalog of `public` has no `sj_` or `SURAT_JALAN` name or body; 5 new columns, `DELIVERY_NOTE`, `qc_arrival_delivery_note_document_check` present | accepted |
| 21 | 2026-12-21 | ARC | T4 hand-off: contract SHA `c8269e56a`; caller lists in the T2 and T2b reports (API: T6, T7, T7b, T8, T8b, T8c, T9, T10; web: T15); next BE and FE (Mikael Aditya N) | done |
| 22 | 2026-12-21 | orchestrator | O5 fan-out from Fork SHA `013311696`: worktrees QC-New-be, QC-New-fe; be env (flamboyan_qcbm_be / _be_test migrated, REDIS_DB 14/5); fe: apps/api/dist/rpc.d.ts built (API red per N1). Launched T5 (be, claude:sonnet) and T15 (fe, claude:sonnet) | running |
| 23 | 2026-12-21 | orchestrator | T5 questions: (1) missing QC_ITEM_FLOW_ERROR_CODE → ARC contract fix 2ec9c1588 + 041df27f3 (2ec9c1588 was committed with a red shared gate; fixed in 041df27f3), merged into be (ef0b586e1); fe merge waits for a clean index. (2) setup.ts preload TRUNCATE of dropped qc_penyerahan tables → the TRUNCATE line moves from T8 to the T5 launch as its own commit | answered |
| 24 | 2026-12-21 | BE (claude:sonnet-5-5) | T5 `87350a366` adapter `postQcLotStock` + 10 tests (real ledger, locks, balances; lot read stubbed); `a98ca96c8` setup.ts TRUNCATE of dropped qc_penyerahan tables removed (moved from T8). Orchestrator rerun: 10 pass. Deviations: backend-database and backend-testing SKILL.md not read in full, one piped run, one sed edit (L110, L532) | accepted; T6 adds a real-lot integration test |
| 25 | 2026-12-21 | BE (claude:sonnet-5-5) | T6 launch: Outcome failed, no code changed — material gap: #995 incoming code is RM/FG based (contract `rm` fields, missing helpers, one movement per receipt row) | failed (valid gap) |
| 26 | 2026-12-21 | FE (claude:sonnet-5-5) | T15 committed `ae357f050` on the fe branch, then stopped by the orchestrator (user 2026-12-21) before the item contract revision; contract fixes not yet merged into fe | stopped, kept |
| 27 | 2026-12-21 | orchestrator (ARC) | Revision R (R1–R4) after the user's choice "option 1, base main": T2c, T6a–T6e, T15b | r7 REVISE (R1 high, R2 and R3 medium; all accepted) |
| 28 | 2026-12-21 | codex:gpt-6-luna medium | DESIGN+PLAN r7 at `10257cb21` | REVISE (R1–R3 accepted and fixed) |
| 29 | 2026-12-21 | codex:gpt-6-luna medium | DESIGN+PLAN r8 at `e30131b26` | REVISE (R1 medium: two schema labels swapped; fixed) |
| 30 | 2026-12-21 | codex:gpt-6-luna medium | DESIGN+PLAN r9 at `3b34c2982` | APPROVED (revision R closed) |
| 31 | 2026-12-21 | ARC (claude:sonnet-5-5) | T2c `ed68bf487`: QC wire `rm` → `purchaseItemLineFields`, `fg`, `paired_fg`, both reference schemas removed; orchestrator rerun shared gate 3157 pass, rg clean; merged into be (4bd710ddc) and fe (1da4e3e11) | done |
| 32 | 2026-12-21 | orchestrator | Launched T6a (be) and T15b (fe), claude:sonnet | running |
| 33 | 2026-12-21 | BE (claude:sonnet-5-5) | T6a `9b1e4e9f8`: qc.shared on items with main additions, `postQcReceiptRows` (R3), lot-unit, destination rule on item type, incoming-lock on lockItemLots, lib/purchase-coverage; 35 pass incl. a real-lot HOLD/GOOD/REJECT test; orchestrator rerun green. Deviations: one sed (Edit-only rule). Held: incoming-lock test until T6b. Flag: stored first results with `sj_*` keys → T6d extends `parseStoredIncoming` | accepted |
| 34 | 2026-12-21 | orchestrator | T6b questions: (1) one import line of incoming-read.shared.ts (T6d) moved to lib/purchase-coverage — approved; (2) the QC import graph spans T6b–T7b, so no QC test loads until T6c, T6e, T7, T7b land: T6b commits source + ported tests, and the BE tests run once the graph loads (RED evidence of ported tests from main's history) | answered |
| 35 | 2026-12-21 | BE (claude:sonnet-5-5) | T6b `89c6b710c` checkpoint: receive on items (postQcReceiptRows, one group per row), arrival 3-way merge, BR15 names; tests written, not run (graph loads after T6c–T7b); main `incoming.receive.test.ts` replaced by 9 service cases — the unported main receive cases go to T6d (list kept) | accepted (checkpoint) |
| 36 | 2026-12-21 | FE (claude:sonnet-5-5) | T15b `614daf5a2`: rm/fg/paired_fg reads → item fields in features/qc and tests; typecheck 0, test:logic qc 789 pass, test:ui qc + tracking + forecast/rm 1846 pass, sidebar+rbac 123 pass, build, parity, rg green. Decisions: line-unit display with item-unit equivalent; 5 staging-only Terima Fisik tests removed (main's dialog, BR9); Di QC hint test removed (staging dropped `in_qc_quantity` in 96c433cd0, ADR 0029 S9b ID2) → ASSUMPTION A4 for the user: undecided HOLD stock is not shown in RM planning | accepted |
| 37 | 2026-12-21 | FE (claude:sonnet-5-5) | T16 security row `4410f3b77`: frontend-security-review 0 findings (Status PASS); web gate red on conventions: G1 FA05 ×129 deep relative imports in main-ported features/qc files, G2 F002 ×3 stale baseline entries | checkpoint; continuation fixes G1, G2 |
| 38 | 2026-12-21 | BE (claude:sonnet-5-5) | T6c `f34a9717a` checkpoint: count, decision, final decision, supplier batch on items via postQcLotStock; 0 typecheck errors in T6c source; 13 loadable tests green (break-and-restore); service tests not loadable until T6d, T6e, T7, T7b; many main count/decision test files unported (list not delivered) → new task T6f | accepted (checkpoint) |
| 39 | 2026-12-21 | FE (claude:sonnet-5-5) | Continuation `722c03c7a` (FA05 ×129 → @/ alias, F002 baseline 30→27) and `ef498ee4f` (Re-review line): web gate exit 0 (6513 tests), test:ui qc 1033 pass, verify-greps and parity green; orchestrator rerun parity green | fe track settled |
| 40 | 2026-12-21 | BE (claude:sonnet-5-5) | T6d `0eab84d02` checkpoint: incoming service/read/routes on items, refuseEdit and item-only list kept (BR3), stored-result upgrade of sj_* keys (2 tests RED→GREEN); source qc/incoming/** typecheck clean; ~30 main test files of src/test/qc/incoming unported (owners T6c follow-up, T6e, T8b) → T6f; restored staging incoming.direct.fixture.ts | accepted (checkpoint) |
| 41 | 2026-12-21 | orchestrator | Plan delta: T6f (port the unported main QC tests, run src/test/qc as one suite), N9 (QC import graph) | delta review r10 pending |
| 42 | 2026-12-21 | codex:gpt-6-luna medium | PLAN delta r10 at `fd16aa13b` | REVISE (P14, P15 accepted and fixed) |
| 43 | 2026-12-21 | codex:gpt-6-luna medium | PLAN delta r11 at `435f3e0c3` | REVISE (P16 accepted: three repeated ledger events removed) |
| 44 | 2026-12-21 | BE (claude:sonnet-5-5) | T6e `28ca3ef56`: release-step and direct-stock on postQcLotStock (no FG pair), AC12 RED→GREEN (12 pass); direct tests ported, unrun until T7/T7b; FG pair tests deleted with each case mapped (dropped by BR13 or replaced); open: `apps/api/scripts/release-qc-lots.ts` (main T24 rollout script) and its test → T6f; rollout order vs BR14 → T13/T14 | accepted |
| 45 | 2026-12-21 | codex:gpt-6-luna medium | PLAN delta r12 at `529371437` | APPROVED |
| 46 | 2026-12-21 | codex:gpt-6-luna (medium, then high) | CODE review fe track r1 at `ef498ee4f`, 14 slices (cli, read-only) | 11 APPROVED; 4 findings in 3 slices rejected with evidence (line unit, item-options.schema.ts:36-40); fe track CODE review closed |
| 47 | 2026-12-21 | FE / orchestrator | T17 hand-off: fe track (T15 `ae357f050`, T15b `614daf5a2`, T16 `4410f3b77`, continuation `722c03c7a`, `ef498ee4f`) merged into the branch as `d955452eb` (156 apps/web files + fe security evidence); browser check of N6 waits for the user's yes (FQ06) | done |
| 48 | 2026-12-21 | BE (claude:sonnet-5-5) | T7 `953fb2996`: Goods Issue on items (postQcLotStock, one group per document, BR15 item unit), S4-2c release routes removed, AC11 tests; 35 service tests green under a /tmp load stub (mutation-checked); routes and lot-place correct tests unrun until T7b. Decisions: issue REJECT refusal kept (main also refuses; BR9) → BR5 wording fix in T13; qc.fixture cleanupQcRows TRUNCATE of qc_penyerahan_lines → T8. Deviation: one python edit (Edit-only rule) | accepted |
| 49 | 2026-12-21 | orchestrator | T7b question: reject-followup.shared.ts (T8b) misses the import of decisionDefectSelect/toDecisionDefects → one import line approved for T7b | answered |
| 50 | 2026-12-21 | orchestrator | T7b: standing permission to add missing import lines only (merge holes) in T8b files, each listed | answered |
| 51 | 2026-12-21 | BE (claude:sonnet-5-5) | T7b `31eddbe45`: Penyerahan, handover, attachments on items; penyerahan-draft.shared removed; import-only fixes in T8b files (reject-followup, tracking.service, tracking-quantity-flag paths); 117 pass (AC1–AC4, 401/403, race, replay); QC graph loads; full src/test/qc: 248 pass, 914 fail from shared cleanups (qc.fixture TRUNCATE of dropped tables, PIQC tracking leftovers, issue fixture delete order) → T8 | accepted |
| 52 | 2026-12-21 | BE (claude:sonnet-5-5) | T8 `b386bb80d` (gaps): item-trash guard on qc_handovers open statuses (AC66 RED→GREEN), shared cleanups fixed (qc.fixture, po-item, issue.item, qc-old-row), qc_handover_items off the frozen list; src/test/qc 892 pass / 257 fail (was 248/914); open: tracking (T8b) and old-contract tests (T6f); stock-opname.qc-warehouse, item-trash AC36/AC37 wait on T8b and T6f | accepted (gaps) |
| 53 | 2026-12-21 | orchestrator | T8b: fixture BR15 renames in incoming.fixture/coverage.fixture approved; S1 fix src/lib/qc-decision-defect.ts must be the single copy (qc/internal/decision-defect.shared.ts uses it) | answered |
| 54 | 2026-12-21 | orchestrator | T8b: qc-item.fixture.ts on BR15 names, Packing List file, count body; option names renamed too (no alias, S12f N0 rg covers tests) with callers | answered |
| 55 | 2026-12-21 | BE (claude:sonnet-5-5) | T8b `1c6f29c2c`: tracking, receipt, notification, reject follow-up on items (S1 via src/lib/qc-decision-defect.ts, single copy), release:qc-lots script entry; tracking+receipt green; src/test/qc 927 pass / 222 fail; GAP: RM planning counts GOOD only (staging AC10) while #995 receipt posts HOLD → rm-open-po AC14–16 fail → user decision | failed (gap) |
| 56 | 2026-12-21 | orchestrator | Parallel run (user 2026-12-21): W1 T6f-A (QC-New-be), W2 T6f-B + T8c (QC-New-be2, slot be2/REDIS 6,13), W3 T9 + T10 (QC-New-be3, slot be3/REDIS 7,12); test:serial only (no shared 6380) | launched |
| 57 | 2026-12-21 | user / orchestrator | BR16 (HOLD in Gudang QC counts in planning stock; replaces A4), AC14, T8d, N10 | delta review r13 pending |
| 58 | 2026-12-21 | codex:gpt-6-luna medium | DESIGN+PLAN r13 at `590481c36` | REVISE (P18 accepted: T8d lists every loadLiveStockOfItems reader and stock assertion) |
| 59 | 2026-12-21 | codex:gpt-6-luna medium | DESIGN+PLAN r14 at `464fc1e35` | APPROVED (BR16, AC14, T8d, N10 closed) |
| 60 | 2026-12-21 | orchestrator | Host overload (8 GB RAM, load 49, swap 1.8 GB) with 4 parallel workers; user chose 2: W3 (T9 committed 99c69b0a2, T10 WIP) and W4 (T8d WIP, 6 files) stopped with their changes on disk; W1 and W2 continue | paused |
| 61 | 2026-12-21 | BE (claude:sonnet-5-5) | W2 T6f-B + T8c `f2cf0b173`: main QC tests outside W1's set ported, BR15 sweep; questions answered: W1 renames its fixture options, W2 renames 6 call sites; BR15 exception for incoming-stored-result.shared.ts and its test (old stored results, S11); qc-flow.fixture.ts removed at merge if unused | done (pending final report) |
| 62 | 2026-12-21 | BE (claude:sonnet-5-5) | W2 final: `f2cf0b173`, `875317fcd`; 69 owned files 1191 pass 0 fail; mutation checks per group recorded; release-qc-lots test rewritten on items; no main test file deleted; deviations: one sed on a comment line (disclosed) | accepted; merge after W1 |
| 63 | 2026-12-21 | BE (claude:sonnet-5-5) | T9 `99c69b0a2` + fix `b5e121c7b`; T10 `e439111b8`: qc-hold-backfill script (BR14), 15 tests incl. concurrent-run race, mutation checks MUT1-5 (first W3 launch); test:migration 1181 pass | accepted; merge after W1 |
| 64 | 2026-12-21 | BE (claude:sonnet-5-5) | W1 T6f-A `e5a1886a5`: 26 owned files 424 pass 0 fail (was 207/85), mutation checks per group; gap: lot-unit isPcs mutation not caught; fixture BR15 options renamed | accepted |
| 65 | 2026-12-21 | orchestrator | Merged be2 (`0f7d653c3`) and be3 (`522d21362`) into the be branch, no conflict; API typecheck 2 errors (qc-flow.fixture.ts); BR15 leftover: supplier-batch.routes.test.ts:109 | fix dispatch |
| 66 | 2026-12-21 | BE (claude:sonnet-5-5) | T8d `261057417`: PLANNING_STOCK_CONDITION = GOOD or HOLD at stock_role QC_INCOMING in loadLiveStockOfItems and the buffer SQL (BR16); mutation check: AC14 40 vs 100, AC10, material AC14, rm-open-po AC14–16, AC38 fail without the term; forecast suite 1794 pass, 4 fail sign-off.item-key S3_PRESIGN_ERROR (env) | accepted; merge after fix1 |
| 67 | 2026-12-21 | BE (claude:sonnet-5-5) | Fix `2eef1fd6b`: dead qc-flow.fixture.ts removed, supplier-batch hidden-field case on delivery_note_number; API typecheck 0 errors; BR15 rg only the two accepted stored-result files | accepted |
| 68 | 2026-12-21 | orchestrator | Merged be4 (`2e3cffc52`); API gate: conventions 0 error, typecheck 0, arch 1 fail: S1 covered imports 30 vs 27 (#995 adds tracking → qc/incoming/internal/incoming-count-view reads under E4 and the moved reject-followup imports under E5). ARC decision: keep both edges, widen the E4 reason to the count-view read (#995 T28), set the count to 30 | fix dispatch |
| 69 | 2026-12-21 | BE (claude:sonnet-5-5) | Fix `48bf94e24`: S1 E4 reason widened to the count-view read, allow list covers 30 (3 new: tracking-quantity-flag and tracking.shared → incoming-count-view under E4; reject-followup import split into two decision helpers under E5); API gate green; ADR 0030 import counts stale → T13 | accepted |
| 70 | 2026-12-21 | orchestrator | Full API suite on the be branch (2 workers; 4 workers was reaped for low memory): 12634 pass, 20 fail, 2 errors in 2011 s. Real: po.reject-followup BR48 (4), issue.lot-place.correct (1), forbid-act-as routes (5, security), warehouse Q04 (1) → fix dispatch; to verify on base: issuance-report (6 + 2 errors, 50k/16 MiB), sign-off.item-key (4, S3 presign), outlet.service (1, race) | fix dispatch + base check |
| 71 | 2026-12-21 | orchestrator | Base check: on staging 2997cb497 sign-off.item-key fails the same 4 (S3 presign, local env); on the branch issuance-report + outlet.service pass serially (48 pass) → load-only in the 2-worker suite; only the fix3 items are real | verified |
| 72 | 2026-12-21 | BE (claude:sonnet-5-5) | Fix3 `0f9f75bda` `b4afe0e32` `7435b5f01` `9caba253b`: SECURITY forbidActAs added on main's Penyerahan write routes (POST /, /:slug/receive, /:slug/reverse; S4-2c entries removed); BR48 PO detail cases, count correction case, Q04 loan case fixed (test causes: merge dropped supplier_batch in incoming.coverage.fixture receivePhysical; issue.item.fixture cleanup FK order); 4 files 267 pass; typecheck 0; arch green; deviation: one sed (Edit-only rule) | accepted; fixture follow-ups → fix4 |
| 73 | 2026-12-21 | BE (claude:sonnet-5-5) | Fix4 `b373767ca`: shared fixtures fixed at the source (receivePhysical supplier_batch BR43; issue cleanup FK order), workarounds removed; 26 importer files 383 pass; typecheck 0 | accepted |
| 74 | 2026-12-21 | BE (claude:sonnet-5-5) | T11 security row `b2d53681f`: 0 high, 2 medium, 3 low. Dispositions: BE-SEC-01 accepted (forbidActAs on final-decisions → Penyerahan), BE-SEC-02 accepted (backfill limited to stock_place QC_WAREHOUSE), BE-SEC-03 accepted (notification list survives a broken count row), BE-SEC-04 accepted risk (one-off script; ledger movements are the trail), BE-SEC-05 → T22 | checkpoint; continuation |
| 75 | 2026-12-21 | BE (claude:sonnet-5-5) | Security continuation `9775cce1f` (BE-SEC-01 forbidActAs on final-decisions, BE-SEC-02 backfill limited to QC_WAREHOUSE lots, BE-SEC-03 notification list skips a broken count row; RED→GREEN each) + evidence `75762ff4d` Status PASS; API gate exit 0; src/test/qc 1406 pass | be track settled |
| 76 | 2026-12-21 | orchestrator | CODE review be track r1 launched: codex:gpt-6-luna high (user: high for CODE), cli read-only, 19 slices of at most 10 files at `75762ff4d`, 3 in parallel (8 GB host) | running |
| 77 | 2026-12-21 | codex:gpt-6-luna high | CODE review be track r1 at `75762ff4d`, 19 slices: 15 APPROVED, 4 REVISE; baa-F1 (medium) and bag-F1 (low) accepted → fix5; bah-F1, bap-F1 rejected with evidence | REVISE |
| 78 | 2026-12-21 | BE (claude:sonnet-5-5) | Fix5 `fe550b1ac` (notification scope excludes count rows without an item; total equal on both pages, RED→GREEN) + `a9467a802` (Re-review line) | accepted |
| 79 | 2026-12-21 | codex:gpt-6-luna high | CODE review be track r2 at `a9467a802` (delta) | APPROVED; be CODE review closed |
| 80 | 2026-12-21 | BE / orchestrator | T12 hand-off: be track merged into the branch (`git merge --no-ff feature/qc-back-merge-items-be`) | done |
| 81 | 2026-12-21 | ARC (claude:sonnet-5-5) | T22 `9cebe2450`: S4-2c release wire schemas, the qc:issue:release key (BE-SEC-05) and the zero release fields removed; shared gate 3153 pass, turbo typecheck api+web 0, parity --strict 0, issue tests green; qCIssueRelease cleanups in 4 test fixtures kept (table dormant, A1, FK) | accepted |
| 82 | 2026-12-21 | ARC (claude:sonnet-5-5) | T13 records `4759bb075`: final-decision data/flow/api item-ledger delta, po-qc-items superseded note, item/release §5 and §10 (QC rows), forecast BR16 docs, ADR 0030 counts 9/2/30, PRD row qa (Next QA), Postman QC requests, Rollout note; postman:validate, parity --strict, links, diff --check green; deviations: two heredocs (Edit-only rule) | accepted |
| 83 | 2026-12-21 | ARC (orchestrator) | Postman saved examples: BR15 keys renamed by a JSON-safe script (24 hits → 0; postman:validate green); old decision shape in 3 saved examples left as low (docs only); BR5 wording fixed (issue REJECT refusal kept, BR9) | done |
| 84 | 2026-12-21 | ARC | T14 hand-off: records commit, Rollout note in the plan, next QA (Mikael Aditya N) after the O7 baseline and the CODE branch review | done |
| 85 | 2026-12-21 | orchestrator | O7 baseline on `ce0b6ceb7`: check:bun, API gate (583 s), shared gate, parity --strict, test:migration (1181 pass) green; full API suite 12610 pass / 25 fail — the Mac slept 18:56–19:25 (pmset) during the run; the 17 timed-out files rerun serially: 263 pass 0 fail; sign-off.item-key 4 fail = local S3 env (fails the same on staging 2997cb497); web gate 6513 pass | API green except the known env case |
| 86 | 2026-12-21 | orchestrator | O7 web: test:ui 5675 pass, 1 fail (incoming-final-dialog AC35 findBy timeout under load; alone 26 pass); web build green; check:security PASS (757 changed files, 2 scopes) | baseline green |
| 87 | 2026-12-21 | user | Browser check of N6 not needed (FQ06: no); QA black box of UI rows uses the UI test evidence | decided |
| 88 | 2026-12-21 | codex:gpt-6-luna high | CODE review whole branch r1 at `ce0b6ceb7` (contract lock, T22, records; 8 slices): 5 APPROVED, 3 low-only REVISE; ca-F1 rejected (main migration SQL unchanged, BR9); db-F1, db-F2, ta-F1 fixed in `aab9cc7a8` | APPROVED (low only) |
| 89 | 2026-12-21 | QA (claude:sonnet-5-5) | T18–T20 QA report `13096b82f`: BB 44 rows (43 PASS, BB14 FAIL), WB 18/18 PASS; Q1 low (FE: no web test isolates Terima hidden without qc:penyerahan:receive), Q2 low (SA: AC13 text omits the stored-result exception); self-review QA done, not signed | fix dispatch |
| 90 | 2026-12-21 | FE / QA (claude:sonnet-5-5) | Q1/Q2 fix `b69d0a1b5` (test isolates Terima hidden without qc:penyerahan:receive, mutation-checked; AC13 names the BR15 exception) + QA report `3e6784284`: BB 44/44 PASS, WB 18/18 PASS, Result PASS, sign-off pending | done |
| 91 | 2026-12-21 | BE (Mikael Aditya N; claude:sonnet-5-5) | self-review BE (T11): backend-security-review of the be track at `b2d53681f`, findings fixed in `9775cce1f` and `fe550b1ac`, evidence `docs/reviews/2026-12-21-back-merge-qc-final-decision-be-security.md` Status PASS (`75762ff4d`, Re-review `a9467a802`); API gate green; src/test/qc 1406 pass | pass |
| 92 | 2026-12-21 | FE (Mikael Aditya N; claude:sonnet-5-5) | self-review FE (T16): frontend-security-review of the fe track at `4410f3b77` (0 findings, Status PASS), gate findings G1/G2 fixed in `722c03c7a`, Re-review `ef498ee4f`; web gate 6513 pass, test:ui qc 1033 pass | pass |
| 93 | 2026-12-21 | QA (Mikael Aditya N; claude:sonnet-5-5) | self-review QA (T20): every AC1–AC14 has a BB case, every BR1–BR16 a WB row, every finding (Q1, Q2) a status; report `docs/qa/2026-12-21-back-merge-qc-final-decision.md` at `3e6784284`, Result PASS | pass |
| 94 | 2026-12-21 | codex:gpt-6-luna high | CODE review whole branch r2 at `3e6784284` (delta) | APPROVED |
| 95 | 2026-12-21 | codex:gpt-6-luna high | QA final review r1 at `3e6784284` | REVISE (QF-F1 accepted: self-review rows added) |
| 96 | 2026-12-21 | codex:gpt-6-luna high | QA final review r2 at `e729637c6` | APPROVED |
| 97 | 2026-12-21 | QA (Mikael Aditya N) | T21 sign-off: QA report PASS signed in the end stop; finish: push + draft PR to staging (user 2026-12-21) | signed |
| 98 | 2026-12-21 | ARC (orchestrator) | branch-finish §1: lessons check found 17 errors — main's L538–L545 collided with staging's folded L538–L545 (the T1 check compared files only) and the index order broke; renumbered L606–L613 with their rows and the citations of 9 merged main records, index sorted, note added; lessons: ok (613). Lesson: L616 | fixed |
| 99 | 2026-12-21 | QA | branch-finish §1: check-commit-msg flags 3 subjects ("merge: hand off the fe/be track of the QC supplier batch", "merge: sync the plan branch into the FE track") that are main's own #995 commits (ancestors of ed062d6ff); main history is not rewritten; no CI workflow runs this check; protected-branch, positions (0 errors), plan-gate, golden: ok | accepted exception |
| 100 | 2026-12-21 | orchestrator | Lessons close-out: L614 (back-merge port: grep main for the retired entity model), L615 (8 GB host: two workers, serial runs, caffeinate), L616 (lesson ids vs folded index rows); the other failed or retried rows of this ledger are covered by these, by existing lessons (L215, L557, L105, L566), or `no lesson` (tooling noise) | done |
| 101 | 2026-12-21 | QA | branch-finish §2 on `10c4e7a4f`: check:bun ok, parity --strict 0 error, web gate 6513 pass, test:ui qc 1035 pass, check:security PASS (766 files); API side reuses the O7 baseline (later commits change only apps/web tests and docs); readiness Ready for PR | ready |
| 102 | 2026-12-21 | codex:gpt-6-luna high | CODE review whole branch r3 at `a9c325101` (delta after r2: lesson renumber, citations, ledger) | APPROVED |
| 103 | 2026-12-21 | orchestrator | Cleanup (user 2026-12-21): worktrees QC-New-be/-be2/-be3/-be4/-fe/-review and scratch review checkouts removed; local track branches deleted (all merged); databases flamboyan_qcbm_be*, _base_test, contract_test_w1/w2 dropped; kept QC-New and flamboyan_qcbm_contract(_test) until the merge | done |
