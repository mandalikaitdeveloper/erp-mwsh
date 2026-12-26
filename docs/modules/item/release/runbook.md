# Item S12 — runbook for release 1

Status: written in S12c-1 ([plan](../../../plans/2026-12-18-item-s12c1-gap-analysis.md)). Rehearsal on the production clones: S12c-2 done 2026-12-19, 0 GAP on all three deployments ([rehearsal.md](rehearsal.md); PR #1016, QA PASS). S12e (PR #1025) and S12f (PR #1048) are merged into `staging` with QA PASS, and release 1 carries them. Release 1 is not on `main`: that step is the user's. S12d (release 2) is designed and its [plan](../../../plans/2026-12-22-item-s12d-contract-migration.md) is written. Its build waits for the written sign-off of release 1 (BR17). Rules: [README](README.md). Data: [data.md](data.md). Flow: [flow.md](flow.md). Gate result on development data: [gap-analysis.md](gap-analysis.md). Decision: [ADR 0031](../../../architecture/0031-item-release-migration.md).

The user owns the deploy (ASSUMPTION A4). This runbook lists constraints, checks, and order. It does not choose a deploy tool, a window, or a person. It holds no token, password, key, or env value.

Release 1 carries every `staging` migration except S12d. It also carries the code of S8–S12c, S12e, and S12f. Release 2 (S12d) follows only after the user signs off in writing (BR17).

## 1. Rules that never change

1. Production is never reset. Only `prisma migrate deploy` runs on production. Never run `migrate dev`, `migrate reset`, or `db push` on production or on a copy of it.
2. The script commits fully or writes nothing (BR13). It refuses to run twice (BR12).
3. Release 1 is forward-fix only (§8). A backup restore is the user's disaster-recovery step. It is never a routine step.
4. A GAP of the release gate blocks release 1 until it is fixed or the user adds it to the intended differences (BR21).
5. The legacy tables stay in the database, frozen (BR14). Release 1 drops no legacy table or column. New item tables may change.

## 2. Before the window

Do these steps in order. Each step names its source.

1. **Rehearse on a fresh production clone (S12c-2).** Run the migrations, the script, and the release gate on the clone (§6). The clone run must end with 0 GAP, or with GAP rows that the user accepted as intended differences. Done 2026-12-19 for `mandalika`, `flamboyan`, and `performance` ([rehearsal.md](rehearsal.md)). Repeat the dry run on a fresh dump before the window: new data can add blockers.
1a. **Do not change production data before the window (Q42).** The data steps of the rehearsal are rows of the mapping file; the script applies them inside its transaction at the cutover, and the legacy rows stay as they are:
   - `mandalika` (Q34): `PAIR` rows for `A10M-CHA`, `A10M-GOR`, `A10M-HOL`, `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`, `PB15-HS`.
   - `performance` (Q36): `PAIR` rows for `GB-3ML`, `KT-PP`, `MB100XJ-HM`, `MB100XJ-PM`, `MBC-XJ100M`, `PP-01`, `SP100XJ`, `SPRG-FP100`; `UNIT` rows PCS for FG `GB-3ML` and RM `GB-3ML`, `KT-PP`, `PP-01`.
   - `performance` (Q37): `OTHERS` rows (`false`) for the 17 paired FG whose RM is not Others.
   - `performance` (Q39): rename the role `purchase-kontol-kepala-purchasing` after the release (not item data).
   - `flamboyan`: no row.
   - All: read the list "Saldo tidak dimigrasi karena item ada di Trash" of the dry run (Q40). The 2026-12-19 run lists 2 `performance` FG keys (25,000 units at `gfg-sby`, FG deleted 2026-11-25). Restore the item or accept that the balance is not migrated.
2. **Fix the data blockers in the old system.** The dry run lists every blocker in one run ([data.md §4](data.md#4-preconditions-br12)). Use §5 to see which blocker the mapping file resolves.
   The S12f history blockers have no mapping row: `HISTORY_LINE_COLLISION`, `HISTORY_QTY_FRACTIONAL`, `HISTORY_LOCATION_UNKNOWN`, `HISTORY_TRANSFER_CONDITION`, and `HISTORY_CONDITION_DOCUMENT_CHECK` ([data.md §9](data.md#9-pre-cutover-history-on-item-keys-s12f-br30br35-adr-0032)). Fix each listed document in the old system.
3. **Write the mapping file** (§5) and keep it with the rehearsal report. One file per deployment. The final run uses the file that the clone run used (`mandalika`: 17 rows, `SKU` 2, `PREFERRED_SUPPLIER` 3, `LEAD_TIME` 4, `PAIR` 8; `flamboyan`: header only; `performance`: 29 rows, `PAIR` 8, `UNIT` 4, `OTHERS` 17).
4. **Check the open legacy documents.** The script refuses when a legacy transfer is not final, or when a legacy opname is not POSTED or CANCELLED (BR12). Close them in the old system first. An active legacy opname also freezes the item ledger (S7c2).
5. **Check the QC Warehouse.** This query must return at most one row. If it returns two or more rows, migration `20261215090000_warehouse_main_mark_qc_guard` stops:

   ```sql
   SELECT slug, deleted_at FROM warehouses WHERE stock_role = 'QC_INCOMING'
   ```

   The owner decides which row leaves the role. A row with stock history cannot change its role.
5a. **Check that `item:migrate` never ran on the target database (S12f, ASSUMPTION A8).** The S12f history stages run only in the first run. A database where the script already ran (a development or staging copy) needs a fresh restore before the release.
6. **Check the Warehouse slugs.** No Warehouse may use the slug `stock` or `item-stock` (item stock route mount, S7a). The check on the production clone is the user's step.
7. **Send the notices** (§7): integration clients (S8, S11), planners (S3b-2, Q26, Q28, Q32), POS (S11), API key holders (S4-1), web users (S4, S10).
8. **Read the "Corrected lines (Q30)" table** of the clone GAP report. The 2026-12-19 run lists 63 lines on `mandalika`; only KTP-PEL (0.001724) is a strange old value. Each line shows the old and the new KT recipe line value ([gap-analysis.md §3](gap-analysis.md#3-corrected-lines-q30)). A strange old value is a data error. The user decides to fix it before the cutover.

## 3. Queue drain list

Drain these queues before the deploy. A job in flight holds old FG or RM ids, or a feature that release 1 removes:

| Queue | Why |
|---|---|
| `FG_SHEET_SYNC`, `RM_SHEET_SYNC` | Sheet sync is removed (decision 2026-12-07) |
| `FG_IMPORT`, `RM_IMPORT` | The old FG and RM imports are removed |
| `FG_ISSUANCE_IMPORT`, `RM_ISSUANCE_IMPORT` | The old issuance imports are removed |
| `STOCK_ATTACHMENT_PURGE` | A job in flight names the legacy attachment table |
| `RM_FORECAST_RUN` | A job in flight holds old RM ids (S3b-2) |

The queue `ITEM_STOCK_SALES_IMPORT` (S7g) is new in the item world. Let a running sales import finish before the window. No other queue needs a drain.

## 4. Cutover steps

These are the steps of [flow.md §3](flow.md#3-cutover-release-1). Do them in order.

1. Stop every writer: web, API, and worker. Drain the queues of §3. Keep them stopped until step 7: after the deploy the readers use the item history tables only, and these tables stay empty until the script commits (S12f, flow.md §6 Timing, A8).
2. Take a backup of the production database. This backup is only a safety copy. It is not a rollback step (§8).
2a. **Check the 17 QC migration names (L657).** Release 1 also carries the Recommendation revision. Its migration D9 renames 17 QC migrations. Compare the `_prisma_migrations` names of the production dump with the rename map before step 3. See [data.md → Release runbook](../../forecast/recommendation-approval/data.md#release-runbook), prerequisite 2.
3. Deploy the `staging` build. `prisma migrate deploy` applies every pending migration.
4. Run the script as a dry run. It must list no blocker:

   ```bash
   bun run --cwd apps/api item:migrate -- --mapping <mapping.csv> --report <dry-run.json>
   ```

5. Run the script with `--apply`. The database name after `--confirm-db` must equal the database name in `DATABASE_URL`:

   ```bash
   bun run --cwd apps/api item:migrate -- --apply --confirm-db <database name> --mapping <mapping.csv> --report <report.json>
   ```

   The script commits fully or writes nothing. Compare the source and target control totals of the output, the S12f `history_*` totals and hashes included. `live_balance_hash` must be equal before and after the S12f stages ([data.md §9](data.md#9-pre-cutover-history-on-item-keys-s12f-br30br35-adr-0032)). Keep the report JSON: it holds the map of each old FG and RM id to its item.
6. Run the Recommendation backfill. It must exit 0 (its post-deploy checks), see [data.md → Migration notes](../../forecast/recommendation-approval/data.md#migration-notes) 4 and 5:

   ```bash
   bun run --cwd apps/api recommendation:legacy-backfill
   ```

   Run it after `item:migrate --apply`. The General unit of a WO comes from the planning group of its item, and step 5 sets the item key of the WOs.
7. Start the API and the worker. Reload the web app.
8. Check the result:
   1. Open the FG item list, the RM item list, and the stock screens. The counts must equal the script report.
   2. Run one FG Forecast run. Check the screens.
   3. When FG Forecast is active, the RM forecast run answers 409 `RM_RUN_FG_FORECAST_ACTIVE`. This is expected (rm-items BR22). The RM Recommendation screen reads the plan from the FG BOM. When FG Forecast is not active, run one RM forecast run.
9. Apply the Rollout notes of §7 for the first hours (notices, Warehouse main marks).

## 5. Mapping file

One CSV file, UTF-8, header `KIND,SOURCE_TYPE,SOURCE_CODE,VALUE`. The full format and the validation rules are in [data.md §3](data.md#3-mapping-file-br3-ab3). Each row resolves exactly one open blocker. A row for a source without a blocker is refused with its line number. A cell that starts with `=`, `+`, `-`, `@`, tab, or CR is refused.

| Blocker | Who fixes it | How |
|---|---|---|
| SKU used by an FG and an RM, or two items | Mapping file | Row `SKU` with the new SKU |
| RM without a barcode | Mapping file | Row `SKU`, source `id:<uuid>` of the RM |
| FG status PENDING | Mapping file | Row `STATUS` with `ACTIVE`, `NEW_LAUNCHING`, or `DISCONTINUE` |
| Item with suppliers and no preferred row | Mapping file | Row `PREFERRED_SUPPLIER` with the supplier code |
| Item with more than 5 suppliers | Mapping file | Row `DROP_SUPPLIER` per extra supplier code |
| Supplier lead time of 0 (`SUPPLIER_LEAD_TIME_INVALID`) | Mapping file | Row `LEAD_TIME` as `<supplier code>:<days>`, or `<supplier code>:-` |
| `SKU_INVALID` (a SKU that fails `ItemSkuSchema`) | Mapping file | Row `SKU` with a valid new SKU |
| `SUPPLIER_DUPLICATE`, `STOCK_LOCATION_UNKNOWN` | User, in the old system | No mapping row exists. Fix the source value; the dry run lists the row |
| Issuance of an FG and its paired RM in one channel and month | User, in the old system | No mapping row exists. The script never sums |
| `ISSUANCE_QTY_FRACTIONAL`, `RECIPE_QTY_INVALID`, `STOCK_QTY_FRACTIONAL`, `STOCK_CONDITION_REFUSED`, `ITEM_INCOMPLETE`, `CATEGORY_NAME_TOO_LONG`, `KEY_COLLISION` | User, in the old system | Fix the source value; the dry run lists the row |
| Negative carried balance (latest month up to the cutover month, Q38) | User, in the old system | Fix the stock; the script refuses a negative balance. A balance of an item in Trash is not migrated; the dry run lists it (Q40) |

The mapping file holds no secret. Keep it in the deploy owner's storage. Do not commit it.

## 6. Release gate steps

The gate compares side A (the `main` build) and side B (the `staging` build after the script) on one production clone ([flow.md §4](flow.md#4-release-gate-s12c-br20-br21)). The user approves the production dump and runs it; the dump is read-only.

1. Make two clones of the dump: `flamboyan_s12_gate_a` and `flamboyan_s12_gate_b`. Both hold the `main` schema at the start.
2. Clone A: start the `main` build on port 3101 with a worker.
3. Clone B: run `prisma migrate deploy` with the `staging` migrations. Run the script with the mapping file (`--apply --confirm-db flamboyan_s12_gate_b`). Start the `staging` build on port 3102 with a worker.
4. Set the same mode on both clones: `forecast_settings.fg_forecast_active` true (production mode). Run the gate. Then switch to RM Issuance mode on both clones: set the method `MODEL` and `fg_forecast_active` false together. The settings API answers 422 for the method `PERCENTAGE` with `fg_forecast_active` false. Run the gate again. At the end, restore both the saved method and the saved flag.
5. Export each side. The token is a file for a system account on the clone only; the tool never stores it in a report:

   ```bash
   bun run --cwd apps/api item:gate -- export --side A --db <clone A url> --api http://localhost:3101 --token <token file> --out <a.json>
   bun run --cwd apps/api item:gate -- export --side B --db <clone B url> --api http://localhost:3102 --token <token file> --out <b.json>
   ```

6. Compare. The tool always applies `intended-s12.json` and `intended-slices.json`. Pass `--mapping` with the mapping file so renamed SKUs join:

   ```bash
   bun run --cwd apps/api item:gate -- compare <a.json> <b.json> --mapping <mapping.csv> --out <report.md>
   ```

7. Read the report. Exit code 0 means 0 GAP. A GAP blocks release 1 (BR21). For each GAP the user chooses: fix the cause, or add a row to the intended differences of its slice doc and a rule to the tool. A rule states a relation between the side A value and the side B value. A rule that names only a SKU is not allowed.

   Rule `ID1` (`count_fg_stock`) has no value relation (S12a design). It removes every `recommendation_quantity` difference of a flagged paired FG. The S12c-2 reviewer reads every row it removes in the "Intended differences applied" table. The reviewer stops on a value that FG stock does not explain.
8. Read the "Corrected lines (Q30)" table (§2 step 8).

Side A is the `main` build, and `main` cannot read the mapping file. When the mapping file holds `PAIR`, `UNIT`, or `OTHERS` rows (Q42), apply the same steps on clone A only, through the `main` endpoints (pair, unit, Others), before the gate runs; clone B takes the raw dump and the mapping file. Production is never changed.

Start every API and worker on a clone with empty `GOOGLE_*` credentials, sheet sync off, and dummy S3 values (L575): a clone holds the production sheet ids. The export also reads the forecast settings of each build, so the MODEL M1 read and rule S can rebuild their values.

The tool refuses a database that is not `flamboyan_s12_gate_a` or `flamboyan_s12_gate_b`, a host that is not `localhost` or `127.0.0.1`, and a port that does not match the side. Its only writes are the forecast runs on the clone builds.

## 7. Rollout notes of every slice

These notes come from the module docs. The first column names the source. The user owns each notice and each deploy decision.

| Slice | Note |
|---|---|
| S3b-2 RM Recommendation on items ([rm-items](../../forecast/rm-items/README.md) → Rollout) | Drain `RM_FORECAST_RUN` before the deploy. At the release, every active RM_GROUP sign-off on production reads STALE (BR14). Planners sign the open units again. The user owns the planner notice |
| S4 PO and QC on items ([po-qc-items flow](../../purchase/po-qc-items/flow.md#rollout)) | Reload the web app after the deploy. An open tab of an older build cannot read PO responses. The data migration removes the three `integration:purchase-order:*:read` scopes from stored API keys; a client that calls the removed path gets 404. Between S4-1 and S4-2 an item PO cannot get a shipment, so both ship in release 1 together. QC and receipt responses drop `rm`, `fg`, and `paired_fg`: reload the web app. The S12 script fills the item key and the unit columns of old rows |
| S4-2 Warehouse marks ([po-qc-items flow](../../purchase/po-qc-items/flow.md#rollout-s4-2)) | Before the deploy: the QC Warehouse check of §2 step 5. Before setting a mark: the Warehouse that becomes main has no "Dipasok dari" rows, else 409 `WAREHOUSE_HAS_SUPPLY`. After the deploy: an administrator sets "Gudang Utama RM" and "Gudang Utama FG" in Detail Gudang. Until then, shipment saves answer 409 `WAREHOUSE_MAIN_NOT_SET`. A branch that posts production output must post to the main FG holder |
| S7c1 transfer, S7c2 opname ([item-stock flow](../../warehouse/item-stock/flow.md#rollout-s7c1)) | S7c1 closes the creation of legacy transfers; release only when production uses item documents. S7c2: an active legacy opname freezes the item ledger, so check for active legacy opnames before the window. The migrations keep data. Rehearse them on a clone |
| S7e, S7f, S7g stock | One or two migrations per slice and no integration change. S7g adds the queue `ITEM_STOCK_SALES_IMPORT` and its worker. Release the worker with the API |
| S8 Forecast FG on items ([fg-items](../../forecast/fg-items/README.md#rollout)) | Integration `GET /api/integration/v1/forecast-groups`: the member field `slug` is removed. Every integration client reads `code` (SKU) before the release. The user owns the client notice |
| S9 Prodev and Discontinue ([prodev items](../../prodev/items/README.md), [discontinue items](../../forecast/discontinue-items/README.md)) | The web is the only reader. The migrations keep data (`migrate deploy` only). OPEN Projections on old FG stay hidden until the script fills `item_id`. Check the Projections after the cutover (production held 9 `NEW_LAUNCHING` FG in November) |
| S10 Outlet on items ([outlet items](../../outlet/items/README.md)) | The old FG outlet stock screen and its role key `outlet:stock:read` are removed. The outlet item stock moves from `/outlet/item-stock` to `/outlet/stock` with no redirect: tell users to reload and use the new menu entry. The Sales and BARDAT upload match the product code to the item SKU, so they work after the script. Production gets S10 and S11 in one release |
| S11 Integration API ([integration items](../../integration/items/README.md#rollout)) | Ecommerce catalog: read `code` instead of `slug`. Drop every stored cursor and run one full sync (an old cursor answers 422). Map the status values to ACTIVE, NEW_LAUNCHING, DISCONTINUE; a `status` filter of PENDING or FAVOURITE answers 422. `category` and `category_slug` name item categories: read the new slugs from `/filter-options`. POS and Ecommerce outlet stock: read `fg_code` instead of `fg_slug`; `qty` now includes RETURN stock. POS stock documents: send in posting order, handle 400 `STOCK_INSUFFICIENT` as "retry later", send `fg_code` as the item SKU, a `refund` goes to RETURN stock, and send no `receipt` or `transfer_in` for goods that an ERP item transfer delivered (BR17). ERP users: at an outlet set on an integration client, adjust, condition move, and sales import are refused |
| S12 gate decisions | Q26: a paired FG with paired RM stock shows FG Forecast 0 while the stock holds the need. Planners know it. Q28: a paired FG with "Rencanakan Pembelian" is planned by the RM run (its FG Forecast stays by hand). Q27, Q30: the script creates the KA unit conversion and sets the KT line of an anchor member to 1 piece. Q32: a switch to RM Issuance mode gives KT anchor members need 0 until KT issuance exists. Production runs the FG Forecast mode |
| S12c-2 rehearsal ([rehearsal.md](rehearsal.md)) | The three deployments run the same release with their own mapping file. Production modes differ: `mandalika` PERCENTAGE with FG Forecast, `flamboyan` MODEL without it, `performance` MODEL with it. The script runs in about 1.5 s per deployment. Planners: the components of an FG item with "Rencanakan Pembelian" get no need for the months that its stock and open PO cover (Q35, BR26a); a paired FG without the stock flag counts its own stock (Q35). `mandalika` keeps 73 paired FG with the Others flag (mostly KT testers, Q28); after the release a planner checks the `safety_percentage` of the non-KT ones (`GB-10`, `GBS-10`, `BUK-*`, `KEM-*`, `PB15-HS`), because the safety of an Others item is the usage average times that percentage |
| Carried stock (Q38, Q41) | The script migrates the balance of the latest month up to the cutover month per key, so a key without a stock count in the cutover month keeps its last balance (`mandalika`: 211 RM keys, 2,838,742 units in the 2026-12 run). `main` planned those RM as if their stock were 0 ("Belum SO bulan ini"); items count the balance, so their RM recommendation drops by it. Planners know it |
| Role keys | Release 1 copies the item keys to roles that hold the legacy keys (BR15). Roles that held `outlet:stock:read` lose it (S10). S12b removes the legacy keys from `roles.permissions`. After the deploy the administrator checks the roles of the main users |

## 8. Rollback

Release 1 is **forward-fix only**. The S12c-1 compatibility check (T6b) found three groups of `main-incompatible` data migrations, seven migrations in all: two single migrations and five key-copy migrations ([gap-analysis.md §4](gap-analysis.md#4-migration-compatibility-t6b)):

- `20261216180000_remove_outlet_stock_role_permission` removes `outlet:stock:read` from roles.
- `20261214140000_po_qc_item_key` removes three purchase order scopes from integration clients.
- The key-copy statements of five migrations add item keys that `main` refuses on a role save.

The `main` build would also read rows that the script changed: every ADR 0029 row has `item_id` set and its old key cleared.

Rules:

1. **Before step 3 of §4** (before `migrate deploy`): stop. No write has happened. Keep the `main` build.
2. **A `migrate deploy` that fails part way:** some migrations are applied, and a return to `main` is unsafe. Do these things:
   1. Stop. Do not run the script.
   2. Keep the maintenance window. The app stays down.
   3. Never reset the database.
   4. Fix forward. Find the cause on a clone, and fix it in a new commit.
   5. The user re-runs `migrate deploy`. Marking the failed migration as resolved is the user's deploy decision.
   6. A backup restore is only the user's disaster recovery (rule 6).
3. **After `migrate deploy`, before the script:** do not start the `main` build as a rollback. Fix the cause and run the next steps. If the user chooses to return to `main` anyway, the user re-adds the removed role keys and client scopes by hand first. That is a user decision with its own risk. This runbook does not give the steps.
4. **A failed script:** the script writes nothing (BR13). Read the blocker list or the control total mismatch. Fix the cause (mapping file or source data). Run the dry run and then `--apply` again.
5. **After the script and step 7 of §4:** new item rows exist. A return to `main` would hide them. Fix forward with a new commit.
6. **Disaster recovery:** a backup restore is the user's decision for a lost or damaged database. It returns the database to the state of step 2 of §4 and loses every write after it. It is never a routine step.

Production is never reset, and no step of this runbook deletes a table.

## 9. After release 1

1. Watch the first days of forecast runs and stock postings.
2. Keep the report JSON of the script and the final GAP report.
3. Release 2 (S12d: drop old keys, CHECKs, pair triggers, and `count_fg_stock_in_rm_planning`) runs only after the user signs off release 1 in writing (BR17). The S12d build starts only after that sign-off. The drop of the legacy tables, the two backup tables, and the `stock_domain` column is a later job (Q70). The S12d migration aborts when any ADR 0029 row has `item_id` NULL.
