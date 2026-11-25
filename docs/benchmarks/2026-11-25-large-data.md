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

### Run facts, size 1,000,000 rows

| Field | Value |
| --- | --- |
| Hardware | Apple M4, 10 cores, 16 GB, darwin arm64, Bun 1.4.5 |
| PostgreSQL | PostgreSQL 18.4 (Homebrew) on aarch64-apple-darwin25.4.0, compiled by Apple clang version 21.0.0 (clang-2100.0.123.102), 64-bit |
| Target | localhost:5440/flamboyan_bench_test |
| Indexes | logging_activities: `logging_activities_activity_created_at_idx`, `logging_activities_created_at_idx`, `logging_activities_email_activity_idx`, `logging_activities_pkey`; stock_movements: `stock_movements_condition_document_id_idx`, `stock_movements_correction_of_id_idx`, `stock_movements_entity_type_entity_id_created_at_idx`, `stock_movements_entity_type_entity_id_idx`, `stock_movements_entity_type_entity_id_period_month_idx`, `stock_movements_idempotency_scope_idempotency_key_key`, `stock_movements_location_id_idx`, `stock_movements_pkey`, `stock_movements_posting_group_id_idx`; fg_stocks: `fg_stocks_fg_id_location_id_stock_condition_period_month_key`, `fg_stocks_location_id_idx`, `fg_stocks_period_month_fg_id_idx`, `fg_stocks_period_month_location_id_stock_condition_fg_id_idx`, `fg_stocks_pkey`, `fg_stocks_updated_at_idx` |
| Row counts | logging_activities: 1,000,000; stock_movements: 1,000,000; fg_stocks: 1,000,000 |
| Parents | 2,000 finish goods, 20 warehouses, 150 outlets, 200 accounts |
| Concurrency levels | 1, 10, 25 |
| Requests per level | 20 warm-up, 200 measured |
| Load generator | same Bun process as the API (app.request) |
| Request logging | Request logging: error |
| Fixture load time | 47.7 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 578.6 MB |
| Peak memory (PostgreSQL) | 1430.8 MB |
| Lock waits | 6 of 1,807 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-25T09:36:26.445Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

### Run facts, size 5,000,000 rows

| Field | Value |
| --- | --- |
| Hardware | Apple M4, 10 cores, 16 GB, darwin arm64, Bun 1.4.5 |
| PostgreSQL | PostgreSQL 18.4 (Homebrew) on aarch64-apple-darwin25.4.0, compiled by Apple clang version 21.0.0 (clang-2100.0.123.102), 64-bit |
| Target | localhost:5440/flamboyan_bench_test |
| Indexes | logging_activities: `logging_activities_activity_created_at_idx`, `logging_activities_created_at_idx`, `logging_activities_email_activity_idx`, `logging_activities_pkey`; stock_movements: `stock_movements_condition_document_id_idx`, `stock_movements_correction_of_id_idx`, `stock_movements_entity_type_entity_id_created_at_idx`, `stock_movements_entity_type_entity_id_idx`, `stock_movements_entity_type_entity_id_period_month_idx`, `stock_movements_idempotency_scope_idempotency_key_key`, `stock_movements_location_id_idx`, `stock_movements_pkey`, `stock_movements_posting_group_id_idx`; fg_stocks: `fg_stocks_fg_id_location_id_stock_condition_period_month_key`, `fg_stocks_location_id_idx`, `fg_stocks_period_month_fg_id_idx`, `fg_stocks_period_month_location_id_stock_condition_fg_id_idx`, `fg_stocks_pkey`, `fg_stocks_updated_at_idx` |
| Row counts | logging_activities: 5,000,000; stock_movements: 5,000,000; fg_stocks: 5,000,000 |
| Parents | 2,000 finish goods, 20 warehouses, 150 outlets, 200 accounts |
| Concurrency levels | 1, 10, 25 |
| Requests per level | 20 warm-up, 200 measured |
| Load generator | same Bun process as the API (app.request) |
| Request logging | Request logging: error |
| Fixture load time | 213.6 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 569.2 MB |
| Peak memory (PostgreSQL) | 6054.2 MB |
| Lock waits | 15 of 8,381 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-25T09:42:17.261Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

