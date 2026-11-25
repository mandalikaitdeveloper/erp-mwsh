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
| Indexes | logging_activities: `logging_activities_activity_created_at_idx`, `logging_activities_created_at_idx`, `logging_activities_description_trgm_idx`, `logging_activities_email_activity_idx`, `logging_activities_email_trgm_idx`, `logging_activities_pkey`; stock_movements: `stock_movements_condition_document_id_idx`, `stock_movements_correction_of_id_idx`, `stock_movements_entity_type_entity_id_created_at_idx`, `stock_movements_entity_type_entity_id_idx`, `stock_movements_entity_type_entity_id_period_month_idx`, `stock_movements_idempotency_scope_idempotency_key_key`, `stock_movements_location_id_idx`, `stock_movements_pkey`, `stock_movements_posting_group_id_idx`; fg_stocks: `fg_stocks_fg_id_location_id_stock_condition_period_month_key`, `fg_stocks_location_id_idx`, `fg_stocks_period_month_fg_id_idx`, `fg_stocks_period_month_location_id_stock_condition_fg_id_idx`, `fg_stocks_pkey`, `fg_stocks_updated_at_idx` |
| Row counts | logging_activities: 1,000,000; stock_movements: 1,000,000; fg_stocks: 1,000,000 |
| Parents | 2,000 finish goods, 20 warehouses, 150 outlets, 200 accounts |
| Concurrency levels | 1, 10, 25 |
| Requests per level | 20 warm-up, 200 measured |
| Load generator | same Bun process as the API (app.request) |
| Request logging | Request logging: error |
| Fixture load time | 55.0 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 516.8 MB |
| Peak memory (PostgreSQL) | 1132.3 MB |
| Lock waits | 6 of 489 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-25T13:16:27.500Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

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
| Fixture load time | 239.9 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 495.0 MB |
| Peak memory (PostgreSQL) | 1913.1 MB |
| Lock waits | 6 of 1,443 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-25T13:21:10.896Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

