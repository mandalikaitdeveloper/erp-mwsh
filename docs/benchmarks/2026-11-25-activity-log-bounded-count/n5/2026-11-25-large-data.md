# Large-data benchmark: baseline (2026-11-25)

Phase 1 states no pass or fail. Every status cell says `baseline`. Thresholds follow after the baseline is read (BR7).

## Run profile

| Field | Value |
| --- | --- |
| Profile | `local-vps-profile` |
| Production VPS (reference) | 2 vCPU, 8 GB RAM, 80 GB SSD |
| shared_buffers | 1GB |
| effective_cache_size | 4GB |
| work_mem | 8MB |
| maintenance_work_mem | 256MB |
| max_worker_processes | 2 |
| max_parallel_workers | 2 |
| max_parallel_workers_per_gather | 1 |
| log_lock_waits | on |
| random_page_cost | 4 |

**Local run, optimistic.** This machine has more and faster CPU cores than the production VPS (2 vCPU, 8 GB RAM, 80 GB SSD), so real latency on the VPS is higher (BR13).

### Run facts, size 5,000,000 rows

| Field | Value |
| --- | --- |
| Hardware | Apple M4, 10 cores, 16 GB, darwin arm64, Bun 1.4.5 |
| PostgreSQL | PostgreSQL 18.4 (Homebrew) on aarch64-apple-darwin25.4.0, compiled by Apple clang version 21.0.0 (clang-2100.0.123.102), 64-bit |
| Target | localhost:5440/flamboyan_bench_test |
| Indexes | logging_activities: `logging_activities_activity_created_at_idx`, `logging_activities_created_at_idx`, `logging_activities_description_trgm_idx`, `logging_activities_email_activity_idx`, `logging_activities_email_trgm_idx`, `logging_activities_pkey`; stock_movements: `stock_movements_condition_document_id_idx`, `stock_movements_correction_of_id_idx`, `stock_movements_entity_type_entity_id_created_at_idx`, `stock_movements_entity_type_entity_id_idx`, `stock_movements_entity_type_entity_id_period_month_idx`, `stock_movements_idempotency_scope_idempotency_key_key`, `stock_movements_location_id_idx`, `stock_movements_pkey`, `stock_movements_posting_group_id_idx`; fg_stocks: `fg_stocks_fg_id_location_id_stock_condition_period_month_key`, `fg_stocks_location_id_idx`, `fg_stocks_period_month_fg_id_idx`, `fg_stocks_period_month_location_id_stock_condition_fg_id_idx`, `fg_stocks_pkey`, `fg_stocks_updated_at_idx` |
| Row counts | logging_activities: 5,000,000; stock_movements: 5,000,000; fg_stocks: 5,000,000 |
| Parents | 2,000 finish goods, 20 warehouses, 150 outlets, 200 accounts |
| Concurrency levels | 1, 10, 25 |
| Requests per level | 20 warm-up, 200 measured |
| Load generator | same Bun process as the API (app.request) |
| Request logging | Request logging: error |
| Fixture load time | 2.1 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 636.9 MB |
| Peak memory (PostgreSQL) | 6179.3 MB |
| Lock waits | 6 of 1,221 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-25T13:31:20.497Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