## Flow: Activity log list

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 25.9 | 29.7 | 35.5 | 0.0% | 0/89 samples, peak 0 | 0 | 309.5 | 168.1 | baseline |
| activity-log:page-1 | 10 | 200 | 0 | 48.9 | 59.4 | 63.6 | 0.0% | 0/15 samples, peak 0 | 0 | 320.9 | 335.8 | baseline |
| activity-log:page-1 | 25 | 200 | 0 | 121.2 | 147.9 | 155.0 | 0.0% | 0/15 samples, peak 0 | 0 | 269.6 | 336.0 | baseline |
| activity-log:page-500 | 1 | 200 | 0 | 25.7 | 26.7 | 33.8 | 0.0% | 0/87 samples, peak 0 | 0 | 281.8 | 154.8 | baseline |
| activity-log:page-500 | 10 | 200 | 0 | 50.4 | 60.1 | 63.8 | 0.0% | 0/16 samples, peak 0 | 0 | 270.9 | 333.8 | baseline |
| activity-log:page-500 | 25 | 200 | 0 | 123.9 | 140.8 | 145.1 | 0.0% | 0/15 samples, peak 0 | 0 | 271.4 | 333.9 | baseline |
| activity-log:search-description | 1 | 200 | 0 | 205.0 | 220.2 | 237.5 | 0.0% | 0/684 samples, peak 0 | 0 | 271.9 | 467.7 | baseline |
| activity-log:search-description | 10 | 200 | 0 | 298.3 | 326.1 | 370.5 | 0.0% | 0/85 samples, peak 0 | 0 | 257.2 | 1430.5 | baseline |
| activity-log:search-description | 25 | 200 | 0 | 763.5 | 930.1 | 952.4 | 0.0% | 0/89 samples, peak 0 | 0 | 258.4 | 1430.8 | baseline |
| activity-log:search-email | 1 | 200 | 0 | 103.9 | 111.2 | 115.1 | 0.0% | 0/346 samples, peak 0 | 0 | 257.4 | 178.4 | baseline |
| activity-log:search-email | 10 | 200 | 0 | 377.2 | 472.8 | 532.2 | 0.0% | 0/99 samples, peak 0 | 0 | 256.6 | 364.3 | baseline |
| activity-log:search-email | 25 | 200 | 0 | 753.1 | 957.3 | 971.6 | 0.0% | 0/91 samples, peak 0 | 0 | 256.7 | 364.7 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 1,000,000 | 20 | 1,001,562 | 1,034 | 0 | 3 | 71.8 | baseline |
| activity-log:page-500 | logging_activities: 1,000,000 | 20 | 1,011,542 | 1,880 | 0 | 3 | 72.9 | baseline |
| activity-log:search-description | logging_activities: 1,000,000 | 20 | 1,003,337 | 14,067 | 0 | 3 | 283.3 | baseline |
| activity-log:search-email | logging_activities: 1,000,000 | 20 | 1,005,039 | 1,749 | 0 | 3 | 112.2 | baseline |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 47.2 ms, 1,001,341 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 OFFSET $1) AS "sub"`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 20 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
- `activity-log:page-500`: 3 statements
  - 46.2 ms, 1,001,341 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 OFFSET $1) AS "sub"`
  - 1.2 ms, 10,000 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 213.3 ms, 1,001,341 processed, Aggregate > Seq Scan, Seq Scan on logging_activities: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 0.6 ms, 1,795 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 103.4 ms, 1,001,340 processed, Aggregate > Gather > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 0.8 ms, 3,498 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 128.4 | 166.6 | 188.5 | 0.0% | 0/441 samples, peak 0 | 0 | 319.0 | 226.7 | baseline |