## Flow: Activity log list

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 0.6 | 0.8 | 1.4 | 0.0% | 0/3 samples, peak 0 | 0 | 318.5 | 151.4 | baseline |
| activity-log:page-1 | 10 | 200 | 0 | 1.5 | 3.6 | 4.3 | 0.0% | 0/1 samples, peak 0 | 0 | 300.0 | 256.6 | baseline |
| activity-log:page-1 | 25 | 200 | 0 | 3.2 | 4.0 | 4.7 | 0.0% | 0/1 samples, peak 0 | 0 | 306.4 | 256.7 | baseline |
| activity-log:page-500 | 1 | 200 | 0 | 1.8 | 1.8 | 1.9 | 0.0% | 0/6 samples, peak 0 | 0 | 348.4 | 135.7 | baseline |
| activity-log:page-500 | 10 | 200 | 0 | 3.8 | 5.2 | 5.9 | 0.0% | 0/2 samples, peak 0 | 0 | 356.5 | 256.8 | baseline |
| activity-log:page-500 | 25 | 200 | 0 | 9.8 | 11.5 | 12.4 | 0.0% | 0/2 samples, peak 0 | 0 | 316.6 | 257.3 | baseline |
| activity-log:search-description | 1 | 200 | 0 | 42.3 | 45.6 | 47.2 | 0.0% | 0/141 samples, peak 0 | 0 | 295.7 | 206.7 | baseline |
| activity-log:search-description | 10 | 200 | 0 | 65.0 | 73.9 | 79.8 | 0.0% | 0/19 samples, peak 0 | 0 | 295.4 | 523.0 | baseline |
| activity-log:search-description | 25 | 200 | 0 | 162.2 | 188.3 | 202.8 | 0.0% | 0/19 samples, peak 0 | 0 | 297.9 | 523.2 | baseline |
| activity-log:search-email | 1 | 200 | 0 | 28.9 | 29.8 | 31.1 | 0.0% | 0/96 samples, peak 0 | 0 | 300.3 | 358.4 | baseline |
| activity-log:search-email | 10 | 200 | 0 | 41.5 | 47.1 | 49.6 | 0.0% | 0/12 samples, peak 0 | 0 | 296.2 | 985.0 | baseline |
| activity-log:search-email | 25 | 200 | 0 | 103.8 | 118.5 | 121.9 | 0.0% | 0/13 samples, peak 0 | 0 | 296.3 | 987.8 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 1,000,000 | 20 | 10,023 | 65 | 0 | 3 | 26.3 | baseline |
| activity-log:page-500 | logging_activities: 1,000,000 | 20 | 20,003 | 924 | 0 | 3 | 23.8 | baseline |
| activity-log:search-description | logging_activities: 1,000,000 | 20 | 200,563 | 3,930 | 0 | 3 | 93.8 | baseline |
| activity-log:search-email | logging_activities: 1,000,000 | 20 | 12,413 | 9,728 | 0 | 3 | 86.3 | baseline |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 21 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 1 processed, Index Scan: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:page-500`: 3 statements
  - 2.0 ms, 10,001 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 1 processed, Index Scan: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 44.8 ms, 198,761 processed, Aggregate > Limit > Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 0.6 ms, 1,801 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 1 processed, Index Scan: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 32.3 ms, 8,888 processed, Aggregate > Limit > Sort > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 0.8 ms, 3,524 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 1 processed, Index Scan: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 0.6 | 0.8 | 1.1 | 0.0% | 0/3 samples, peak 0 | 0 | 278.9 | 135.3 | baseline |
| activity-log:page-1 | 10 | 200 | 0 | 1.5 | 2.5 | 3.4 | 0.0% | 0/1 samples, peak 0 | 0 | 284.4 | 256.2 | baseline |
| activity-log:page-1 | 25 | 200 | 0 | 3.1 | 3.8 | 4.5 | 0.0% | 0/1 samples, peak 0 | 0 | 322.8 | 256.3 | baseline |
| activity-log:page-500 | 1 | 200 | 0 | 1.9 | 2.0 | 2.2 | 0.0% | 0/7 samples, peak 0 | 0 | 280.2 | 136.1 | baseline |
| activity-log:page-500 | 10 | 200 | 0 | 3.9 | 5.3 | 6.0 | 0.0% | 0/2 samples, peak 0 | 0 | 280.4 | 257.4 | baseline |
| activity-log:page-500 | 25 | 200 | 0 | 10.0 | 12.7 | 13.6 | 0.0% | 0/2 samples, peak 0 | 0 | 280.3 | 257.5 | baseline |
| activity-log:search-description | 1 | 200 | 0 | 42.9 | 46.2 | 47.3 | 0.0% | 0/142 samples, peak 0 | 0 | 276.9 | 191.2 | baseline |
| activity-log:search-description | 10 | 200 | 0 | 65.3 | 75.1 | 77.6 | 0.0% | 0/20 samples, peak 0 | 0 | 269.2 | 510.1 | baseline |
| activity-log:search-description | 25 | 200 | 0 | 165.1 | 192.1 | 198.5 | 0.0% | 0/20 samples, peak 0 | 0 | 270.3 | 510.3 | baseline |
| activity-log:search-email | 1 | 200 | 0 | 260.2 | 266.1 | 276.5 | 0.0% | 0/853 samples, peak 0 | 0 | 270.2 | 322.4 | baseline |
| activity-log:search-email | 10 | 200 | 0 | 400.8 | 436.1 | 455.7 | 0.0% | 0/110 samples, peak 0 | 0 | 268.1 | 1903.3 | baseline |
| activity-log:search-email | 25 | 200 | 0 | 970.3 | 1116.3 | 1159.8 | 0.0% | 0/109 samples, peak 0 | 0 | 266.7 | 1903.4 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 5,000,000 | 20 | 10,227 | 75 | 0 | 3 | 27.5 | baseline |
| activity-log:page-500 | logging_activities: 5,000,000 | 20 | 20,203 | 1,600 | 0 | 3 | 23.9 | baseline |
| activity-log:search-description | logging_activities: 5,000,000 | 20 | 202,107 | 4,632 | 0 | 3 | 95.4 | baseline |
| activity-log:search-email | logging_activities: 5,000,000 | 20 | 1,141,939 | 20,073 | 3 | 3 | 324.8 | baseline |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 25 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:page-500`: 3 statements
  - 2.2 ms, 10,001 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 44.5 ms, 198,761 processed, Aggregate > Limit > Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 1.0 ms, 3,145 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 254.2 ms, 1,136,870 processed, Aggregate > Limit > Gather Merge > Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 1.2 ms, 4,868 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