## Flow: Activity log list

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 0.6 | 0.9 | 1.1 | 0.0% | 0/3 samples, peak 0 | 0 | 307.8 | 135.1 | baseline |
| activity-log:page-1 | 10 | 200 | 0 | 1.5 | 3.9 | 4.5 | 0.0% | 0/1 samples, peak 0 | 0 | 307.3 | 256.4 | baseline |
| activity-log:page-1 | 25 | 200 | 0 | 3.9 | 8.2 | 8.6 | 0.0% | 0/1 samples, peak 0 | 0 | 323.9 | 256.5 | baseline |
| activity-log:page-500 | 1 | 200 | 0 | 1.8 | 2.0 | 2.4 | 0.0% | 0/7 samples, peak 0 | 0 | 307.9 | 136.0 | baseline |
| activity-log:page-500 | 10 | 200 | 0 | 4.1 | 6.2 | 7.1 | 0.0% | 0/2 samples, peak 0 | 0 | 308.6 | 257.6 | baseline |
| activity-log:page-500 | 25 | 200 | 0 | 10.8 | 13.5 | 14.1 | 0.0% | 0/2 samples, peak 0 | 0 | 309.0 | 257.7 | baseline |
| activity-log:search-description | 1 | 200 | 0 | 101.6 | 113.1 | 126.8 | 0.0% | 0/331 samples, peak 0 | 0 | 310.1 | 1765.1 | baseline |
| activity-log:search-description | 10 | 200 | 0 | 165.8 | 190.9 | 199.3 | 0.0% | 0/47 samples, peak 0 | 0 | 287.0 | 6175.2 | baseline |
| activity-log:search-description | 25 | 200 | 0 | 427.1 | 484.4 | 529.7 | 0.0% | 0/48 samples, peak 0 | 0 | 286.9 | 6179.3 | baseline |
| activity-log:search-email | 1 | 200 | 0 | 150.8 | 154.1 | 156.6 | 0.0% | 0/485 samples, peak 0 | 0 | 286.9 | 1221.9 | baseline |
| activity-log:search-email | 10 | 200 | 0 | 225.2 | 267.5 | 276.4 | 0.0% | 0/64 samples, peak 0 | 0 | 283.7 | 3881.4 | baseline |
| activity-log:search-email | 25 | 200 | 0 | 535.9 | 626.3 | 637.4 | 0.0% | 0/60 samples, peak 0 | 0 | 283.7 | 3887.7 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 5,000,000 | 20 | 10,223 | 71 | 0 | 3 | 34.3 | baseline |
| activity-log:page-500 | logging_activities: 5,000,000 | 20 | 20,203 | 2,296 | 0 | 3 | 23.1 | baseline |
| activity-log:search-description | logging_activities: 5,000,000 | 20 | 255,535 | 68,076 | 0 | 3 | 182.7 | baseline |
| activity-log:search-email | logging_activities: 5,000,000 | 20 | 50,765 | 46,622 | 0 | 3 | 289.3 | baseline |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 0.9 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 21 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:page-500`: 3 statements
  - 2.1 ms, 10,001 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 125.3 ms, 250,845 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 1.5 ms, 4,489 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 152.8 ms, 44,352 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 1.4 ms, 6,212 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

## Flow: Parallel stock posting

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 2.5 | 3.6 | 6.0 | 0.0% | 0/9 samples, peak 0 | 0 | 322.3 | 3898.8 | baseline |
| stock-write:hot-item | 10 | 200 | 0 | 11.9 | 15.4 | 16.1 | 0.0% | 3/4 samples, peak 8 | 0 | 304.9 | 3956.3 | baseline |
| stock-write:hot-item | 25 | 200 | 0 | 26.5 | 39.8 | 42.0 | 0.0% | 3/4 samples, peak 8 | 0 | 309.2 | 3968.6 | baseline |
| stock-write:distinct-items | 1 | 200 | 0 | 2.2 | 3.2 | 4.3 | 0.0% | 0/8 samples, peak 0 | 0 | 334.0 | 3986.4 | baseline |
| stock-write:distinct-items | 10 | 200 | 0 | 7.0 | 10.6 | 12.2 | 0.0% | 0/3 samples, peak 0 | 0 | 315.6 | 4028.7 | baseline |
| stock-write:distinct-items | 25 | 200 | 0 | 17.1 | 24.0 | 26.0 | 0.0% | 0/3 samples, peak 0 | 0 | 315.3 | 4056.0 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 205 | 0 | 14 | n/a — write flow, no cold run | baseline |
| stock-write:distinct-items | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 131 | 0 | 14 | n/a — write flow, no cold run | baseline |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
- `stock-write:distinct-items`: 14 statements
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`