| activity-log:page-1 | 10 | 200 | 0 | 246.1 | 286.1 | 321.4 | 0.0% | 0/71 samples, peak 0 | 0 | 299.5 | 621.8 | baseline |
| activity-log:page-1 | 25 | 200 | 0 | 638.7 | 729.9 | 765.4 | 0.0% | 0/74 samples, peak 0 | 0 | 299.7 | 622.7 | baseline |
| activity-log:page-500 | 1 | 200 | 0 | 131.3 | 164.3 | 186.8 | 0.0% | 0/439 samples, peak 0 | 0 | 309.8 | 213.5 | baseline |
| activity-log:page-500 | 10 | 200 | 0 | 250.6 | 300.5 | 339.0 | 0.0% | 0/72 samples, peak 0 | 0 | 304.9 | 573.8 | baseline |
| activity-log:page-500 | 25 | 200 | 0 | 624.6 | 745.8 | 780.4 | 0.0% | 0/72 samples, peak 0 | 0 | 303.7 | 574.7 | baseline |
| activity-log:search-description | 1 | 200 | 0 | 1039.3 | 1125.0 | 1194.3 | 0.0% | 0/3402 samples, peak 0 | 0 | 330.3 | 1624.8 | baseline |
| activity-log:search-description | 10 | 200 | 0 | 1758.0 | 2138.6 | 2441.0 | 0.0% | 0/527 samples, peak 0 | 0 | 312.3 | 6054.2 | baseline |
| activity-log:search-description | 25 | 200 | 0 | 3713.4 | 5316.2 | 5412.5 | 0.0% | 0/451 samples, peak 0 | 0 | 312.3 | 5432.6 | baseline |
| activity-log:search-email | 1 | 200 | 0 | 542.0 | 684.9 | 745.6 | 0.0% | 0/1674 samples, peak 0 | 0 | 334.9 | 212.4 | baseline |
| activity-log:search-email | 10 | 200 | 0 | 1754.1 | 1852.8 | 1881.0 | 0.0% | 0/458 samples, peak 0 | 0 | 306.9 | 596.3 | baseline |
| activity-log:search-email | 25 | 200 | 0 | 3709.7 | 4984.1 | 5084.9 | 0.0% | 0/456 samples, peak 0 | 0 | 306.2 | 596.5 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 5,000,000 | 20 | 5,002,906 | 8,195 | 0 | 3 | 183.3 | baseline |
| activity-log:page-500 | logging_activities: 5,000,000 | 20 | 5,012,886 | 9,730 | 0 | 3 | 184.8 | baseline |
| activity-log:search-description | logging_activities: 5,000,000 | 20 | 5,006,025 | 1,863 | 66,278 | 3 | 1096.7 | baseline |
| activity-log:search-email | logging_activities: 5,000,000 | 20 | 5,007,727 | 10,130 | 0 | 3 | 605.3 | baseline |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 244.0 ms, 5,002,685 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 OFFSET $1) AS "sub"`
  - 0.0 ms, 20 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:page-500`: 3 statements
  - 240.4 ms, 5,002,685 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 OFFSET $1) AS "sub"`
  - 1.3 ms, 10,000 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 1078.2 ms, 5,002,685 processed, Aggregate > Seq Scan, Seq Scan on logging_activities: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 1.3 ms, 3,139 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 517.5 ms, 5,002,684 processed, Aggregate > Gather > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 1.1 ms, 4,842 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

## Flow: Parallel stock posting

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 2.3 | 3.0 | 4.3 | 0.0% | 0/8 samples, peak 0 | 0 | 296.8 | 354.2 | baseline |
| stock-write:hot-item | 10 | 200 | 0 | 11.3 | 13.4 | 14.9 | 0.0% | 3/4 samples, peak 8 | 0 | 278.6 | 405.2 | baseline |
| stock-write:hot-item | 25 | 200 | 0 | 28.0 | 37.4 | 45.8 | 0.0% | 3/4 samples, peak 8 | 0 | 277.9 | 411.6 | baseline |
| stock-write:distinct-items | 1 | 200 | 0 | 1.7 | 2.6 | 4.1 | 0.0% | 0/6 samples, peak 0 | 0 | 276.6 | 425.2 | baseline |
| stock-write:distinct-items | 10 | 200 | 0 | 6.8 | 10.0 | 11.3 | 0.0% | 0/3 samples, peak 0 | 0 | 277.8 | 455.8 | baseline |
| stock-write:distinct-items | 25 | 200 | 0 | 16.4 | 22.4 | 25.2 | 0.0% | 0/3 samples, peak 0 | 0 | 278.6 | 474.5 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 359 | 179 | 0 | 14 | n/a — write flow, no cold run | baseline |
| stock-write:distinct-items | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 359 | 104 | 0 | 14 | n/a — write flow, no cold run | baseline |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.2 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
- `stock-write:distinct-items`: 14 statements
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 2 processed, LockRows > Index Scan: `SELECT id, fg_id AS entity_id, location_id, stock_condition, period_month, qty FROM fg_stocks WHERE (fg_id, location_id, stock_condition) IN (($1, $2, $3::"Stoc`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 5.0 | 9.6 | 13.6 | 0.0% | 0/17 samples, peak 0 | 0 | 334.4 | 562.8 | baseline |
| stock-write:hot-item | 10 | 200 | 0 | 26.5 | 36.2 | 41.6 | 0.0% | 8/9 samples, peak 9 | 0 | 333.6 | 622.6 | baseline |
| stock-write:hot-item | 25 | 200 | 0 | 56.5 | 84.0 | 86.5 | 0.0% | 7/8 samples, peak 9 | 0 | 322.3 | 631.1 | baseline |
| stock-write:distinct-items | 1 | 200 | 0 | 4.9 | 7.6 | 8.6 | 0.0% | 0/16 samples, peak 0 | 0 | 322.8 | 653.1 | baseline |
| stock-write:distinct-items | 10 | 200 | 0 | 12.0 | 31.1 | 34.3 | 0.0% | 0/5 samples, peak 0 | 0 | 328.5 | 691.3 | baseline |
| stock-write:distinct-items | 25 | 200 | 0 | 35.3 | 75.7 | 81.6 | 0.0% | 0/5 samples, peak 0 | 0 | 331.0 | 710.6 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 201 | 0 | 14 | n/a — write flow, no cold run | baseline |
| stock-write:distinct-items | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 126 | 0 | 14 | n/a — write flow, no cold run | baseline |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
- `stock-write:distinct-items`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 8 processed, LockRows > Index Scan: `SELECT id, fg_id AS entity_id, location_id, stock_condition, period_month, qty FROM fg_stocks WHERE (fg_id, location_id, stock_condition) IN (($1, $2, $3::"Stoc`

## Flow: FG stock list and summary

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.6 | 8.9 | 9.5 | 0.0% | 0/22 samples, peak 0 | 0 | 387.0 | 186.3 | baseline |
| fg-stock:list-page-1 | 10 | 200 | 0 | 64.9 | 84.4 | 91.2 | 0.0% | 0/13 samples, peak 0 | 0 | 578.6 | 315.0 | baseline |
| fg-stock:list-page-1 | 25 | 200 | 0 | 168.5 | 192.8 | 198.1 | 0.0% | 0/11 samples, peak 0 | 0 | 370.3 | 314.8 | baseline |
| fg-stock:list-last | 1 | 200 | 0 | 7.3 | 9.4 | 11.1 | 0.0% | 0/24 samples, peak 0 | 0 | 307.9 | 171.6 | baseline |
| fg-stock:list-last | 10 | 200 | 0 | 68.6 | 84.1 | 94.6 | 0.0% | 0/14 samples, peak 0 | 0 | 301.6 | 302.6 | baseline |
| fg-stock:list-last | 25 | 200 | 0 | 170.7 | 189.9 | 199.8 | 0.0% | 0/11 samples, peak 0 | 0 | 341.4 | 302.3 | baseline |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 3.2 | 4.8 | 5.1 | 0.0% | 0/11 samples, peak 0 | 0 | 291.9 | 149.9 | baseline |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 28.4 | 39.3 | 46.2 | 0.0% | 0/7 samples, peak 0 | 0 | 291.5 | 292.0 | baseline |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 64.9 | 76.9 | 83.4 | 0.0% | 0/6 samples, peak 0 | 0 | 289.1 | 293.6 | baseline |
| fg-stock:summary-last | 1 | 200 | 0 | 3.0 | 4.7 | 5.0 | 0.0% | 0/11 samples, peak 0 | 0 | 269.0 | 151.4 | baseline |
| fg-stock:summary-last | 10 | 200 | 0 | 25.1 | 34.8 | 38.4 | 0.0% | 0/7 samples, peak 0 | 0 | 269.1 | 296.2 | baseline |
| fg-stock:summary-last | 25 | 200 | 0 | 63.1 | 77.5 | 81.4 | 0.0% | 0/7 samples, peak 0 | 0 | 288.4 | 297.4 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 1,000,000 | 20 | 9,192 | 440 | 0 | 7 | 62.5 | baseline |
| fg-stock:list-last | fg_stocks: 1,000,000 | 20 | 11,172 | 469 | 0 | 7 | 48.0 | baseline |
| fg-stock:summary-page-1 | fg_stocks: 1,000,000 | 20 | 9,021 | 429 | 0 | 5 | 38.1 | baseline |
| fg-stock:summary-last | fg_stocks: 1,000,000 | 20 | 11,001 | 462 | 0 | 5 | 39.7 | baseline |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 0.9 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE ("public"."outlets"."id" IN ($1,$2,$3,$4,$5,$`
- `fg-stock:list-last`: 7 statements
  - 0.7 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
- `fg-stock:summary-page-1`: 5 statements
  - 0.6 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `fg-stock:summary-last`: 5 statements
  - 0.6 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 8.0 | 10.9 | 13.0 | 0.0% | 0/26 samples, peak 0 | 0 | 466.5 | 181.1 | baseline |
| fg-stock:list-page-1 | 10 | 200 | 0 | 76.9 | 126.2 | 145.1 | 0.0% | 0/15 samples, peak 0 | 0 | 569.2 | 309.6 | baseline |
| fg-stock:list-page-1 | 25 | 200 | 0 | 208.7 | 289.2 | 302.6 | 0.0% | 0/14 samples, peak 0 | 0 | 437.2 | 309.7 | baseline |
| fg-stock:list-last | 1 | 200 | 0 | 9.0 | 13.8 | 16.9 | 0.0% | 0/29 samples, peak 0 | 0 | 330.1 | 165.4 | baseline |
| fg-stock:list-last | 10 | 200 | 0 | 81.4 | 108.0 | 120.8 | 0.0% | 0/15 samples, peak 0 | 0 | 372.3 | 295.8 | baseline |
| fg-stock:list-last | 25 | 200 | 0 | 209.0 | 271.2 | 277.3 | 0.0% | 0/15 samples, peak 0 | 0 | 344.7 | 296.0 | baseline |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 4.9 | 10.0 | 15.7 | 0.0% | 0/17 samples, peak 0 | 0 | 325.6 | 145.5 | baseline |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 39.4 | 55.8 | 73.4 | 0.0% | 0/9 samples, peak 0 | 0 | 322.7 | 286.8 | baseline |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 87.3 | 141.4 | 153.0 | 0.0% | 0/9 samples, peak 0 | 0 | 322.6 | 288.3 | baseline |
| fg-stock:summary-last | 1 | 200 | 0 | 4.3 | 8.0 | 9.4 | 0.0% | 0/15 samples, peak 0 | 0 | 327.2 | 146.4 | baseline |
| fg-stock:summary-last | 10 | 200 | 0 | 31.2 | 48.1 | 54.7 | 0.0% | 0/8 samples, peak 0 | 0 | 322.0 | 290.2 | baseline |
| fg-stock:summary-last | 25 | 200 | 0 | 71.4 | 87.8 | 93.3 | 0.0% | 0/7 samples, peak 0 | 0 | 377.6 | 291.6 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 5,000,000 | 20 | 9,192 | 6,862 | 0 | 7 | 88.8 | baseline |
| fg-stock:list-last | fg_stocks: 5,000,000 | 20 | 11,172 | 6,867 | 0 | 7 | 35.3 | baseline |
| fg-stock:summary-page-1 | fg_stocks: 5,000,000 | 20 | 9,021 | 6,851 | 0 | 5 | 42.2 | baseline |
| fg-stock:summary-last | fg_stocks: 5,000,000 | 20 | 11,001 | 6,860 | 0 | 5 | 23.5 | baseline |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 1.5 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE ("public"."outlets"."id" IN ($1,$2,$3,$4,$5,$`
- `fg-stock:list-last`: 7 statements
  - 1.4 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
- `fg-stock:summary-page-1`: 5 statements
  - 1.4 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `fg-stock:summary-last`: 5 statements
  - 1.3 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`

## Flow: Idempotency replay lookup

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.4 | 0.5 | 0.8 | 0.0% | 0/2 samples, peak 0 | 0 | 282.3 | 305.1 | baseline |
| idempotency-replay:replay | 10 | 200 | 0 | 1.4 | 2.5 | 4.6 | 0.0% | 0/1 samples, peak 0 | 0 | 272.9 | 310.5 | baseline |
| idempotency-replay:replay | 25 | 200 | 0 | 3.8 | 6.5 | 6.8 | 0.0% | 0/1 samples, peak 0 | 0 | 273.0 | 310.6 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 1,000,000 | 1 | 354 | 21 | 0 | 5 | n/a — write flow, no cold run | baseline |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 150 processed, Limit > Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code" FROM "public"."outlets" WHERE ("public"."outlets"."id" = $1 AND 1=1) LIMIT $2 OFFSET $3`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.7 | 1.6 | 5.0 | 0.0% | 0/3 samples, peak 0 | 0 | 374.9 | 316.2 | baseline |
| idempotency-replay:replay | 10 | 200 | 0 | 1.7 | 3.2 | 3.6 | 0.0% | 0/1 samples, peak 0 | 0 | 368.9 | 320.8 | baseline |
| idempotency-replay:replay | 25 | 200 | 0 | 5.1 | 9.2 | 10.7 | 0.0% | 0/1 samples, peak 0 | 0 | 352.7 | 321.0 | baseline |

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
| 1,000,000 | AC6-window | Page 500 at take=20 returns 200 and page 501 returns 422 | ok | page 500: 200, page 501: 422 |
| 1,000,000 | AC7-hot-balance | 20 parallel postings on one item: balance = start + posted | ok | start 1, posted 20, end 21, errors 0 |
| 1,000,000 | AC7b-unique-keys | Parallel postings with their own keys create one movement each | ok | postings 20, new movements 20 |
| 1,000,000 | AC7-hot-balance-case | Hot item balance = start + posted quantities (qty 1 each) | ok | start 21, posted 660, end 681 |
| 1,000,000 | AC7b-keys-stock-write:hot-item | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 1,000,000 | AC7b-keys-stock-write:distinct-items | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 1,000,000 | AC6b-list-values | FG stock list, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 1,000,000 | AC6b-summary-values | FG stock summary, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 1,000,000 | replay-first-result | The replay returns the first result and only the setup posting created a movement | ok | status 200, first movement 1000001341, replay movement 1000001341, new movements 1 |
| 1,000,000 | AB3-no-negative | No balance written by this run is negative | ok | 0 negative balances |
| 5,000,000 | AC6-window | Page 500 at take=20 returns 200 and page 501 returns 422 | ok | page 500: 200, page 501: 422 |
| 5,000,000 | AC7-hot-balance | 20 parallel postings on one item: balance = start + posted | ok | start 684, posted 20, end 704, errors 0 |
| 5,000,000 | AC7b-unique-keys | Parallel postings with their own keys create one movement each | ok | postings 20, new movements 20 |
| 5,000,000 | AC7-hot-balance-case | Hot item balance = start + posted quantities (qty 1 each) | ok | start 704, posted 660, end 1364 |
| 5,000,000 | AC7b-keys-stock-write:hot-item | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 5,000,000 | AC7b-keys-stock-write:distinct-items | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 5,000,000 | AC6b-list-values | FG stock list, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 5,000,000 | AC6b-summary-values | FG stock summary, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 5,000,000 | replay-first-result | The replay returns the first result and only the setup posting created a movement | ok | status 200, first movement 1000002688, replay movement 1000002688, new movements 1 |
| 5,000,000 | AB3-no-negative | No balance written by this run is negative | ok | 0 negative balances |

## Bottleneck candidates

A case is a candidate when its plan has a Seq Scan on a table of 1,000,000 rows or more, or when it processes more than 100 times the rows it returns (BR8). The list is input for a decision: no GitHub issue exists until the user approves a candidate.

### Candidates at 1,000,000 rows

- `activity-log:page-1` (Activity log, page 1): processed 1,001,562 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 1,011,542 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): Seq Scan on logging_activities (1,000,000 rows, 1,001,341 processed); processed 1,003,337 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 1,005,039 rows for 20 returned (limit 2,000)
- `stock-write:hot-item` (Stock posting, parallel on one hot item): processed 359 rows for 1 returned (limit 100)
- `stock-write:distinct-items` (Stock posting, distinct items): processed 359 rows for 1 returned (limit 100)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 9,192 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 11,172 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 9,021 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 11,001 rows for 20 returned (limit 2,000)
- `idempotency-replay:replay` (Idempotency replay lookup): processed 354 rows for 1 returned (limit 100)

### Candidates at 5,000,000 rows

- `activity-log:page-1` (Activity log, page 1): processed 5,002,906 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 5,012,886 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): Seq Scan on logging_activities (5,000,000 rows, 5,002,685 processed); processed 5,006,025 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 5,007,727 rows for 20 returned (limit 2,000)
- `stock-write:hot-item` (Stock posting, parallel on one hot item): processed 365 rows for 1 returned (limit 100)
- `stock-write:distinct-items` (Stock posting, distinct items): processed 365 rows for 1 returned (limit 100)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 9,192 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 11,172 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 9,021 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 11,001 rows for 20 returned (limit 2,000)
- `idempotency-replay:replay` (Idempotency replay lookup): processed 354 rows for 1 returned (limit 100)

## Run-to-run variance (added by the orchestrator)

The tables above come from run r4. This section compares r4 with two earlier runs of the same harness on the same instance, so that a reader can see how much one run moves. It is a hand-written addition to the generated report; the numbers are copied from the raw JSON of each run.

- r2: commit `8600bed99`, 1M with `--reset`, then 5M. The 1M part ran while Spotlight indexed the new data directory (`mdworker` at about 157% CPU, seen during the next run), so its size-independent cases (stock write, FG stock, replay) are 4–7× slower than in r3 and r4. Do not use r2 1M for those cases.
- r3: same commit, 5M re-measure, then 1M with `--reset`, both with `--no-explain`, report kept outside the repo.
- r4 (this report): same commit, data directory moved to `~/pg-bench.noindex` so Spotlight skips it, start gated on Spotlight CPU under 20% for 30 s, 1M with `--reset`, then 5M.
- Run r1 (before the `VACUUM (ANALYZE)` fix `98c87deb9`) is not shown: autovacuum overlapped its measurements.

Reading rule: with one run per size, treat a difference under about 2× between two cases or two sizes as noise. Agree thresholds from several runs, not from one.

### Concurrency 1, p50 ms

| Case | r2 1M | r3 1M | r4 1M | r2 5M | r3 5M | r4 5M |
| --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 26.8 | 27.1 | 25.9 | 129.8 | 212.0 | 128.4 |
| activity-log:page-500 | 26.0 | 26.1 | 25.7 | 134.9 | 238.9 | 131.3 |
| activity-log:search-description | 201.7 | 201.0 | 205.0 | 1058.7 | 1014.2 | 1039.3 |
| activity-log:search-email | 106.5 | 105.5 | 103.9 | 503.3 | 503.4 | 542.0 |
| stock-write:hot-item | 11.1 | 2.5 | 2.3 | 2.0 | 2.4 | 5.0 |
| stock-write:distinct-items | 10.8 | 1.8 | 1.7 | 2.3 | 2.1 | 4.9 |
| fg-stock:list-page-1 | 25.3 | 6.8 | 6.6 | 6.4 | 6.6 | 8.0 |
| fg-stock:list-last | 29.5 | 7.0 | 7.3 | 6.5 | 6.8 | 9.0 |
| fg-stock:summary-page-1 | 10.8 | 2.9 | 3.2 | 3.0 | 2.9 | 4.9 |
| fg-stock:summary-last | 14.5 | 3.4 | 3.0 | 2.9 | 2.9 | 4.3 |
| idempotency-replay:replay | 2.8 | 0.4 | 0.4 | 0.3 | 0.3 | 0.7 |

### Concurrency 25, p95 ms

| Case | r2 1M | r3 1M | r4 1M | r2 5M | r3 5M | r4 5M |
| --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 156.3 | 156.7 | 147.9 | 761.6 | 1645.0 | 729.9 |
| activity-log:page-500 | 148.4 | 154.2 | 140.8 | 833.1 | 1774.3 | 745.8 |
| activity-log:search-description | 915.4 | 853.4 | 930.1 | 4469.5 | 4434.5 | 5316.2 |
| activity-log:search-email | 2241.7 | 971.7 | 957.3 | 5107.3 | 5090.9 | 4984.1 |
| stock-write:hot-item | 288.0 | 64.6 | 37.4 | 37.7 | 39.4 | 84.0 |
| stock-write:distinct-items | 225.0 | 24.7 | 22.4 | 23.9 | 25.3 | 75.7 |
| fg-stock:list-page-1 | 708.0 | 191.2 | 192.8 | 179.0 | 194.9 | 289.2 |
| fg-stock:list-last | 1148.6 | 184.3 | 189.9 | 243.6 | 181.4 | 271.2 |
| fg-stock:summary-page-1 | 485.9 | 81.7 | 76.9 | 73.7 | 85.0 | 141.4 |
| fg-stock:summary-last | 481.5 | 75.3 | 77.5 | 79.6 | 79.1 | 87.8 |
| idempotency-replay:replay | 136.0 | 7.1 | 6.5 | 4.7 | 4.1 | 9.2 |