## Flow: Parallel stock posting

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 2.1 | 2.8 | 3.3 | 0.0% | 0/7 samples, peak 0 | 0 | 336.9 | 995.4 | baseline |
| stock-write:hot-item | 10 | 200 | 0 | 10.9 | 13.9 | 14.1 | 0.0% | 3/4 samples, peak 8 | 0 | 326.5 | 1047.3 | baseline |
| stock-write:hot-item | 25 | 200 | 0 | 23.0 | 35.0 | 37.2 | 0.0% | 3/4 samples, peak 8 | 0 | 325.5 | 1057.3 | baseline |
| stock-write:distinct-items | 1 | 200 | 0 | 1.5 | 1.9 | 3.6 | 0.0% | 0/6 samples, peak 0 | 0 | 343.6 | 1073.2 | baseline |
| stock-write:distinct-items | 10 | 200 | 0 | 6.5 | 10.3 | 11.1 | 0.0% | 0/3 samples, peak 0 | 0 | 337.0 | 1107.8 | baseline |
| stock-write:distinct-items | 25 | 200 | 0 | 15.7 | 22.7 | 25.7 | 0.0% | 0/3 samples, peak 0 | 0 | 336.9 | 1132.3 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 9 | 178 | 0 | 14 | n/a — write flow, no cold run | baseline |
| stock-write:distinct-items | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 9 | 104 | 4 | 14 | n/a — write flow, no cold run | baseline |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
- `stock-write:distinct-items`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 2.4 | 3.2 | 4.3 | 0.0% | 0/9 samples, peak 0 | 0 | 295.4 | 1757.4 | baseline |
| stock-write:hot-item | 10 | 200 | 0 | 11.3 | 16.3 | 17.5 | 0.0% | 3/4 samples, peak 8 | 0 | 284.5 | 1815.0 | baseline |
| stock-write:hot-item | 25 | 200 | 0 | 25.5 | 34.3 | 39.5 | 0.0% | 3/4 samples, peak 9 | 0 | 283.8 | 1826.0 | baseline |
| stock-write:distinct-items | 1 | 200 | 0 | 1.8 | 2.2 | 3.9 | 0.0% | 0/7 samples, peak 0 | 0 | 283.0 | 1844.0 | baseline |
| stock-write:distinct-items | 10 | 200 | 0 | 7.1 | 10.1 | 11.6 | 0.0% | 0/3 samples, peak 0 | 0 | 283.3 | 1885.3 | baseline |
| stock-write:distinct-items | 25 | 200 | 0 | 16.4 | 23.5 | 24.8 | 0.0% | 0/3 samples, peak 0 | 0 | 286.8 | 1913.1 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 217 | 2 | 14 | n/a — write flow, no cold run | baseline |
| stock-write:distinct-items | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 130 | 0 | 14 | n/a — write flow, no cold run | baseline |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.2 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
- `stock-write:distinct-items`: 14 statements
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`

## Flow: FG stock list and summary

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.4 | 8.7 | 9.7 | 0.0% | 0/22 samples, peak 0 | 0 | 388.0 | 185.5 | baseline |
| fg-stock:list-page-1 | 10 | 200 | 0 | 66.3 | 81.0 | 88.4 | 0.0% | 0/14 samples, peak 0 | 0 | 468.1 | 313.7 | baseline |
| fg-stock:list-page-1 | 25 | 200 | 0 | 154.4 | 176.4 | 180.0 | 0.0% | 0/10 samples, peak 0 | 0 | 516.8 | 313.8 | baseline |
| fg-stock:list-last | 1 | 200 | 0 | 6.5 | 8.8 | 9.3 | 0.0% | 0/22 samples, peak 0 | 0 | 320.6 | 169.1 | baseline |
| fg-stock:list-last | 10 | 200 | 0 | 62.9 | 84.5 | 89.3 | 0.0% | 0/14 samples, peak 0 | 0 | 324.1 | 299.8 | baseline |
| fg-stock:list-last | 25 | 200 | 0 | 167.5 | 186.4 | 195.6 | 0.0% | 0/12 samples, peak 0 | 0 | 312.6 | 300.4 | baseline |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 3.0 | 4.6 | 5.1 | 0.0% | 0/11 samples, peak 0 | 0 | 300.7 | 148.9 | baseline |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 26.4 | 39.5 | 44.7 | 0.0% | 0/7 samples, peak 0 | 0 | 300.7 | 291.2 | baseline |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 65.1 | 74.3 | 79.0 | 0.0% | 0/6 samples, peak 0 | 0 | 300.1 | 292.5 | baseline |
| fg-stock:summary-last | 1 | 200 | 0 | 3.0 | 4.7 | 5.1 | 0.0% | 0/11 samples, peak 0 | 0 | 299.4 | 149.1 | baseline |
| fg-stock:summary-last | 10 | 200 | 0 | 25.9 | 35.6 | 38.7 | 0.0% | 0/7 samples, peak 0 | 0 | 300.0 | 293.5 | baseline |
| fg-stock:summary-last | 25 | 200 | 0 | 64.3 | 80.9 | 84.3 | 0.0% | 0/7 samples, peak 0 | 0 | 300.8 | 294.4 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 1,000,000 | 20 | 8,992 | 437 | 0 | 7 | 43.4 | baseline |
| fg-stock:list-last | fg_stocks: 1,000,000 | 20 | 10,972 | 467 | 0 | 7 | 44.5 | baseline |
| fg-stock:summary-page-1 | fg_stocks: 1,000,000 | 20 | 8,821 | 425 | 0 | 5 | 35.7 | baseline |
| fg-stock:summary-last | fg_stocks: 1,000,000 | 20 | 10,801 | 459 | 0 | 5 | 33.4 | baseline |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 0.8 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 150 processed, Index Scan: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE ("public"."outlets"."id" IN ($1,$2,$3,$4,$5,$`
- `fg-stock:list-last`: 7 statements
  - 0.6 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
