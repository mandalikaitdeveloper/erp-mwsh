# Plan: back-merge main (QC final decision #995) into staging, Penyerahan on items

Date: 2026-12-21 · Branch: `feature/qc-back-merge-items` (flow §2.0) · Tier: Full (migrations, shared contract, permission key, cross-module stock posting) · Job: feature
Modules: [qc/final-decision](../modules/qc/final-decision/README.md) (from main), [purchase/po-qc-items](../modules/purchase/po-qc-items/README.md) (staging S4-2)

## Discovery

### Problem and impact

- Problem: `origin/main` `ed062d6ff` (PR #995, QC receiving final decision) and `staging` `2997cb497` both built a `Penyerahan` (QC → destination warehouse) in the same paths (`qc/penyerahan/`), on different tables and different stock ledgers. A plain merge gives 135 conflicting paths and two data models.
- Who: QC staff and warehouse staff on the staging server; every developer who merges into `staging` next.
- Outcome: `staging` holds #995 behavior. The #995 `Penyerahan` model (`qc_handovers`, status `SENT`, receipt by the destination warehouse) is the only one. Its stock posting runs on the item stock ledger (`items`, `item_stocks`), not on the old stock ledger.
- Success signal: no conflict marker; every #995 BR of `docs/modules/qc/final-decision/README.md` still passes on `staging`; the staging S4-2 item rules (QC warehouse, REJECT exits) still pass; all gates of the backend and frontend Definition of done are green.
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
| BR5 | Main wins over the staging S4-2b/S4-2c QC flow too. A receipt posts HOLD in Gudang QC and the decision moves it (#995). The S4-2c QC exits are removed: "Lepas ke Good" (`qc_issue_releases`), the return without a stock move, the settlement REJECT exit, and the issue REJECT refusal. The QC flow keeps only the item ledger (BR2) and the item unit with the frozen factor of the PO line. | User 2026-12-21 (D1 reopens BR5) |
| BR6 | Every `qc_penyerahan` row and its lines move into `qc_handovers` and `qc_handover_items` in one migration. Then `qc_penyerahan`, `qc_penyerahan_lines`, and `QCPenyerahanStatus` are dropped. The item stock movements of the moved rows stay and stay linked. | User 2026-12-21 (Q2) |
| BR7 | `item_stocks` hold the real balance. `qc_lots.stock_place` stays as the lot status that #995 reads; every write that moves lot stock sets it in the same transaction. | User 2026-12-21 (Q3) |
| BR9 | Main wins for QC. The #995 QC code, contract, screens, and migration SQL stay as in `ed062d6ff`. Staging adapts to them. The only changes to #995 code: stock posting on the item ledger (BR2), the migration folder names (BR8), and what staging-only checks demand. | User 2026-12-21 (Q5–Q8) |
| BR10 | Moved `qc_penyerahan` rows: DRAFT → `CANCELLED`, new `QCH` number, `cancel_reason` "Draft Penyerahan lama, dibatalkan saat migrasi". POSTED → `RECEIVED`, `received_qty` = `qty`, `surrendered_by` = `submitted_by`, `received_at` = `submitted_at`, `received_by_id` NULL, `received_by_name` "Penyerahan lama (langsung diterima)". REVERSED → `REVERSED` with the same receipt fields. The #995 CHECKs stay unchanged. | User 2026-12-21 (Q5, Q6) |
| BR11 | The #995 migration `stock_place` backfill stays unchanged. The new data migration (after it) sets `DESTINATION` on a lot that has no GOOD left in the item stock of its QC warehouse. | User 2026-12-21 (Q7); BR7, BR9 |
| BR12 | Audit rows `PENYERAHAN_POSTED` → `HANDOVER_RECEIVED`, `PENYERAHAN_REVERSED` → `HANDOVER_REVERSED`, linked to the moved document. Then `QCAuditEventType` has the main value set (no `PENYERAHAN_*`). | User 2026-12-21 (Q8); BR9 |
| BR13 | A Kertas Tester lot has no FG pair on items. A Penyerahan to an FG destination posts the lot's own item (item_type FG) at the FG warehouse. `qc_handover_items.fg_id` stays NULL. | User 2026-12-21 (D2); po-qc-items ID3 |
| BR14 | Once per environment, after the migrations, the undecided quantity of each staging lot in Gudang QC moves from GOOD to HOLD in the item ledger. The move is idempotent per lot. A decided lot keeps its GOOD and REJECT. | Derived from BR5 (A2 withdrawn); [Likely], DESIGN review checks it |
| BR8 | The 12 main migrations get new names `20261221090000` to `20261221091100` (one minute apart, original order). Production has not applied them. | User 2026-12-21 (Q1) |

### Acceptance criteria

| ID | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1 | Given a RELEASE lot with GOOD 10 in Gudang QC, when QC sends a Penyerahan, then the document is `SENT` and the 10 are reserved; a Goods Issue for them is refused. |
| AC2 | BR1, BR2 | Given that `SENT` document, when a holder of `qc:penyerahan:receive` on the destination receives 8 with a reason, then the item stock of the destination rises by 8, Gudang QC falls by 8, and 2 are free GOOD in Gudang QC. |
| AC3 | BR1 | Given that `SENT` document, when the sender tries to receive it, then the API refuses it (final-decision BR39). |
| AC4 | BR2 | Given a `RECEIVED` document, when it is reversed, then the item stock movements of the receipt are reversed and no old stock table row changes. |
| AC5 | BR3 | Given an empty `_test` database, when `migrate deploy` runs, then all migrations apply and `test:migration` passes. |
| AC7 | BR10 | Given a staging `qc_penyerahan` POSTED with one line of 5 and a DRAFT, when the data migration runs, then `qc_handovers` holds one `RECEIVED` (received_qty 5, received_by_id NULL) and one `CANCELLED`, the CHECKs pass, and `qc_penyerahan` does not exist. |
| AC8 | BR11 | Given a lot whose GOOD 10 all moved by a POSTED Penyerahan (QC warehouse item stock 0), when the migrations run, then its `stock_place` is `DESTINATION`; a lot with GOOD 3 left stays `QC_WAREHOUSE`. |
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
| Outside qc: `warehouse`, `item`, `forecast`, `purchase`, `integration` | Keep staging. Change only the reads of `qc_penyerahan` to `qc_handovers` (stock opname open documents, item trash open documents, forecast RM "Di QC"). |
| `packages/shared/rbac/*` | Union: staging keys plus `qc:penyerahan:receive` with main's level and dependency rows. Remove the S4-2c keys (BR5). |
| `packages/shared/enums.ts` | Main's QC enums. Remove `QCPenyerahanStatus`. Keep the S4-2c Prisma enum values in shared while Prisma keeps them (A1, parity). |
| `schema.prisma` | Union, then: main's QC models win; drop `QCPenyerahan*` (BR6); S4-2c models stay (A1). |
| `routeTree.gen.ts` | Regenerate. |
| docs, lessons, skills, `DESIGN.md`, `design.rules.json`, Postman | Keep both; renumber colliding lesson ids to the next free id (precedent 2026-12-14 plan, Design 4). L488: keep deleted. |

### Item ledger adapter (D3, D4, BR2)

- New file `apps/api/src/modules/application/qc/internal/qc-item-stock.shared.ts`. It takes main's entry shape keyed by lot (`lot_id`, `warehouse_id`, `stock_condition`, `delta` in the PO line unit, `path`).
- It reads the lot's `item_id`, `item_type`, and the frozen line factor in one statement. It converts each delta with `itemQtyOfLine`. It sums entries with the same ledger key (`item_id`, `warehouse_id`, `stock_condition`) and drops a zero sum (D4).
- It locks with `lockItemStockWarehouse` (id order) then `lockItemStockItems`, and posts one group per document action through `postItemStockEntries`. The caller keeps the group id (for example `receive_posting_group_id`).
- It maps `STOCK_INSUFFICIENT` to `DIRECT_STOCK_SHORT_MESSAGE` (as `postItemQcGroups`).
- `assertWarehouseNotFrozen` and `frozenWarehouses` calls go away: the item ledger checks the opname freeze (`item-stock-ledger.ts:11`). `release-step.shared.ts` keeps its own read of frozen warehouses through the item ledger reader, or through the staging opname helper when one exists. ARC picks it in T-port.
- The adapter lives in `qc/internal/`, not `lib/`: it reads QC lots (A08).

### Migrations (BR3, BR6, BR8, BR10–BR12)

1. Rename the 12 main folders to `20261221090000` … `20261221091100`, same order. Do not edit their SQL (BR9).
2. New `20261221100000_qc_penyerahan_to_handovers` (data, hand-written):
   - Precheck: every `qc_penyerahan` line lot exists in `qc_lots`, and each moved document has one source and one destination warehouse.
   - Insert `qc_handovers` from `qc_penyerahan` (BR10 mapping). `handover_number`: the old `penyerahan_number`, or a new `QCH` number from the number sequence for a DRAFT. `occurred_on` = `submitted_at`, else `created_at`. `created_by` = `submitted_by`, else `'system-migration'`. `receive_posting_group_id` = the group of the first line by `created_at` (D4). `reverse_posting_group_id` likewise.
   - Insert `qc_handover_items` from the lines: `qty`, `received_qty` = `qty` for RECEIVED and REVERSED, `fg_id` NULL (BR13).
   - Remap audit rows (BR12). Set `stock_place` (BR11).
   - Drop `qc_penyerahan_lines`, `qc_penyerahan`, `QCPenyerahanStatus`.
3. New `20261221100100_qc_audit_event_type_main_values`: rebuild `QCAuditEventType` without `PENYERAHAN_*` (create the new type, alter the column, drop the old type). It runs after step 2, because no row may hold a removed value.
4. BR14 HOLD move: not SQL. A one-off script `apps/api/scripts/qc-hold-backfill.ts` (`bun run qc:hold-backfill`) posts GOOD − / HOLD + per undecided lot through the item ledger. The idempotency key is per lot. It runs after `migrate deploy` on each environment. The rollout note goes in the PR.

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
