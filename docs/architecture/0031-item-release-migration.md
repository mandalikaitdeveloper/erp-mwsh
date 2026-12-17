# 0031 Item release: migration script, frozen legacy tables, two releases

Status: Accepted (user start bundle, 2026-12-17). Module docs: [item release](../modules/item/release/README.md),
[data](../modules/item/release/data.md), [flow](../modules/item/release/flow.md).
Builds on [ADR 0029](0029-item-key-on-legacy-tables.md) item 7 and the Decision 2026-12-07 items 6 and 8 in
[item slices](../modules/item/slices-todo.md).

## Context

Production (`main`) has no item table. Every module on `staging` reads only item rows (ADR 0029). The S12 discovery
(2026-12-17, Q1–Q18) chose: a script creates the items from FG and RM and moves every data set; the legacy tables stay
frozen; old keys drop in a second release after a user sign-off; an automated release gate compares `main` and
`staging` on one production clone.

## Decision

1. **Script, not migration, for the data move.** The move is a Bun script in `apps/api/scripts/item-migration/`,
   run by hand after `prisma migrate deploy`. It needs a mapping file from the user and a dry run first. A Prisma
   migration cannot take that input. Default mode is a dry run; `--apply` needs `--confirm-db <name>`.
2. **One transaction.** Every write of the script runs in one database transaction with control totals checked
   before the commit (README BR13). A failure leaves the database as it was. No resume state exists.
3. **Set-based writes.** Each stage writes with `INSERT … SELECT` or `unnest` from a temporary map table. Stock goes
   through `postItemStockEntries` (`lib/item-stock-ledger.ts:304`) so the item stock invariants hold; it posts in chunks
   of 500 entries in the same transaction.
4. **Frozen legacy tables.** The legacy tables and their Prisma models stay ([data.md §5](../modules/item/release/data.md)).
   An arch test refuses any reference to their delegates or table names outside `apps/api/prisma/`, the script, and
   the gate tool. A later job drops them.
5. **Two releases.** Release 1 = S12a–S12c plus every earlier slice; the script runs in the maintenance window of
   release 1. Release 2 = S12d (drop old keys, CHECKs, pair objects), merged into `staging` only after the user signs
   off release 1. S12d aborts when any ADR 0029 row has `item_id` NULL.
6. **Gate through the real builds.** The gate tool reads data by SQL in a read-only transaction and reads results
   through the API of each running build (user D1). To get fresh results it starts the FG and RM forecast runs on each
   clone build; these runs are its only writes, and the tool refuses any database or API outside its clone allow list.
7. **Permission keys keep their names.** The item keys already exist and earlier migrations copy most legacy keys
   (Key map). S12b adds no new key name. It removes the legacy keys, except `inventory:issuance-channel:manage`,
   which moves with the issuance channel code unchanged (Decision 2026-12-08 item 6: the RBAC naming is tech debt).

## Key map

Copied by earlier `staging` migrations, so `migrate deploy` of release 1 applies them on production:

| Legacy key | Item key | Migration |
|---|---|---|
| `inventory:fg:{read,write,delete}` | `item:fg:{read,write,delete}` | `20261127120000_item_module` |
| `inventory:rm:{read,write,delete}` | `item:rm:{read,write,delete}` | `20261127120000_item_module` |
| `inventory:fg-stock:{read,write,reject,reverse-reject}` | `warehouse:item-stock:fg:{read,write,reject,reverse-reject}` | `20261130215634_item_stock_s7a` |
| `inventory:rm-stock:{read,write}` | `warehouse:item-stock:rm:{read,write}` | `20261130215634_item_stock_s7a` |
| `inventory:fg-issuance:{read,write,lock,export,import}` | `item:fg-issuance:{…}` | `20261128100000_item_issuance` |
| `inventory:rm-issuance:{read,write,lock,export,import}` | `item:rm-issuance:{…}` | `20261128100000_item_issuance` |
| `forecast:recipe:{read,write}` | `production:recipe:{read,write}` | `20261130072720_production_recipe` |

Removed by S12b without a copy (least privilege; a copy would widen access, README AB4):

| Legacy key | Reason |
|---|---|
| `inventory:stock-condition:read` | Item condition reads use `warehouse:item-stock:fg:read`, already copied from `inventory:fg-stock:read` |
| `inventory:fg-forecast:{read,write}`, `inventory:rm-forecast:{read,write}` | Item forecast fields need `forecast:read` and `forecast:settings` (`item/item-forecast.service.ts:40-41`). A copy to `forecast:settings` would grant the whole Settings screen |

The S12b migration removes every legacy key of both tables from `roles.permissions`. It runs after the copy
migrations by timestamp. Before the removal, a check lists the roles that would lose a key without holding its item
key; the S12c rehearsal reports that list to the user.

## Gate endpoints

Both builds serve the same paths under `/api/app` (verified on `origin/main` and `staging` 2026-12-17):

| Result | Endpoint | Key | Row identity: `main` / `staging` |
|---|---|---|---|
| FG Forecast per month | `GET /forecast` (`start_month`, `start_year`, `horizon`, `page`, `take`) | `forecast:read` | `fg_code` / `sku` |
| BOM need and RM Recommendation | `GET /forecast/rm` (`start_month`, `start_year`, `horizon`, `page`, `take`): `planning.monthly[].effective_need`, `recommendation_quantity`, `total_need` | `forecast:rm:read` | `rm_code` / `sku` |
| FG run | `POST /forecast/run`, poll `GET /forecast/run/:jobId` | `forecast:run` | — |
| RM run | `POST /forecast/rm/run`, poll `GET /forecast/rm/run/:jobId` | `forecast:rm:run` | — |

On side A, `rm_code` of a paired RM equals its FG code, so it joins the FG item SKU of side B (D4).

## Consequences

- The release needs a maintenance window: every writer stops while the script runs (Rollout note).
- A rollback after the cutover loses the item rows written after it; before it, a backup restore is enough.
- Legacy rows stay in the database until a later drop job: the reports before the cutover read them by SQL only.
- The arch test keeps any new code off the legacy tables.

## Alternatives

| Option | Why not |
|---|---|
| Data move inside a Prisma migration | Cannot take the mapping file or a dry run; one release would also hold the contract drop (user Q6) |
| Fresh start on production (manual entry) | Refused (user Q1): screens would be empty and the gate could not compare per SKU |
| Per-stage commits with resume | Refused (user Q10): half-moved data would show on screens |
| Drop the legacy tables in S12 | Refused (user Q3): rollback would need a backup restore |