- `fg-stock:summary-page-1`: 5 statements
  - 0.6 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 20 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
- `fg-stock:summary-last`: 5 statements
  - 0.6 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.3 | 8.9 | 10.2 | 0.0% | 0/22 samples, peak 0 | 0 | 449.4 | 180.7 | baseline |
| fg-stock:list-page-1 | 10 | 200 | 0 | 60.2 | 76.8 | 84.3 | 0.0% | 0/13 samples, peak 0 | 0 | 430.1 | 309.4 | baseline |
| fg-stock:list-page-1 | 25 | 200 | 0 | 161.7 | 176.7 | 185.8 | 0.0% | 0/11 samples, peak 0 | 0 | 495.0 | 309.1 | baseline |
| fg-stock:list-last | 1 | 200 | 0 | 6.5 | 8.8 | 9.9 | 0.0% | 0/22 samples, peak 0 | 0 | 312.0 | 165.3 | baseline |
| fg-stock:list-last | 10 | 200 | 0 | 62.7 | 78.4 | 86.8 | 0.0% | 0/14 samples, peak 0 | 0 | 306.5 | 296.5 | baseline |
| fg-stock:list-last | 25 | 200 | 0 | 158.1 | 178.7 | 185.6 | 0.0% | 0/12 samples, peak 0 | 0 | 327.5 | 296.1 | baseline |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 2.8 | 4.3 | 4.9 | 0.0% | 0/10 samples, peak 0 | 0 | 298.1 | 144.5 | baseline |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 25.6 | 34.5 | 39.4 | 0.0% | 0/7 samples, peak 0 | 0 | 287.5 | 286.6 | baseline |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 57.0 | 68.8 | 74.6 | 0.0% | 0/6 samples, peak 0 | 0 | 287.5 | 288.0 | baseline |
| fg-stock:summary-last | 1 | 200 | 0 | 2.9 | 3.6 | 4.8 | 0.0% | 0/10 samples, peak 0 | 0 | 285.2 | 145.2 | baseline |
| fg-stock:summary-last | 10 | 200 | 0 | 23.8 | 33.2 | 36.7 | 0.0% | 0/6 samples, peak 0 | 0 | 323.9 | 289.3 | baseline |
| fg-stock:summary-last | 25 | 200 | 0 | 59.0 | 70.1 | 72.8 | 0.0% | 0/6 samples, peak 0 | 0 | 443.2 | 291.1 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 5,000,000 | 20 | 9,192 | 6,862 | 0 | 7 | 52.6 | baseline |
| fg-stock:list-last | fg_stocks: 5,000,000 | 20 | 11,172 | 6,867 | 0 | 7 | 30.2 | baseline |
| fg-stock:summary-page-1 | fg_stocks: 5,000,000 | 20 | 9,021 | 6,851 | 0 | 5 | 27.6 | baseline |
| fg-stock:summary-last | fg_stocks: 5,000,000 | 20 | 11,001 | 6,860 | 0 | 5 | 34.5 | baseline |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 1.3 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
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

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.3 | 0.5 | 0.5 | 0.0% | 0/2 samples, peak 0 | 0 | 300.2 | 302.6 | baseline |
| idempotency-replay:replay | 10 | 200 | 0 | 1.6 | 2.2 | 2.7 | 0.0% | 0/1 samples, peak 0 | 0 | 300.2 | 307.5 | baseline |
| idempotency-replay:replay | 25 | 200 | 0 | 3.5 | 4.2 | 4.6 | 0.0% | 0/1 samples, peak 0 | 0 | 300.3 | 307.5 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 1,000,000 | 1 | 4 | 16 | 0 | 5 | n/a — write flow, no cold run | baseline |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code" FROM "public"."finish_goods" WHERE ("public"."finish_goods"."id" = $1 AND 1=1) LIMIT $2 OFFS`
  - 0.0 ms, 1 processed, Index Scan: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.3 | 0.5 | 0.6 | 0.0% | 0/2 samples, peak 0 | 0 | 419.8 | 299.6 | baseline |