## Flow: FG stock list and summary

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.3 | 8.3 | 9.2 | 0.0% | 0/21 samples, peak 0 | 0 | 484.4 | 180.7 | baseline |
| fg-stock:list-page-1 | 10 | 200 | 0 | 61.4 | 77.0 | 87.7 | 0.0% | 0/12 samples, peak 0 | 0 | 636.9 | 309.8 | baseline |
| fg-stock:list-page-1 | 25 | 200 | 0 | 163.9 | 185.1 | 194.4 | 0.0% | 0/10 samples, peak 0 | 0 | 401.4 | 309.6 | baseline |
| fg-stock:list-last | 1 | 200 | 0 | 6.2 | 8.5 | 9.7 | 0.0% | 0/21 samples, peak 0 | 0 | 302.5 | 165.0 | baseline |
| fg-stock:list-last | 10 | 200 | 0 | 63.1 | 80.4 | 85.5 | 0.0% | 0/13 samples, peak 0 | 0 | 303.4 | 295.5 | baseline |
| fg-stock:list-last | 25 | 200 | 0 | 165.0 | 188.1 | 194.4 | 0.0% | 0/12 samples, peak 0 | 0 | 301.1 | 295.9 | baseline |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 2.8 | 4.4 | 4.7 | 0.0% | 0/10 samples, peak 0 | 0 | 296.6 | 144.7 | baseline |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 25.2 | 35.2 | 39.2 | 0.0% | 0/7 samples, peak 0 | 0 | 298.3 | 286.8 | baseline |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 60.1 | 73.8 | 77.8 | 0.0% | 0/6 samples, peak 0 | 0 | 299.1 | 287.6 | baseline |
| fg-stock:summary-last | 1 | 200 | 0 | 2.9 | 4.5 | 4.9 | 0.0% | 0/11 samples, peak 0 | 0 | 295.6 | 145.7 | baseline |
| fg-stock:summary-last | 10 | 200 | 0 | 24.2 | 32.3 | 36.4 | 0.0% | 0/6 samples, peak 0 | 0 | 297.0 | 290.3 | baseline |
| fg-stock:summary-last | 25 | 200 | 0 | 62.5 | 71.4 | 74.0 | 0.0% | 0/6 samples, peak 0 | 0 | 297.0 | 291.4 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 5,000,000 | 20 | 9,192 | 6,862 | 0 | 7 | 49.1 | baseline |
| fg-stock:list-last | fg_stocks: 5,000,000 | 20 | 11,172 | 6,867 | 0 | 7 | 40.1 | baseline |
| fg-stock:summary-page-1 | fg_stocks: 5,000,000 | 20 | 9,021 | 6,851 | 0 | 5 | 36.9 | baseline |
| fg-stock:summary-last | fg_stocks: 5,000,000 | 20 | 11,001 | 6,860 | 0 | 5 | 33.9 | baseline |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 1.2 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE ("public"."outlets"."id" IN ($1,$2,$3,$4,$5,$`
- `fg-stock:list-last`: 7 statements
  - 1.0 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
- `fg-stock:summary-page-1`: 5 statements
  - 0.9 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `fg-stock:summary-last`: 5 statements
  - 0.9 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`

## Flow: Idempotency replay lookup

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.3 | 0.5 | 0.6 | 0.0% | 0/2 samples, peak 0 | 0 | 296.8 | 300.8 | baseline |
| idempotency-replay:replay | 10 | 200 | 0 | 1.3 | 1.7 | 2.0 | 0.0% | 0/1 samples, peak 0 | 0 | 296.8 | 305.9 | baseline |
| idempotency-replay:replay | 25 | 200 | 0 | 3.3 | 4.0 | 4.3 | 0.0% | 0/1 samples, peak 0 | 0 | 295.8 | 306.1 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 5,000,000 | 1 | 354 | 21 | 0 | 5 | n/a — write flow, no cold run | baseline |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code" FROM "public"."finish_goods" WHERE ("public"."finish_goods"."id" = $1 AND 1=1) LIMIT $2 OFFS`

## Integrity and boundary checks

| Size | Check | What it proves | Result | Detail |
| --- | --- | --- | --- | --- |
| 5,000,000 | AC6-window | Page 500 at take=20 returns 200 and page 501 returns 422 | ok | page 500: 200, page 501: 422 |
| 5,000,000 | AC7-hot-balance | 20 parallel postings on one item: balance = start + posted | ok | start 1367, posted 20, end 1387, errors 0 |
| 5,000,000 | AC7b-unique-keys | Parallel postings with their own keys create one movement each | ok | postings 20, new movements 20 |
| 5,000,000 | AC7-hot-balance-case | Hot item balance = start + posted quantities (qty 1 each) | ok | start 1387, posted 660, end 2047 |
| 5,000,000 | AC7b-keys-stock-write:hot-item | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 5,000,000 | AC7b-keys-stock-write:distinct-items | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 5,000,000 | AC6b-list-values | FG stock list, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 5,000,000 | AC6b-summary-values | FG stock summary, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 5,000,000 | replay-first-result | The replay returns the first result and only the setup posting created a movement | ok | status 200, first movement 1000004035, replay movement 1000004035, new movements 1 |
| 5,000,000 | AB3-no-negative | No balance written by this run is negative | ok | 0 negative balances |

## Bottleneck candidates

A case is a candidate when its plan has a Seq Scan on a table of 1,000,000 rows or more, or when a read case processes more than 100 times the rows it returns (BR8). The ratio skips write cases and the auth statements (plans that touch only accounts or refresh_tokens). The Seq Scan trigger covers every case. The list is input for a decision: no GitHub issue exists until the user approves a candidate.

### Candidates at 5,000,000 rows

- `activity-log:page-1` (Activity log, page 1): processed 10,022 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 20,002 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): processed 255,334 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 50,564 rows for 20 returned (limit 2,000)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 8,991 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 10,971 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 8,820 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 10,800 rows for 20 returned (limit 2,000)
