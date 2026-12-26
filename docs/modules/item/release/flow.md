> History note (S12b, 2026-12-18): this file names the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM) because it designs their removal. Read each hit of these terms as history.

# Item S12 — flows

Status: S12a implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-17-item-s12a.md); branch `feature/item-s12-release`, tier Full): `item:migrate` and `item:gate` (BR1–BR13, BR20, BR21). S12b implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12b.md); [plan](../../../plans/2026-12-18-item-s12b-removal.md), branch `feature/item-s12b-removal`; BR14–BR16, BR18, BR19). S12c-1 implemented, QA PASS 2026-12-18 ([plan](../../../plans/2026-12-18-item-s12c1-gap-analysis.md)): gate rules for the earlier slices, [gap analysis](gap-analysis.md), and the [runbook](runbook.md). S12c-2 (PR #1016), S12e (PR #1025), and S12f (PR #1048) are implemented, QA PASS, and merged into `staging`; S12a (PR #1004), S12b (PR #1013), and S12c-1 (PR #1012) are merged too. Release 1 is not on `main` (the user's step). S12d is designed, its [plan](../../../plans/2026-12-22-item-s12d-contract-migration.md) is written, and its build waits for the written sign-off of release 1 (BR17). The drop job of Q70 comes later. Rules: [README](README.md). Data: [data.md](data.md). Decision: [ADR 0031](../../../architecture/0031-item-release-migration.md).

## 1. Release timeline

```mermaid
flowchart LR
  S12a[S12a script + gate tool] --> S12b[S12b remove FG/RM code]
  S12b --> S12c[S12c runbook + rehearsal + gate]
  S12c --> S12e[S12e parity fixes]
  S12e --> S12f[S12f full history]
  S12f -->|no GAP| R1[Release 1: staging to main]
  R1 --> CUT[Cutover: maintenance window, script --apply]
  CUT --> SO[User sign-off after a stable run]
  SO --> S12d[S12d contract migration]
  S12d --> R2[Release 2]
```

- S12a, S12b, S12c, S12e, and S12f are merged into `staging`, each by its own PR (#1004, #1013, #1012 and #1016,
  #1025, #1048; user Q7). Release 1 is not on `main` yet: that step is the user's.
- Release 1 carries every `staging` migration except S12d. S12d is designed and its plan is written. Its build and its
  merge into `staging` wait for the written sign-off of release 1 (BR17), so release 2 is the next
  `staging` → `main` release after it.
- A GAP in S12c blocks release 1 (BR21).

## 2. Migration script (S12a)

Command: `bun run --cwd apps/api item:migrate -- [--apply --confirm-db <name>] [--mapping <csv>] [--report <path>]`.
Without `--apply` the run is a dry run. `--apply` needs `--confirm-db` equal to the database name of
`DATABASE_URL`; else the script exits before it connects for writes (AB1 guard against the wrong database).

```mermaid
flowchart TD
  P[Preconditions BR12] -->|refusal| X[Exit 1, nothing written]
  P --> M[Build identity map BR1, BR2, mapping file BR3]
  M --> B[Collect blockers BR3, BR4, negative stock]
  B -->|any blocker| R[Print blocker list, exit 1]
  B -->|none, dry run| D[Print planned counts and control totals, exit 0]
  B -->|none, --apply| T[One transaction]
  T --> T1[1 categories, items]
  T1 --> T2[2 suppliers, recipes]
  T2 --> T3[3 item_id on ADR 0029 tables]
  T3 --> T4[4 issuance]
  T4 --> T5[5 stock opening movements]
  T5 --> C[Control totals source = target]
  C -->|mismatch| RB[Rollback, exit 1]
  C -->|equal| CM[Commit, print report, exit 0]
```

Steps:
1. **Preconditions** (data.md §4). Read-only. A refusal exits with code 1.
2. **Identity map.** Read every FG, RM, category, and the mapping file. Apply the mapping rows. Validate the file
   (data.md §3).
3. **Blockers.** Collect every blocker of BR3 and BR4 and every collision on a target unique key (data.md §2). The
   output lists all of them in one run, grouped by kind, so one dry run shows the whole work list.
4. **Write.** In one `prisma.$transaction`. Its first statement takes a transaction-scoped advisory lock on the key
   `item-migration`, and it runs the preconditions of step 1 again (D14). It uses `SET LOCAL lock_timeout` and a statement timeout sized from the
   rehearsal. Each stage uses set-based SQL (`INSERT … SELECT` with the map as a temporary table, or `unnest`); no
   `await` in a loop over rows. Stock goes through `postItemStockEntries` in chunks of 500 entries, one posting group
   per run, the reason "Migrasi saldo", and the actor `system:item-migration`. Before the first stock chunk, the
   script takes the ledger lock order once for the whole run (`lib/item-stock-ledger.ts:8-10`): every Warehouse of the
   entries with `lockItemStockWarehouse` (ascending id), then every outlet with `lockItemStockOutlets`, then every item
   with `lockItemStockItems`. The locks hold until the commit.
5. **Control totals** (BR13). Inside the transaction, compare per stage: row counts (items = FG + unpaired RM; supplier
   rows; recipe lines; issuance rows; ADR 0029 rows with `item_id`) and quantity sums (stock per location and
   condition; issuance per month). A mismatch throws, so the transaction rolls back (AB5).
6. **Report.** Print the counts and totals of the source and the target, and write the same report as JSON to the
   `--report` path (default `/tmp/item-migration-<timestamp>.json`). The report holds no personal data.

Activity log: the script writes one `logActivity`-shaped row "Migrasi item dari FG/RM" with the counts, inside the
transaction (S02).

## 3. Cutover (release 1)

Rollout notes for the user (ASSUMPTION A4); the design does not choose the mechanics:
1. Stop every writer: web, API, and worker. Drain the queues of the removed features (`FG_SHEET_SYNC`,
   `RM_SHEET_SYNC`, `FG_IMPORT`, `RM_IMPORT`, `FG_ISSUANCE_IMPORT`, `RM_ISSUANCE_IMPORT`, `STOCK_ATTACHMENT_PURGE`)
   and `RM_FORECAST_RUN` before the deploy.
2. Take a backup of the production database.
3. Deploy the `staging` build; `prisma migrate deploy` applies every pending migration.
4. Run the script as a dry run, then with `--apply` and the mapping file of the rehearsal.
5. Start the API and the worker. Reload the web app.
6. Run one FG Forecast run; check the screens. When FG Forecast is not active, run one RM forecast run too. When it is active, the RM run answers 409 `RM_RUN_FG_FORECAST_ACTIVE` (rm-items BR22), which is expected.
7. The Rollout notes of the earlier slices apply too (brief → Rollout notes): S8, S7e/f/g, S3b-2, S4, S9, S10, S11. [runbook.md](runbook.md) §7 holds them all.

Rollback (S12c-1 T6b result): release 1 is forward-fix only. Production is never reset. The script commits fully or
writes nothing. Three groups of data migrations (seven migrations) are `main-incompatible` (role keys, integration scopes), so no return to the
`main` build is offered after `migrate deploy`. A backup restore is the user's disaster-recovery step, never a routine
rollback. After step 5, new item rows exist and a return to `main` would hide them. The full steps and the reasons are in
[runbook.md §8](runbook.md#8-rollback) and [gap-analysis.md §4](gap-analysis.md#4-migration-compatibility-t6b).

## 4. Release gate (S12c, BR20, BR21)

```mermaid
flowchart LR
  DUMP[Read-only production dump] --> A[(Clone A)]
  DUMP --> B[(Clone B)]
  A --> AB[main build + forecast runs]
  B --> BB[staging migrate deploy + script + staging build + forecast runs]
  AB --> EA[gate export --side A]
  BB --> EB[gate export --side B]
  EA --> CMP[gate compare]
  EB --> CMP
  CMP --> REP[GAP report]
```

- Command: `bun run --cwd apps/api item:gate -- export --side A|B --db <url> --api <base url> --token <file> --out <json>`
  and `item:gate -- compare <a.json> <b.json> --intended <file> --out <report.md>`.
- Data part: SQL in a `READ ONLY` transaction (AB6). Side A reads the legacy tables by FG code or RM barcode; side B
  reads the item tables by SKU, with the mapping file to join renamed SKUs.
- Result part (user D1): the tool triggers the FG Forecast run and the RM forecast run through each build's API (the
  only writes of the tool; they change only the clone), waits
  for the run status, then reads FG Forecast, BOM need, and RM Recommendation through each build's GET endpoints. The
  endpoints per side are in [ADR 0031](../../../architecture/0031-item-release-migration.md) → Gate endpoints.
- Compare: per SKU (data) and per SKU and month (results). Numbers compare exactly after the rounding of the screen.
  Each difference matches an intended difference row (data.md §8 and the earlier slice lists) or becomes a GAP.
- The clone databases are local, named `flamboyan_s12_gate_a` and `flamboyan_s12_gate_b`. The production dump needs
  the user's approval and the user's password (production SSH access). It is read-only.
- The tool uses a token of a system account on the clone only. It never stores the token in the report.
- The tool refuses a `--db` URL whose host is not `localhost` or `127.0.0.1` or whose database name is not
  `flamboyan_s12_gate_a` or `flamboyan_s12_gate_b`, and an `--api` URL whose host is not `localhost` or `127.0.0.1` or
  whose port is not 3101 (side A build) or 3102 (side B build). Requests never follow a redirect (AB6; S12a be-gate
  security review).

## 5. Code removal (S12b)

Order inside the sub-slice, so each commit keeps the gates green:
1. Move the shared pieces first: the issuance channel (API, contract, web) to the item issuance module; the generic
   stock-condition schemas to `@erp/shared` `warehouse/stock`; `MOVEMENT_ENTITY_TYPE` stays only where the frozen
   models need it; `DEFAULT_RM_Z_VALUE` to the RM planning contract; `PAIR_UNIT_LOCKED` removed with its last user.
2. Rewrite the item-world readers that still read legacy tables (about 58 files) to read items only.
3. Delete the legacy API folders, queues, worker registrations, routes, and keys; then the contract folders; then the
   web features, routes, menus, and pickers.
4. Add the frozen-table arch test (BR14) and the key migration (BR15).
5. Convert the seed (BR16). Delete the legacy seed JSON files only after the item seed reads the same data.
6. Update docs and terms (BR18, BR19); the product-context change is a plan task.

## 6. Pre-cutover history and English names (S12f)

Implemented ([plan](../../../plans/2026-12-21-item-s12f-full-history.md); README BR30–BR39, ADR 0032, [data.md §9–§10](data.md#9-pre-cutover-history-on-item-keys-s12f-br30br35-adr-0032)).

### Script stages

The S12f stages run after stage 5 of §2, in the same transaction and lock order. The dry run lists their blockers
(data.md §9) with the others, in one run.

```mermaid
flowchart TD
  T5[5 stock opening movements] --> H0[6a hash of every item balance]
  H0 --> H1[6b condition documents and attachments to item tables]
  H1 --> H2[6c history movements, same ids]
  H2 --> H3[6d history snapshots]
  H3 --> H4[6e LEGACY opnames and transfers to ITEM in place]
  H4 --> H5[6f receipt lines to history movements]
  H5 --> H6[6g hash again, history control totals]
  H6 -->|mismatch| RB[Rollback, exit 1]
  H6 -->|equal| C[Control totals of S12a, commit]
```

Order reasons: condition documents come first because history movements point at them (6c FK). Receipt links come
after the history movements exist (6f FK). Each stage is one set-based `INSERT … SELECT` or `UPDATE … FROM` with the
identity map table; no `await` in a loop over rows (D09). No stage calls the item ledger, so no balance moves (AB8);
6a and 6g prove it.

### Readers after S12f (BR34)

Every product reader of a frozen table or of `stock_domain` LEGACY on `staging` `2997cb497` (`rg` of `LEGACY` with
`stock_domain`, and of the frozen delegates and table names; DESIGN review r2 C21, C22):

| Reader | Before | After |
|---|---|---|
| `warehouse/stock-opname/stock-opname.shared.ts` (detail, lines) | LEGACY branch reads `finish_goods`/`raw_materials` names | Only the ITEM path; converted documents read item names |
| `warehouse/stock-opname/plan/plan.service.ts` | LEGACY plan stays readable as history | Only the ITEM path |
| `warehouse/stock-opname/count/count.service.ts:89` | A LEGACY plan stays readable; its count actions refuse | Only the ITEM path; the LEGACY refusal goes away |
| `warehouse/stock-opname/decision/decision.service.ts:80` | A LEGACY opname stays readable; its decision actions refuse | Only the ITEM path; the LEGACY refusal goes away |
| `warehouse/transfer/internal/transfer.shared.ts` | LEGACY branch reads FG and RM | Only the ITEM path |
| `warehouse/transfer/transfer.service.ts:678`, `:848` | Branches on `stock_domain === "LEGACY"`; a LEGACY document has no send path | Only the ITEM path |
| `warehouse/transfer/internal/transfer-next-steps.shared.ts:86` | Queries `stock_domain: "LEGACY"` | The LEGACY query goes away |
| `warehouse/warehouse.service.ts:107-111` (role-change guard) | First `stock_movements` row of the Warehouse | First `item_stock_history_movements` row of the Warehouse; same 400 `WAREHOUSE_STOCK_ROLE_LOCKED` |
| `integration/stock-document/stock-document.service.ts:160` (key check) | `stock_movements` and `item_stock_movements` | `item_stock_history_movements` and `item_stock_movements`; same 422 issue |
| web `features/warehouse/stock-opname/components/list/columns.tsx` | Shows the LEGACY domain | No LEGACY case |
| web `features/warehouse/transfer/components/transfer-detail.tsx`, `transfer-form.tsx`, `transfer-list-table.tsx` | LEGACY cases | No LEGACY case |
| `@erp/shared` `enums.ts`, `warehouse/stock-opname/stock-opname.schema.ts`, `warehouse/transfer/transfer.schema.ts` | `StockDomain` with LEGACY | The enum keeps LEGACY until the drop job: the Prisma enum keeps it (BR38) and `check-parity --strict` compares them. No response carries LEGACY after the script |
| Arch test `frozen-legacy-tables` | 15 allowlist entries | `apps/api/prisma/`, the item-migration and item-gate scripts and their tests, `src/test/setup.ts`, `src/test/migration/`, the old-rows fixture until the drop job |

Hits of the word LEGACY with another meaning (for example in purchase payment code) are not readers of this table.

### Timing of the switch

The readers switch with the deploy of release 1, before the script fills the history tables. No reader runs in that
gap: the runbook stops the web app, the API, and the worker before the deploy (runbook §4 step 1) and starts them only
after the script commits (§4 step 7). Integration clients (POS) get errors while the API is down, as for every other
endpoint of the window. A database where the API must run between the deploy and the script is out of scope
(ASSUMPTION A8).

### Release order

1. Release 1 carries the S12f migrations (two history tables, the receipt column, the rename) and the S12f script
   stages. `migrate deploy` adds tables and renames columns; it drops nothing, so the script still reads every legacy
   table after it (README Q56).
2. The script moves the history in the cutover window.
3. A later job drops the legacy tables, columns, and backup tables after the user's written sign-off (BR38).