| idempotency-replay:replay | 10 | 200 | 0 | 1.5 | 2.3 | 4.7 | 0.0% | 0/1 samples, peak 0 | 0 | 418.5 | 304.8 | baseline |
| idempotency-replay:replay | 25 | 200 | 0 | 3.8 | 6.6 | 7.0 | 0.0% | 0/1 samples, peak 0 | 0 | 417.2 | 304.9 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 5,000,000 | 1 | 354 | 21 | 0 | 5 | n/a — write flow, no cold run | baseline |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 150 processed, Limit > Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code" FROM "public"."outlets" WHERE ("public"."outlets"."id" = $1 AND 1=1) LIMIT $2 OFFSET $3`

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

A case is a candidate when its plan has a Seq Scan on a table of 1,000,000 rows or more, or when a read case processes more than 100 times the rows it returns (BR8). The ratio skips write cases and the auth statements (plans that touch only accounts or refresh_tokens). The Seq Scan trigger covers every case. The list is input for a decision: no GitHub issue exists until the user approves a candidate.

### Candidates at 1,000,000 rows

- `activity-log:page-1` (Activity log, page 1): processed 10,022 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 20,002 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): processed 200,562 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 12,412 rows for 20 returned (limit 2,000)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 8,991 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 10,971 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 8,820 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 10,800 rows for 20 returned (limit 2,000)

### Candidates at 5,000,000 rows

- `activity-log:page-1` (Activity log, page 1): processed 10,026 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 20,002 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): processed 201,906 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 1,141,738 rows for 20 returned (limit 2,000)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 8,991 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 10,971 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 8,820 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 10,800 rows for 20 returned (limit 2,000)
