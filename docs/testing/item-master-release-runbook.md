# Item master release runbook

Status: dry run on a local copy of production: **passed** on 2026-11-16 (see [Dry run record](#dry-run-record)). Repeat the dry run on a fresh copy of production before the release window.
Module docs: [item master](../modules/inventory/item-master/README.md), [data.md](../modules/inventory/item-master/data.md) (BF-P1..BF-P12, RC1..RC8), [flow.md#release](../modules/inventory/item-master/flow.md#release). Plan: [2026-11-15-item-master](../plans/2026-11-15-item-master.md). Acceptance: AC17.

The release is one atomic event (K10). The migration folders run in this order:

1. `20261115030000_item_master_tables` (tables, enums, named CHECKs).
2. `20261115030100_item_master_backfill` (preconditions BF-P1, BF-P3..BF-P12, mapping, registry, legacy refs, `KA-0.4MM` tombstone). One transaction: a failed precondition stops it and nothing is applied.
3. `20261115030200_item_master_fk_retarget`.

The migrations have no down step. The rollback is a restore of the backup (see [Rollback](#rollback)).

## Roles and tools

| Role | Task |
|---|---|
| Operator | Runs the steps. Holds database and Redis access. |
| Business owner | Does the two pre-release app actions. Approves the go decision after RC1..RC8. |

Tools on the operator host: `psql`, `pg_dump`, `pg_restore`, `redis-cli`, Bun, and a checkout of the release commit with `apps/api/.env` set for production. Never print the `.env` file or the database URL in a ticket or chat.

## Preconditions

- The release commit passed every gate of the plan ledger.
- A rehearsal on a copy of production passed (the dry run below).
- A maintenance window is announced. No user or client writes during the window.
- Integration clients know the window. The Integration API is down while the API is stopped.

## Steps

### 1. Pre-release app actions (Q2, Q3)

Do both in the running old build, before the window starts.

1. Pair `A10M-GOR` and `A10M-HOL`: Daftar Produk → Ubah on the FG → pair RM (BF-P1 needs each FG code paired with the RM of the same barcode). Reason: the backfill has no code list.
2. Move FG `KA-0.4MM` to Trash with the option that keeps the paired RM (BF-P4). The RM `KA-0.4MM` stays.
3. Run [precheck.sql](#a-precheck-sql). Result: no row from check 1, one row with `deleted_at` from check 2. If not, stop and fix in the app.

### 2. Stop traffic and drain

1. Stop the API. No new request and no new enqueue.
2. Let the old worker drain every queue. Discard a job that fails during the drain.
3. Stop the old worker.
4. List the import preview keys in the production Redis database (`redis-cli --scan`, import and preview in the key name). Review the list, then delete these keys. An import preview made before the release is gone; users upload the file again.
5. Obliterate the remaining old jobs of every queue in `apps/api/src/config/queue.ts`.

### 3. Backup

1. `pg_dump --format=custom --no-owner --file=<backup>.dump "$DATABASE_URL"`.
2. Record the file size and `shasum -a 256 <backup>.dump` in the release ticket.
3. Run `pg_restore --list <backup>.dump`: the list must show `finish_goods`, `raw_materials`, `fg_stocks`, `rm_stocks`.
4. Run [counts.sql](#c-counts-sql) and save the output as `counts-before.txt` (RC8).

### 4. Migrate

In `apps/api`: `bunx prisma migrate deploy`. Save the full output (the `NOTICE` lines list the summed pair keys of BF-P2 and the BF-P7 decisions).

- Exit 0: continue.
- A precondition error: the transaction rolled back. Read the message, fix the data in the app (BF-P1, BF-P4) or decide with the business owner (other BF). Then mark the failed migration as rolled back: `bunx prisma migrate resolve --rolled-back 20261115030100_item_master_backfill`. Run `migrate deploy` again. Without the resolve step, Prisma refuses the next deploy (P3009). Do not edit the migration.

| ID | Stop case | Fix |
|---|---|---|
| BF-P1 | FG code equals an RM barcode and the two are not a pair | Pair them in the app |
| BF-P3 | A pair has a nonzero FG and RM issuance at one channel, year, month | Business decision, then correct one side in the app |
| BF-P4 | `KA-0.4MM` is live, or has a child row beyond the allowed ones | Trash it with the keep-RM option; ask for any other child row |
| BF-P5 | Blank code, barcode, or name | Correct the row in the app |
| BF-P6, BF-P9 | Slug collision | Rename one item in the app |
| BF-P7 | Stock movement or document with an unknown FG or RM id | Business decision; the backfill lists it in the log |
| BF-P8, BF-P11 | Fractional quantity on an FG-role item, or a `HOLD` balance on an FG-only item | Correct the quantity or condition |
| BF-P10 | An open Prodev member has a paired RM | Close the projection or unpair |
| BF-P12 | Two categories get the same final slug after the `-2` suffix | Rename one category in the app; the message lists every colliding pair |

### 5. Reconciliation

Run [rc.sql](#b-reconciliation-sql) and [counts.sql](#c-counts-sql) (save as `counts-after.txt`). Compare:

| ID | Pass condition |
|---|---|
| RC1 | `ok` is true |
| RC2 | `actual` equals `expected` for FG and for RM |
| RC3 | The mismatch query returns 0 rows |
| RC4 | The mismatch query returns 0 rows |
| RC5 | `ok` is true |
| RC6 | Both counts equal the rows that the BF-P7 notices list (0 when no notice) |
| RC7 | No FK is unvalidated. The number of FKs on the item tables is stable between rehearsal and production |
| RC8 | `diff counts-before.txt counts-after.txt` shows no difference |

One failure: stop, do not start the new build, and run the [rollback](#rollback).

### 6. Start the new build

1. Start the new API and the new worker (one build, same commit).
2. Check the worker log: the workers for the item retention queue and the sheet rekey queue are registered.
3. The worker enqueues the one-time sheet rekey job (job id `item-sheet-rekey-item-master`) at start (IM20). The log line "Item sheet rekey enqueue failed" must not appear. Wait until the `item-sheet-rekey` queue is empty.

### 7. Smoke checks

| Check | Expected |
|---|---|
| `GET /health` | 200, database and Redis true |
| Login with a normal account | 200 |
| `GET /api/app/inventory/fg` and `/api/app/inventory/rm` | 200; an item with both roles appears in both lists with one SKU |
| `GET /api/app/inventory/fg/stock` | 200; a dual-role item shows one balance and `hold_qty` |
| A paired legacy slug in the FG URL (for example the slug of `A10M-HOL`) | Resolves to the one item |
| `GET /api/app/purchase/items/options` with a PO read key | 200; paged envelope; RM, FG, and general items |
| `GET /api/app/purchase/general-items` with `inventory:item:read` | 200 |
| Integration API FG catalog, full sync (path in `docs/integration/`) with a test client | 200; `KA-0.4MM` appears as a tombstone |
| Forecast RM Recommendation page | Opens; a dual-role item counts once |
| Redis | No failed job in the item queues after 15 minutes |

Then announce the end of the window. The business owner gives the go decision.

## Rollback

| Situation | Action |
|---|---|
| A precondition stopped the migration | Nothing is applied. Fix the data, run again, or end the window and start the old build. |
| RC1..RC8 failed, new build not started | Restore the backup into the database. Stop all connections. Run `pg_restore --clean --if-exists --no-owner --exit-on-error -d <db> <backup>.dump`. Continue only when the exit code is 0. Then run appendix C and compare the counts with the counts before the release. Start the old build only when they are equal. |
| Smoke check failed, new build started, no user write yet | Same restore. The old tables are unchanged (K1), but the new build may have written `item_*` rows. |
| A user wrote through the new build | A restore loses these writes. The old tables are stale. Decide with the business owner. A fix forward is the default. |

Old build after a restore: the old image and its environment are kept until the business owner closes the release.

## Appendix

### A. Precheck SQL

Save the SQL of appendices A to D as `precheck.sql`, `rc.sql`, `counts.sql`, and `sim.sql` on the operator host.

```sql
-- 1. BF-P1 readiness: FG codes equal to an RM barcode that are not a pair. Expected: 0 rows.
SELECT f.code, f.id AS fg_id, r.id AS rm_id, r.paired_fg_id
FROM finish_goods f
JOIN raw_materials r ON r.barcode = f.code
WHERE r.paired_fg_id IS DISTINCT FROM f.id;

-- 2. BF-P4 readiness: FG KA-0.4MM is in Trash. Expected: one row with deleted_at set.
SELECT code, deleted_at FROM finish_goods WHERE code = 'KA-0.4MM';
```

### B. Reconciliation SQL

RC1..RC7 as one script. Each check prints its actual value, the expected value, or the mismatching keys. The Q3 keys are Pusat SBY, GOOD, period 2026-08-01, with the codes `KTB-GOR`, `KTB-HOL`, `KTB-NO1`, `KTB-OTB`, `A10M-HOL`.

```sql
-- RC1
SELECT (SELECT count(*) FROM items) AS actual,
       (SELECT count(*) FROM finish_goods) + (SELECT count(*) FROM raw_materials)
         - (SELECT count(*) FROM raw_materials WHERE paired_fg_id IS NOT NULL) - 1 AS expected;

-- RC2
SELECT 'FG' AS role,
       (SELECT count(*) FROM items i JOIN finish_good_details d ON d.item_id = i.id
         WHERE i.deleted_at IS NULL AND d.removed_at IS NULL) AS actual,
       (SELECT count(*) FROM finish_goods WHERE deleted_at IS NULL) AS expected
UNION ALL
SELECT 'RM',
       (SELECT count(*) FROM items i JOIN raw_material_details d ON d.item_id = i.id
         WHERE i.deleted_at IS NULL AND d.removed_at IS NULL),
       (SELECT count(*) FROM raw_materials WHERE deleted_at IS NULL);

-- RC3 (expected: 0 rows)
WITH old_rows AS (
  SELECT location_id, stock_condition, period_month, qty::numeric AS qty FROM fg_stocks
  UNION ALL
  SELECT location_id, stock_condition, period_month, qty FROM rm_stocks
),
q3_rm AS (
  SELECT s.location_id, s.stock_condition, s.period_month, s.qty
  FROM rm_stocks s
  JOIN raw_materials r ON r.id = s.rm_id
  JOIN finish_goods f ON f.id = r.paired_fg_id
  JOIN warehouses w ON w.id = s.location_id AND w.name = 'Pusat SBY'
  JOIN fg_stocks fs ON fs.fg_id = f.id AND fs.location_id = s.location_id
    AND fs.stock_condition = s.stock_condition AND fs.period_month = s.period_month
  WHERE f.code IN ('KTB-GOR', 'KTB-HOL', 'KTB-NO1', 'KTB-OTB', 'A10M-HOL')
    AND s.stock_condition = 'GOOD' AND s.period_month = DATE '2026-08-01'
    AND s.qty <> 0 AND fs.qty <> 0
),
expected AS (
  SELECT location_id, stock_condition, period_month, sum(qty) AS qty FROM (
    SELECT * FROM old_rows
    UNION ALL
    SELECT location_id, stock_condition, period_month, -qty FROM q3_rm
  ) u GROUP BY 1, 2, 3
),
actual AS (
  SELECT location_id, stock_condition, period_month, sum(qty) AS qty FROM item_stocks GROUP BY 1, 2, 3
)
SELECT coalesce(a.location_id, e.location_id) AS location_id,
       coalesce(a.stock_condition, e.stock_condition) AS stock_condition,
       coalesce(a.period_month, e.period_month) AS period_month,
       a.qty AS actual, e.qty AS expected
FROM actual a FULL JOIN expected e
  ON a.location_id = e.location_id AND a.stock_condition = e.stock_condition AND a.period_month = e.period_month
WHERE coalesce(a.qty, 0) <> coalesce(e.qty, 0);

-- RC4 (expected: 0 rows)
WITH old_rows AS (
  SELECT channel_id, year, month, qty::numeric AS qty FROM fg_issuances
  WHERE fg_id NOT IN (SELECT id FROM finish_goods WHERE code = 'KA-0.4MM')
  UNION ALL
  SELECT channel_id, year, month, qty FROM rm_issuances
),
expected AS (SELECT channel_id, year, month, sum(qty) AS qty FROM old_rows GROUP BY 1, 2, 3),
actual AS (SELECT channel_id, year, month, sum(qty) AS qty FROM item_issuances GROUP BY 1, 2, 3)
SELECT coalesce(a.channel_id, e.channel_id) AS channel_id, coalesce(a.year, e.year) AS year,
       coalesce(a.month, e.month) AS month, a.qty AS actual, e.qty AS expected
FROM actual a FULL JOIN expected e
  ON a.channel_id = e.channel_id AND a.year = e.year AND a.month = e.month
WHERE coalesce(a.qty, 0) <> coalesce(e.qty, 0);

-- RC5
SELECT (SELECT count(*) FROM item_legacy_refs) AS actual,
       (SELECT count(*) FROM finish_goods) + (SELECT count(*) FROM raw_materials) - 1 AS expected;

-- RC6 (compare with the BF-P7 notices of the migration log)
SELECT (SELECT count(*) FROM stock_movements WHERE item_id IS NULL) AS stock_movements_null,
       (SELECT count(*) FROM stock_condition_documents WHERE item_id IS NULL) AS stock_condition_documents_null;

-- RC7 (expected: 0 rows)
SELECT conrelid::regclass AS child_table, conname FROM pg_constraint WHERE contype = 'f' AND NOT convalidated;
```

The migration test `item-master.migration.test.ts` also proves RC7 for the QC chain (QC rows match their PO item). The SQL above checks only that every FK is validated.

### C. Counts SQL

```sql
SELECT t.table_name,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', t.table_name), false, true, '')))[1]::text::bigint AS row_count
FROM information_schema.tables t
WHERE t.table_schema = 'public'
  AND t.table_name IN ('finish_goods', 'raw_materials', 'fg_stocks', 'rm_stocks', 'fg_issuances', 'rm_issuances')
ORDER BY t.table_name;
```

### D. Rehearsal-only SQL: simulate the pre-release app actions

Run on the local rehearsal database only. In production the business owner does both in the app (step 1).

```sql
BEGIN;
-- Pair A10M-GOR and A10M-HOL (the app sets raw_materials.paired_fg_id).
UPDATE raw_materials r
SET paired_fg_id = f.id
FROM finish_goods f
WHERE f.code = r.barcode
  AND r.barcode IN ('A10M-GOR', 'A10M-HOL')
  AND r.paired_fg_id IS NULL;

-- Move FG KA-0.4MM to Trash and keep its RM.
UPDATE finish_goods SET deleted_at = now() WHERE code = 'KA-0.4MM' AND deleted_at IS NULL;
COMMIT;
```

### E. Dry run commands

Only local databases. Never `db.prisma.io` or another remote database.

```bash
createdb -h 127.0.0.1 -U mikaeladityan flamboyan_item_master_rehearsal
pg_restore --no-owner -d postgresql://mikaeladityan@127.0.0.1:5432/flamboyan_item_master_rehearsal /tmp/item-master/prod-copy.dump
psql <rehearsal url> -f precheck.sql        # expect BF-P1 rows and KA-0.4MM live (the first run must stop the backfill)
psql <rehearsal url> -f counts.sql > counts-before.txt
(cd apps/api && env DATABASE_URL=<rehearsal url> bunx prisma migrate deploy)   # stops at BF-P1
psql <rehearsal url> -v ON_ERROR_STOP=1 -f sim.sql
(cd apps/api && env DATABASE_URL=<rehearsal url> bunx prisma migrate resolve --rolled-back 20261115030100_item_master_backfill)
psql <rehearsal url> -f precheck.sql
(cd apps/api && env DATABASE_URL=<rehearsal url> bunx prisma migrate deploy)
psql <rehearsal url> -f rc.sql
psql <rehearsal url> -f counts.sql > counts-after.txt
```

## Dry run record

AC17 asks for a dry run of this runbook on a copy of production, recorded in the plan ledger.

| Item | Result |
|---|---|
| Dry run on `flamboyan_item_master_rehearsal` (local), 2026-11-16 | Passed. Deploy 1 stopped at BF-P1 (A10M-GOR, A10M-HOL), as expected. After appendix D and `prisma migrate resolve --rolled-back 20261115030100_item_master_backfill`, deploy 2 applied all migrations in 2.1 s. |
| Reconciliation | RC1 91/91. RC2 FG 42/42, RM 75/75. RC3 0 mismatching keys, total 33,053,327. RC4 0 mismatching keys. RC5 117/117. RC6 0/0. RC7 0 unvalidated FKs, 32 item FKs. |
| Old tables | Counts equal before and after the release (K1). |
| Restore notes | `pg_restore` ignores 2 errors: the hosted `prisma_postgres` extension is not available locally. No data effect. |
| Step 4 note | A failed backfill stays marked as failed. Run `bunx prisma migrate resolve --rolled-back 20261115030100_item_master_backfill` before the next `migrate deploy`. |
