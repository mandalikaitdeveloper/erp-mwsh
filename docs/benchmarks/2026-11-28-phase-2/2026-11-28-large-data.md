# Large-data benchmark (2026-11-28)

Statuses follow the agreed thresholds (see Thresholds). `info` rows are measured but not judged.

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

## Thresholds

A row is `pass` or `fail` only at profile `local-vps-profile`, 1,000,000 rows, concurrency 10, transport `in-process` (imports: one file at a time). Every other row is `info`. A failed integrity check turns every status of its run into `fail` (ADR 0020 §5).

| Class | Flows | Pass when |
| --- | --- | --- |
| list/detail | activity log, FG stock list and summary, FG detail | p95 ≤ 300 ms and 0% errors |
| report | FG issuance reports, outlet SALES grid | p95 ≤ 1,500 ms and 0% errors |
| write | stock posting, idempotency replay | p95 ≤ 150 ms and 0% errors |
| import | FG issuance import, outlet SALES upload | total ≤ 60 s per file and every entry written |

### Run facts, size 1,000,000 rows, in-process

| Field | Value |
| --- | --- |
| Hardware | Apple M4, 10 cores, 16 GB, darwin arm64, Bun 1.4.5 |
| PostgreSQL | PostgreSQL 18.4 (Homebrew) on aarch64-apple-darwin25.4.0, compiled by Apple clang version 21.0.0 (clang-2100.0.123.102), 64-bit |
| Target | localhost:5440/flamboyan_bench_test |
| Indexes | logging_activities: `logging_activities_activity_created_at_idx`, `logging_activities_created_at_idx`, `logging_activities_description_trgm_idx`, `logging_activities_email_activity_idx`, `logging_activities_email_trgm_idx`, `logging_activities_pkey`; stock_movements: `stock_movements_condition_document_id_idx`, `stock_movements_correction_of_id_idx`, `stock_movements_entity_type_entity_id_created_at_idx`, `stock_movements_entity_type_entity_id_idx`, `stock_movements_entity_type_entity_id_period_month_idx`, `stock_movements_idempotency_scope_idempotency_key_key`, `stock_movements_location_id_idx`, `stock_movements_pkey`, `stock_movements_posting_group_id_idx`; fg_stocks: `fg_stocks_fg_id_location_id_stock_condition_period_month_key`, `fg_stocks_location_id_idx`, `fg_stocks_period_month_fg_id_idx`, `fg_stocks_period_month_location_id_stock_condition_fg_id_idx`, `fg_stocks_pkey`, `fg_stocks_updated_at_idx`; fg_issuances: `fg_issuances_channel_id_idx`, `fg_issuances_fg_id_channel_id_year_month_key`, `fg_issuances_fg_id_year_month_idx`, `fg_issuances_pkey`, `fg_issuances_year_month_idx` |
| Row counts | logging_activities: 1,000,000; stock_movements: 1,000,000; fg_stocks: 1,000,000; fg_issuances: 1,000,000 |
| Parents | 2,000 finish goods, 20 warehouses, 150 outlets, 200 accounts |
| Concurrency levels | 1, 10, 25 |
| Requests per level | 20 warm-up, 200 measured |
| Transport | in-process |
| Load generator | same Bun process as the API (app.request) |
| Request logging | Request logging: error |
| Fixture load time | 75.3 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 359.1 MB |
| Peak memory (PostgreSQL) | 1453.6 MB |
| Lock waits | 6 of 920 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-28T06:43:39.423Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

### Run facts, size 1,000,000 rows, http

| Field | Value |
| --- | --- |
| Hardware | Apple M4, 10 cores, 16 GB, darwin arm64, Bun 1.4.5 |
| PostgreSQL | PostgreSQL 18.4 (Homebrew) on aarch64-apple-darwin25.4.0, compiled by Apple clang version 21.0.0 (clang-2100.0.123.102), 64-bit |
| Target | localhost:5440/flamboyan_bench_test |
| Indexes | logging_activities: `logging_activities_activity_created_at_idx`, `logging_activities_created_at_idx`, `logging_activities_description_trgm_idx`, `logging_activities_email_activity_idx`, `logging_activities_email_trgm_idx`, `logging_activities_pkey`; stock_movements: `stock_movements_condition_document_id_idx`, `stock_movements_correction_of_id_idx`, `stock_movements_entity_type_entity_id_created_at_idx`, `stock_movements_entity_type_entity_id_idx`, `stock_movements_entity_type_entity_id_period_month_idx`, `stock_movements_idempotency_scope_idempotency_key_key`, `stock_movements_location_id_idx`, `stock_movements_pkey`, `stock_movements_posting_group_id_idx`; fg_stocks: `fg_stocks_fg_id_location_id_stock_condition_period_month_key`, `fg_stocks_location_id_idx`, `fg_stocks_period_month_fg_id_idx`, `fg_stocks_period_month_location_id_stock_condition_fg_id_idx`, `fg_stocks_pkey`, `fg_stocks_updated_at_idx`; fg_issuances: `fg_issuances_channel_id_idx`, `fg_issuances_fg_id_channel_id_year_month_key`, `fg_issuances_fg_id_year_month_idx`, `fg_issuances_pkey`, `fg_issuances_year_month_idx` |
| Row counts | logging_activities: 1,000,000; stock_movements: 1,000,000; fg_stocks: 1,000,000; fg_issuances: 1,000,000 |
| Parents | 2,000 finish goods, 20 warehouses, 150 outlets, 200 accounts |
| Concurrency levels | 1, 10, 25 |
| Requests per level | 20 warm-up, 200 measured |
| Transport | http |
| Load generator | separate Bun process; the API runs in a child process on 127.0.0.1 (fetch) |
| Request logging | Request logging: error |
| Fixture load time | 1.1 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 214.3 MB |
| Peak memory (PostgreSQL) | n/a — BENCH_PGDATA is not set, so the PostgreSQL pid is unknown |
| Lock waits | 0 of 253 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-28T06:46:39.641Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

### Run facts, size 5,000,000 rows, in-process

| Field | Value |
| --- | --- |
| Hardware | Apple M4, 10 cores, 16 GB, darwin arm64, Bun 1.4.5 |
| PostgreSQL | PostgreSQL 18.4 (Homebrew) on aarch64-apple-darwin25.4.0, compiled by Apple clang version 21.0.0 (clang-2100.0.123.102), 64-bit |
| Target | localhost:5440/flamboyan_bench_test |
| Indexes | logging_activities: `logging_activities_activity_created_at_idx`, `logging_activities_created_at_idx`, `logging_activities_description_trgm_idx`, `logging_activities_email_activity_idx`, `logging_activities_email_trgm_idx`, `logging_activities_pkey`; stock_movements: `stock_movements_condition_document_id_idx`, `stock_movements_correction_of_id_idx`, `stock_movements_entity_type_entity_id_created_at_idx`, `stock_movements_entity_type_entity_id_idx`, `stock_movements_entity_type_entity_id_period_month_idx`, `stock_movements_idempotency_scope_idempotency_key_key`, `stock_movements_location_id_idx`, `stock_movements_pkey`, `stock_movements_posting_group_id_idx`; fg_stocks: `fg_stocks_fg_id_location_id_stock_condition_period_month_key`, `fg_stocks_location_id_idx`, `fg_stocks_period_month_fg_id_idx`, `fg_stocks_period_month_location_id_stock_condition_fg_id_idx`, `fg_stocks_pkey`, `fg_stocks_updated_at_idx`; fg_issuances: `fg_issuances_channel_id_idx`, `fg_issuances_fg_id_channel_id_year_month_key`, `fg_issuances_fg_id_year_month_idx`, `fg_issuances_pkey`, `fg_issuances_year_month_idx` |
| Row counts | logging_activities: 5,000,000; stock_movements: 5,000,000; fg_stocks: 5,000,000; fg_issuances: 5,000,000 |
| Parents | 2,000 finish goods, 20 warehouses, 150 outlets, 200 accounts |
| Concurrency levels | 1, 10, 25 |
| Requests per level | 20 warm-up, 200 measured |
| Transport | in-process |
| Load generator | same Bun process as the API (app.request) |
| Request logging | Request logging: error |
| Fixture load time | 325.9 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 362.9 MB |
| Peak memory (PostgreSQL) | 6190.0 MB |
| Lock waits | 6 of 1,732 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-28T06:52:24.887Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

## Flow: Activity log list

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 0.6 | 0.7 | 1.2 | 0.0% | 0/2 samples, peak 0 | 0 | 307.1 | 151.1 | info |
| activity-log:page-1 | 10 | 200 | 0 | 1.3 | 1.9 | 2.1 | 0.0% | 0/1 samples, peak 0 | 0 | 284.1 | 256.0 | pass |
| activity-log:page-1 | 25 | 200 | 0 | 3.5 | 4.6 | 5.7 | 0.0% | 0/1 samples, peak 0 | 0 | 278.1 | 256.1 | info |
| activity-log:page-500 | 1 | 200 | 0 | 1.8 | 1.9 | 2.1 | 0.0% | 0/6 samples, peak 0 | 0 | 278.2 | 152.7 | info |
| activity-log:page-500 | 10 | 200 | 0 | 4.0 | 5.5 | 6.4 | 0.0% | 0/2 samples, peak 0 | 0 | 278.4 | 274.6 | pass |
| activity-log:page-500 | 25 | 200 | 0 | 9.8 | 11.8 | 12.8 | 0.0% | 0/2 samples, peak 0 | 0 | 278.5 | 274.6 | info |
| activity-log:search-description | 1 | 200 | 0 | 17.6 | 19.1 | 21.0 | 0.0% | 0/57 samples, peak 0 | 0 | 278.5 | 477.6 | info |
| activity-log:search-description | 10 | 200 | 0 | 29.1 | 38.0 | 41.1 | 0.0% | 0/9 samples, peak 0 | 0 | 278.6 | 1452.5 | pass |
| activity-log:search-description | 25 | 200 | 0 | 71.4 | 82.8 | 85.9 | 0.0% | 0/9 samples, peak 0 | 0 | 278.7 | 1453.6 | info |
| activity-log:search-email | 1 | 200 | 0 | 28.7 | 29.4 | 30.4 | 0.0% | 0/92 samples, peak 0 | 0 | 278.7 | 353.5 | info |
| activity-log:search-email | 10 | 200 | 0 | 41.2 | 48.2 | 51.8 | 0.0% | 0/12 samples, peak 0 | 0 | 278.3 | 980.0 | pass |
| activity-log:search-email | 25 | 200 | 0 | 106.3 | 134.9 | 158.1 | 0.0% | 0/12 samples, peak 0 | 0 | 278.4 | 981.7 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 1,000,000 | 20 | 10,223 | 62 | 0 | 3 | 36.8 | pass |
| activity-log:page-500 | logging_activities: 1,000,000 | 20 | 20,203 | 901 | 0 | 3 | 25.5 | pass |
| activity-log:search-description | logging_activities: 1,000,000 | 20 | 51,973 | 14,053 | 0 | 3 | 105.9 | pass |
| activity-log:search-email | logging_activities: 1,000,000 | 20 | 12,633 | 9,716 | 0 | 3 | 92.5 | pass |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 0.9 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 21 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:page-500`: 3 statements
  - 2.2 ms, 10,001 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 24.1 ms, 49,951 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 0.6 ms, 1,821 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 29.3 ms, 8,888 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 0.7 ms, 3,544 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 0.6 | 0.8 | 1.1 | 0.0% | 0/3 samples, peak 0 | 0 | 332.6 | 135.4 | info |
| activity-log:page-1 | 10 | 200 | 0 | 1.4 | 2.0 | 2.4 | 0.0% | 0/1 samples, peak 0 | 0 | 331.3 | 240.3 | info |
| activity-log:page-1 | 25 | 200 | 0 | 3.3 | 4.1 | 5.2 | 0.0% | 0/1 samples, peak 0 | 0 | 332.0 | 240.6 | info |
| activity-log:page-500 | 1 | 200 | 0 | 1.9 | 2.2 | 2.6 | 0.0% | 0/7 samples, peak 0 | 0 | 331.5 | 155.3 | info |
| activity-log:page-500 | 10 | 200 | 0 | 4.0 | 5.2 | 5.5 | 0.0% | 0/2 samples, peak 0 | 0 | 332.4 | 275.6 | info |
| activity-log:page-500 | 25 | 200 | 0 | 9.6 | 11.6 | 12.5 | 0.0% | 0/2 samples, peak 0 | 0 | 332.8 | 275.7 | info |
| activity-log:search-description | 1 | 200 | 0 | 99.7 | 107.7 | 111.6 | 0.0% | 0/315 samples, peak 0 | 0 | 331.8 | 1773.8 | info |
| activity-log:search-description | 10 | 200 | 0 | 161.6 | 190.4 | 226.3 | 0.0% | 0/44 samples, peak 0 | 0 | 326.0 | 6186.6 | info |
| activity-log:search-description | 25 | 200 | 0 | 402.6 | 471.0 | 483.7 | 0.0% | 0/43 samples, peak 0 | 0 | 325.6 | 6190.0 | info |
| activity-log:search-email | 1 | 200 | 0 | 149.1 | 151.2 | 153.7 | 0.0% | 0/472 samples, peak 0 | 0 | 326.4 | 1222.1 | info |
| activity-log:search-email | 10 | 200 | 0 | 207.2 | 224.7 | 247.1 | 0.0% | 0/57 samples, peak 0 | 0 | 324.6 | 3886.4 | info |
| activity-log:search-email | 25 | 200 | 0 | 496.5 | 605.5 | 616.8 | 0.0% | 0/57 samples, peak 0 | 0 | 324.6 | 3889.1 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 5,000,000 | 20 | 10,223 | 62 | 0 | 3 | 35.2 | info |
| activity-log:page-500 | logging_activities: 5,000,000 | 20 | 20,203 | 1,601 | 0 | 3 | 16.6 | info |
| activity-log:search-description | logging_activities: 5,000,000 | 20 | 254,271 | 67,342 | 0 | 3 | 232.1 | info |
| activity-log:search-email | logging_activities: 5,000,000 | 20 | 49,501 | 45,973 | 0 | 3 | 240.3 | info |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 21 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:page-500`: 3 statements
  - 2.2 ms, 10,001 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 127.2 ms, 250,845 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 1.0 ms, 3,225 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 153.9 ms, 44,352 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 1.1 ms, 4,948 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

## Flow: Parallel stock posting

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 1.7 | 2.6 | 3.1 | 0.0% | 0/7 samples, peak 0 | 0 | 279.2 | 990.3 | info |
| stock-write:hot-item | 10 | 200 | 0 | 9.9 | 15.6 | 19.0 | 0.0% | 3/4 samples, peak 8 | 0 | 279.2 | 1044.5 | pass |
| stock-write:hot-item | 25 | 200 | 0 | 24.9 | 36.6 | 38.3 | 0.0% | 3/4 samples, peak 8 | 0 | 279.2 | 1053.9 | info |
| stock-write:distinct-items | 1 | 200 | 0 | 1.9 | 2.5 | 3.5 | 0.0% | 0/7 samples, peak 0 | 0 | 279.2 | 1069.6 | info |
| stock-write:distinct-items | 10 | 200 | 0 | 7.8 | 10.8 | 12.2 | 0.0% | 0/3 samples, peak 0 | 0 | 279.2 | 1102.7 | pass |
| stock-write:distinct-items | 25 | 200 | 0 | 17.6 | 25.2 | 27.6 | 0.0% | 0/3 samples, peak 0 | 0 | 279.3 | 1127.5 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 359 | 183 | 0 | 14 | n/a — write flow, no cold run | pass |
| stock-write:distinct-items | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 359 | 112 | 0 | 14 | n/a — write flow, no cold run | pass |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
- `stock-write:distinct-items`: 14 statements
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 2.0 | 3.0 | 3.8 | 0.0% | 0/7 samples, peak 0 | 0 | 327.2 | 3899.0 | info |
| stock-write:hot-item | 10 | 200 | 0 | 10.5 | 13.9 | 16.3 | 0.0% | 3/4 samples, peak 8 | 0 | 326.8 | 3957.1 | info |
| stock-write:hot-item | 25 | 200 | 0 | 28.2 | 33.7 | 47.0 | 0.0% | 3/4 samples, peak 8 | 0 | 326.8 | 3967.0 | info |
| stock-write:distinct-items | 1 | 200 | 0 | 2.1 | 2.8 | 3.6 | 0.0% | 0/8 samples, peak 0 | 0 | 330.6 | 3985.7 | info |
| stock-write:distinct-items | 10 | 200 | 0 | 7.2 | 11.1 | 12.3 | 0.0% | 0/3 samples, peak 0 | 0 | 326.2 | 4026.2 | info |
| stock-write:distinct-items | 25 | 200 | 0 | 17.9 | 24.1 | 27.0 | 0.0% | 0/3 samples, peak 0 | 0 | 325.6 | 4053.8 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 205 | 0 | 14 | n/a — write flow, no cold run | info |
| stock-write:distinct-items | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 138 | 0 | 14 | n/a — write flow, no cold run | info |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
- `stock-write:distinct-items`: 14 statements
  - 0.3 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`

## Flow: FG stock list and summary

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.4 | 8.8 | 9.3 | 0.0% | 0/21 samples, peak 0 | 0 | 281.7 | 187.5 | info |
| fg-stock:list-page-1 | 10 | 200 | 0 | 65.4 | 80.6 | 84.9 | 0.0% | 0/14 samples, peak 0 | 0 | 287.9 | 316.3 | pass |
| fg-stock:list-page-1 | 25 | 200 | 0 | 171.4 | 195.2 | 202.6 | 0.0% | 0/12 samples, peak 0 | 0 | 299.4 | 316.4 | info |
| fg-stock:list-last | 1 | 200 | 0 | 6.6 | 9.1 | 9.7 | 0.0% | 0/22 samples, peak 0 | 0 | 284.8 | 170.1 | info |
| fg-stock:list-last | 10 | 200 | 0 | 66.2 | 80.9 | 86.5 | 0.0% | 0/13 samples, peak 0 | 0 | 281.3 | 301.0 | pass |
| fg-stock:list-last | 25 | 200 | 0 | 170.8 | 193.7 | 202.0 | 0.0% | 0/12 samples, peak 0 | 0 | 280.2 | 300.5 | info |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 2.8 | 4.3 | 4.9 | 0.0% | 0/10 samples, peak 0 | 0 | 278.2 | 149.2 | info |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 25.1 | 35.2 | 42.4 | 0.0% | 0/6 samples, peak 0 | 0 | 278.2 | 292.0 | pass |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 63.0 | 74.4 | 78.4 | 0.0% | 0/6 samples, peak 0 | 0 | 290.6 | 293.0 | info |
| fg-stock:summary-last | 1 | 200 | 0 | 3.0 | 4.6 | 5.0 | 0.0% | 0/10 samples, peak 0 | 0 | 280.8 | 150.0 | info |
| fg-stock:summary-last | 10 | 200 | 0 | 24.8 | 32.8 | 36.3 | 0.0% | 0/7 samples, peak 0 | 0 | 280.8 | 295.2 | pass |
| fg-stock:summary-last | 25 | 200 | 0 | 62.4 | 77.2 | 80.8 | 0.0% | 0/6 samples, peak 0 | 0 | 280.2 | 295.7 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 1,000,000 | 20 | 9,192 | 440 | 0 | 7 | 61.2 | pass |
| fg-stock:list-last | fg_stocks: 1,000,000 | 20 | 11,172 | 469 | 0 | 7 | 47.4 | pass |
| fg-stock:summary-page-1 | fg_stocks: 1,000,000 | 20 | 9,021 | 429 | 0 | 5 | 38.1 | pass |
| fg-stock:summary-last | fg_stocks: 1,000,000 | 20 | 11,001 | 462 | 0 | 5 | 34.4 | pass |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 0.8 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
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
  - 0.5 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`

### Size 1,000,000 rows, http

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 9.1 | 11.2 | 11.9 | 0.0% | 0/37 samples, peak 0 | 0 | 154.0 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-page-1 | 10 | 200 | 0 | 66.2 | 83.0 | 90.1 | 0.0% | 0/26 samples, peak 0 | 0 | 143.8 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-page-1 | 25 | 200 | 0 | 172.0 | 192.8 | 207.6 | 0.0% | 0/28 samples, peak 0 | 0 | 204.5 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-last | 1 | 200 | 0 | 9.1 | 11.1 | 12.7 | 0.0% | 0/38 samples, peak 0 | 0 | 159.0 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-last | 10 | 200 | 0 | 65.8 | 82.2 | 105.3 | 0.0% | 0/27 samples, peak 0 | 0 | 158.9 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-last | 25 | 200 | 0 | 173.4 | 195.8 | 210.0 | 0.0% | 0/28 samples, peak 0 | 0 | 210.1 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 3.1 | 5.0 | 9.3 | 0.0% | 0/14 samples, peak 0 | 0 | 214.3 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 25.9 | 36.0 | 41.4 | 0.0% | 0/11 samples, peak 0 | 0 | 124.4 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 60.7 | 69.3 | 73.6 | 0.0% | 0/10 samples, peak 0 | 0 | 124.0 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-last | 1 | 200 | 0 | 3.1 | 4.6 | 5.0 | 0.0% | 0/13 samples, peak 0 | 0 | 124.4 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-last | 10 | 200 | 0 | 24.0 | 33.2 | 39.8 | 0.0% | 0/10 samples, peak 0 | 0 | 124.1 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-last | 25 | 200 | 0 | 63.4 | 71.1 | 73.8 | 0.0% | 0/11 samples, peak 0 | 0 | 124.0 | n/a — PostgreSQL pid unknown | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 1,000,000 | 20 | 9,192 | 440 | 0 | 7 | n/a — BENCH_PGDATA is not set, so PostgreSQL is not restarted | info |
| fg-stock:list-last | fg_stocks: 1,000,000 | 20 | 11,172 | 469 | 0 | 7 | n/a — BENCH_PGDATA is not set, so PostgreSQL is not restarted | info |
| fg-stock:summary-page-1 | fg_stocks: 1,000,000 | 20 | 9,021 | 429 | 0 | 5 | n/a — BENCH_PGDATA is not set, so PostgreSQL is not restarted | info |
| fg-stock:summary-last | fg_stocks: 1,000,000 | 20 | 11,001 | 462 | 0 | 5 | n/a — BENCH_PGDATA is not set, so PostgreSQL is not restarted | info |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 0.8 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `fg-stock:list-last`: 7 statements
  - 0.7 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
- `fg-stock:summary-page-1`: 5 statements
  - 0.7 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `fg-stock:summary-last`: 5 statements
  - 0.6 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.5 | 8.7 | 9.6 | 0.0% | 0/22 samples, peak 0 | 0 | 343.1 | 180.5 | info |
| fg-stock:list-page-1 | 10 | 200 | 0 | 64.6 | 81.8 | 90.4 | 0.0% | 0/13 samples, peak 0 | 0 | 357.8 | 309.3 | info |
| fg-stock:list-page-1 | 25 | 200 | 0 | 161.1 | 183.1 | 189.9 | 0.0% | 0/11 samples, peak 0 | 0 | 354.5 | 309.4 | info |
| fg-stock:list-last | 1 | 200 | 0 | 6.4 | 8.7 | 9.5 | 0.0% | 0/21 samples, peak 0 | 0 | 322.7 | 165.1 | info |
| fg-stock:list-last | 10 | 200 | 0 | 63.5 | 80.0 | 91.4 | 0.0% | 0/12 samples, peak 0 | 0 | 322.7 | 295.7 | info |
| fg-stock:list-last | 25 | 200 | 0 | 166.8 | 188.0 | 195.5 | 0.0% | 0/12 samples, peak 0 | 0 | 322.6 | 295.8 | info |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 2.9 | 4.5 | 5.1 | 0.0% | 0/10 samples, peak 0 | 0 | 322.1 | 144.8 | info |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 26.9 | 36.8 | 40.7 | 0.0% | 0/7 samples, peak 0 | 0 | 322.1 | 287.0 | info |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 62.5 | 75.2 | 80.1 | 0.0% | 0/6 samples, peak 0 | 0 | 324.9 | 287.6 | info |
| fg-stock:summary-last | 1 | 200 | 0 | 3.0 | 3.9 | 5.3 | 0.0% | 0/10 samples, peak 0 | 0 | 353.2 | 145.4 | info |
| fg-stock:summary-last | 10 | 200 | 0 | 25.1 | 35.8 | 39.0 | 0.0% | 0/7 samples, peak 0 | 0 | 352.5 | 289.8 | info |
| fg-stock:summary-last | 25 | 200 | 0 | 66.9 | 79.0 | 83.6 | 0.0% | 0/6 samples, peak 0 | 0 | 362.9 | 290.8 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 5,000,000 | 20 | 9,192 | 6,862 | 0 | 7 | 68.6 | info |
| fg-stock:list-last | fg_stocks: 5,000,000 | 20 | 11,172 | 6,867 | 0 | 7 | 50.9 | info |
| fg-stock:summary-page-1 | fg_stocks: 5,000,000 | 20 | 9,021 | 6,851 | 0 | 5 | 50.5 | info |
| fg-stock:summary-last | fg_stocks: 5,000,000 | 20 | 11,001 | 6,860 | 0 | 5 | 36.6 | info |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 1.3 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE ("public"."outlets"."id" IN ($1,$2,$3,$4,$5,$`
- `fg-stock:list-last`: 7 statements
  - 1.1 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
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

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.3 | 0.5 | 0.5 | 0.0% | 0/2 samples, peak 0 | 0 | 280.2 | 304.1 | info |
| idempotency-replay:replay | 10 | 200 | 0 | 1.6 | 2.4 | 4.5 | 0.0% | 0/1 samples, peak 0 | 0 | 280.2 | 309.5 | pass |
| idempotency-replay:replay | 25 | 200 | 0 | 3.7 | 6.9 | 7.1 | 0.0% | 0/1 samples, peak 0 | 0 | 280.2 | 309.7 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 1,000,000 | 1 | 354 | 21 | 0 | 5 | n/a — write flow, no cold run | pass |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 150 processed, Limit > Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code" FROM "public"."outlets" WHERE ("public"."outlets"."id" = $1 AND 1=1) LIMIT $2 OFFSET $3`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.3 | 0.5 | 0.6 | 0.0% | 0/2 samples, peak 0 | 0 | 357.1 | 300.1 | info |
| idempotency-replay:replay | 10 | 200 | 0 | 2.6 | 4.4 | 4.8 | 0.0% | 0/1 samples, peak 0 | 0 | 351.0 | 305.3 | info |
| idempotency-replay:replay | 25 | 200 | 0 | 3.7 | 4.8 | 5.0 | 0.0% | 0/1 samples, peak 0 | 0 | 340.9 | 305.5 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 5,000,000 | 1 | 354 | 21 | 0 | 5 | n/a — write flow, no cold run | info |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code" FROM "public"."finish_goods" WHERE ("public"."finish_goods"."id" = $1 AND 1=1) LIMIT $2 OFFS`

## Flow: FG detail (control)

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-detail:hot | 1 | 200 | 0 | 0.4 | 0.6 | 0.8 | 0.0% | 0/2 samples, peak 0 | 0 | 280.6 | 178.4 | info |
| fg-detail:hot | 10 | 200 | 0 | 1.6 | 2.1 | 2.5 | 0.0% | 0/1 samples, peak 0 | 0 | 280.8 | 247.0 | pass |
| fg-detail:hot | 25 | 200 | 0 | 4.1 | 4.9 | 5.4 | 0.0% | 0/1 samples, peak 0 | 0 | 281.1 | 247.7 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-detail:hot | n/a — the flow reads no fixture table that grows with the size step | n/a — the response has no item list | 202 | 12 | 0 | 8 | 34.1 | pass |

#### Query plans

- `fg-detail:hot`: 8 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code", "public"."finish_goods"."slug", "public"."finish_goods"."name", "public"."finish_goods"."ge`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 0 processed, Index Scan: `SELECT "public"."finish_good_forecast_params"."fg_id", "public"."finish_good_forecast_params"."z_value", "public"."finish_good_forecast_params"."lead_time", "pu`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-detail:hot | 1 | 200 | 0 | 0.4 | 0.7 | 1.2 | 0.0% | 0/2 samples, peak 0 | 0 | 326.5 | 178.2 | info |
| fg-detail:hot | 10 | 200 | 0 | 1.6 | 2.1 | 2.9 | 0.0% | 0/1 samples, peak 0 | 0 | 324.2 | 247.0 | info |
| fg-detail:hot | 25 | 200 | 0 | 4.1 | 4.8 | 5.1 | 0.0% | 0/1 samples, peak 0 | 0 | 323.4 | 247.7 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-detail:hot | n/a — the flow reads no fixture table that grows with the size step | n/a — the response has no item list | 202 | 12 | 0 | 8 | 39.1 | info |

#### Query plans

- `fg-detail:hot`: 8 statements
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code", "public"."finish_goods"."slug", "public"."finish_goods"."name", "public"."finish_goods"."ge`
  - 0.0 ms, 0 processed, Index Scan: `SELECT "public"."finish_good_forecast_params"."fg_id", "public"."finish_good_forecast_params"."z_value", "public"."finish_good_forecast_params"."lead_time", "pu`

## Flow: FG issuance reports

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-report:analytics-list | 1 | 200 | 0 | 58.7 | 59.8 | 60.7 | 0.0% | 0/186 samples, peak 0 | 0 | 279.0 | 183.6 | info |
| issuance-report:analytics-list | 10 | 200 | 0 | 92.1 | 105.0 | 108.7 | 0.0% | 0/25 samples, peak 0 | 0 | 278.4 | 665.5 | pass |
| issuance-report:analytics-list | 25 | 200 | 0 | 228.1 | 265.6 | 274.8 | 0.0% | 0/26 samples, peak 0 | 0 | 278.3 | 672.0 | info |
| issuance-report:analytics-summary | 1 | 200 | 0 | 20.6 | 21.2 | 21.8 | 0.0% | 0/66 samples, peak 0 | 0 | 278.0 | 212.9 | info |
| issuance-report:analytics-summary | 10 | 200 | 0 | 62.9 | 79.3 | 93.0 | 0.0% | 0/18 samples, peak 0 | 0 | 278.0 | 584.0 | pass |
| issuance-report:analytics-summary | 25 | 200 | 0 | 147.8 | 169.6 | 177.7 | 0.0% | 0/17 samples, peak 0 | 0 | 278.0 | 588.1 | info |
| issuance-report:rekap-page-1 | 1 | 200 | 0 | 5.8 | 6.1 | 7.4 | 0.0% | 0/19 samples, peak 0 | 0 | 278.8 | 147.0 | info |
| issuance-report:rekap-page-1 | 10 | 200 | 0 | 11.2 | 14.5 | 16.3 | 0.0% | 0/4 samples, peak 0 | 0 | 278.4 | 314.2 | pass |
| issuance-report:rekap-page-1 | 25 | 200 | 0 | 27.0 | 32.7 | 39.5 | 0.0% | 0/4 samples, peak 0 | 0 | 278.5 | 314.9 | info |
| issuance-report:rekap-last | 1 | 200 | 0 | 5.9 | 6.3 | 7.6 | 0.0% | 0/20 samples, peak 0 | 0 | 278.4 | 131.0 | info |
| issuance-report:rekap-last | 10 | 200 | 0 | 11.1 | 14.1 | 16.4 | 0.0% | 0/4 samples, peak 0 | 0 | 278.4 | 298.4 | pass |
| issuance-report:rekap-last | 25 | 200 | 0 | 27.5 | 32.7 | 37.9 | 0.0% | 0/4 samples, peak 0 | 0 | 278.4 | 299.6 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-report:analytics-list | fg_issuances: 1,000,000 | 20 | 264,201 | 3,241 | 0 | 3 | 111.3 | pass |
| issuance-report:analytics-summary | fg_issuances: 1,000,000 | n/a — the response has no item list | 264,201 | 3,260 | 0 | 2 | 65.0 | pass |
| issuance-report:rekap-page-1 | fg_issuances: 1,000,000 | 20 | 22,456 | 539 | 0 | 6 | 45.1 | pass |
| issuance-report:rekap-last | fg_issuances: 1,000,000 | 20 | 22,456 | 547 | 0 | 6 | 38.0 | pass |

#### Query plans

- `issuance-report:analytics-list`: 3 statements
  - 70.8 ms, 262,000 processed, Sort > Hash Join > Seq Scan > Hash > Aggregate > Bitmap Heap Scan > Bitmap Index Scan > CTE Scan > Nested Loop > Subquery Scan > WindowAgg, Seq Scan on finish_goods, finish_good_categories, finish_good_sizes, units: `WITH scope AS ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg LEFT JOIN finish_`
  - 0.2 ms, 2,000 processed, Aggregate > Seq Scan, Seq Scan on finish_goods: `SELECT COUNT(*)::int AS n FROM ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg `
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `issuance-report:analytics-summary`: 2 statements
  - 25.3 ms, 264,000 processed, Aggregate > Gather Merge > Sort > Hash Join > Bitmap Heap Scan > Bitmap Index Scan > Hash > Seq Scan, Seq Scan on finish_goods: `WITH scope AS ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg LEFT JOIN finish_`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `issuance-report:rekap-page-1`: 6 statements
  - 5.1 ms, 22,000 processed, Sort > Aggregate > Hash Join > Bitmap Heap Scan > Bitmap Index Scan > Hash > Seq Scan > CTE Scan > Nested Loop > Result > Limit > WindowAgg, Seq Scan on finish_goods: `WITH filtered AS ( SELECT fg.id, fg.slug, COALESCE(SUM(iss.qty), 0) AS sort_value FROM finish_goods fg INNER JOIN fg_issuances iss ON iss.fg_id = fg.id AND iss.`
  - 0.2 ms, 210 processed, Sort > Nested Loop > Bitmap Heap Scan > Bitmap Index Scan > Memoize > Index Scan: `SELECT "public"."fg_issuances"."id", "public"."fg_issuances"."fg_id", "public"."fg_issuances"."channel_id", "public"."fg_issuances"."year", "public"."fg_issuanc`
  - 0.1 ms, 20 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
- `issuance-report:rekap-last`: 6 statements
  - 5.3 ms, 22,000 processed, Sort > Aggregate > Hash Join > Bitmap Heap Scan > Bitmap Index Scan > Hash > Seq Scan > CTE Scan > Nested Loop > Result > Limit > WindowAgg, Seq Scan on finish_goods: `WITH filtered AS ( SELECT fg.id, fg.slug, COALESCE(SUM(iss.qty), 0) AS sort_value FROM finish_goods fg INNER JOIN fg_issuances iss ON iss.fg_id = fg.id AND iss.`
  - 0.2 ms, 210 processed, Sort > Nested Loop > Bitmap Heap Scan > Bitmap Index Scan > Memoize > Index Scan: `SELECT "public"."fg_issuances"."id", "public"."fg_issuances"."fg_id", "public"."fg_issuances"."channel_id", "public"."fg_issuances"."year", "public"."fg_issuanc`
  - 0.1 ms, 20 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-report:analytics-list | 1 | 200 | 0 | 58.6 | 59.6 | 62.0 | 0.0% | 0/185 samples, peak 0 | 0 | 322.1 | 183.3 | info |
| issuance-report:analytics-list | 10 | 200 | 0 | 94.3 | 113.8 | 124.9 | 0.0% | 0/26 samples, peak 0 | 0 | 321.7 | 668.4 | info |
| issuance-report:analytics-list | 25 | 200 | 0 | 232.5 | 269.1 | 281.4 | 0.0% | 0/25 samples, peak 0 | 0 | 321.7 | 673.0 | info |
| issuance-report:analytics-summary | 1 | 200 | 0 | 20.7 | 21.3 | 21.8 | 0.0% | 0/67 samples, peak 0 | 0 | 321.8 | 193.8 | info |
| issuance-report:analytics-summary | 10 | 200 | 0 | 63.9 | 83.3 | 94.2 | 0.0% | 0/18 samples, peak 0 | 0 | 321.8 | 585.5 | info |
| issuance-report:analytics-summary | 25 | 200 | 0 | 149.8 | 175.4 | 190.1 | 0.0% | 0/18 samples, peak 0 | 0 | 321.8 | 588.6 | info |
| issuance-report:rekap-page-1 | 1 | 200 | 0 | 5.8 | 6.2 | 7.4 | 0.0% | 0/19 samples, peak 0 | 0 | 321.9 | 128.1 | info |
| issuance-report:rekap-page-1 | 10 | 200 | 0 | 11.2 | 14.8 | 17.7 | 0.0% | 0/4 samples, peak 0 | 0 | 322.0 | 294.8 | info |
| issuance-report:rekap-page-1 | 25 | 200 | 0 | 27.3 | 31.8 | 36.4 | 0.0% | 0/4 samples, peak 0 | 0 | 322.0 | 296.7 | info |
| issuance-report:rekap-last | 1 | 200 | 0 | 5.9 | 6.4 | 7.5 | 0.0% | 0/20 samples, peak 0 | 0 | 322.0 | 128.1 | info |
| issuance-report:rekap-last | 10 | 200 | 0 | 10.7 | 14.1 | 15.3 | 0.0% | 0/4 samples, peak 0 | 0 | 322.0 | 294.9 | info |
| issuance-report:rekap-last | 25 | 200 | 0 | 26.7 | 33.9 | 43.3 | 0.0% | 0/4 samples, peak 0 | 0 | 322.0 | 296.3 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-report:analytics-list | fg_issuances: 5,000,000 | 20 | 264,201 | 3,241 | 0 | 3 | 112.4 | info |
| issuance-report:analytics-summary | fg_issuances: 5,000,000 | n/a — the response has no item list | 264,201 | 3,260 | 0 | 2 | 64.3 | info |
| issuance-report:rekap-page-1 | fg_issuances: 5,000,000 | 20 | 22,456 | 542 | 0 | 6 | 46.5 | info |
| issuance-report:rekap-last | fg_issuances: 5,000,000 | 20 | 22,456 | 547 | 0 | 6 | 40.7 | info |

#### Query plans

- `issuance-report:analytics-list`: 3 statements
  - 74.4 ms, 262,000 processed, Sort > Hash Join > Seq Scan > Hash > Aggregate > Bitmap Heap Scan > Bitmap Index Scan > CTE Scan > Nested Loop > Subquery Scan > WindowAgg, Seq Scan on finish_goods, finish_good_categories, finish_good_sizes, units: `WITH scope AS ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg LEFT JOIN finish_`
  - 0.2 ms, 2,000 processed, Aggregate > Seq Scan, Seq Scan on finish_goods: `SELECT COUNT(*)::int AS n FROM ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg `
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `issuance-report:analytics-summary`: 2 statements
  - 25.5 ms, 264,000 processed, Aggregate > Gather Merge > Sort > Hash Join > Bitmap Heap Scan > Bitmap Index Scan > Hash > Seq Scan, Seq Scan on finish_goods: `WITH scope AS ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg LEFT JOIN finish_`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `issuance-report:rekap-page-1`: 6 statements
  - 5.2 ms, 22,000 processed, Sort > Aggregate > Hash Join > Index Scan > Hash > Seq Scan > CTE Scan > Nested Loop > Result > Limit > WindowAgg, Seq Scan on finish_goods: `WITH filtered AS ( SELECT fg.id, fg.slug, COALESCE(SUM(iss.qty), 0) AS sort_value FROM finish_goods fg INNER JOIN fg_issuances iss ON iss.fg_id = fg.id AND iss.`
  - 0.3 ms, 210 processed, Sort > Nested Loop > Bitmap Heap Scan > Bitmap Index Scan > Memoize > Index Scan: `SELECT "public"."fg_issuances"."id", "public"."fg_issuances"."fg_id", "public"."fg_issuances"."channel_id", "public"."fg_issuances"."year", "public"."fg_issuanc`
  - 0.1 ms, 20 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
- `issuance-report:rekap-last`: 6 statements
  - 5.3 ms, 22,000 processed, Sort > Aggregate > Hash Join > Index Scan > Hash > Seq Scan > CTE Scan > Nested Loop > Result > Limit > WindowAgg, Seq Scan on finish_goods: `WITH filtered AS ( SELECT fg.id, fg.slug, COALESCE(SUM(iss.qty), 0) AS sort_value FROM finish_goods fg INNER JOIN fg_issuances iss ON iss.fg_id = fg.id AND iss.`
  - 0.2 ms, 210 processed, Sort > Nested Loop > Bitmap Heap Scan > Bitmap Index Scan > Memoize > Index Scan: `SELECT "public"."fg_issuances"."id", "public"."fg_issuances"."fg_id", "public"."fg_issuances"."channel_id", "public"."fg_issuances"."year", "public"."fg_issuanc`
  - 0.1 ms, 20 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`

## Flow: Outlet SALES grid

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-grid:sales | 1 | 200 | 0 | 58.8 | 66.7 | 68.3 | 0.0% | 0/101 samples, peak 0 | 0 | 290.9 | 139.7 | info |
| outlet-grid:sales | 10 | 200 | 0 | 565.4 | 760.8 | 836.4 | 0.0% | 0/28 samples, peak 0 | 0 | 317.3 | 274.3 | pass |
| outlet-grid:sales | 25 | 200 | 0 | 1378.5 | 1609.5 | 1691.8 | 0.0% | 0/18 samples, peak 0 | 0 | 359.1 | 275.2 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-grid:sales | n/a — the flow reads no fixture table that grows with the size step | 12 | 363 | 11 | 0 | 3 | 92.3 | pass |

#### Query plans

- `outlet-grid:sales`: 3 statements
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE "public"."outlets"."code" IN ($1,$2,$3,$4,$5,`
  - 0.0 ms, 12 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods" WHERE "public"."finish_goods"."`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-grid:sales | 1 | 200 | 0 | 58.0 | 65.8 | 68.8 | 0.0% | 0/101 samples, peak 0 | 0 | 322.7 | 139.2 | info |
| outlet-grid:sales | 10 | 200 | 0 | 552.9 | 742.6 | 800.7 | 0.0% | 0/34 samples, peak 0 | 0 | 328.4 | 272.8 | info |
| outlet-grid:sales | 25 | 200 | 0 | 1358.6 | 1555.8 | 1682.4 | 0.0% | 0/25 samples, peak 0 | 0 | 348.8 | 273.7 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-grid:sales | n/a — the flow reads no fixture table that grows with the size step | 12 | 363 | 11 | 0 | 3 | 109.0 | info |

#### Query plans

- `outlet-grid:sales`: 3 statements
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE "public"."outlets"."code" IN ($1,$2,$3,$4,$5,`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 12 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods" WHERE "public"."finish_goods"."`

## Flow: FG issuance import

### Size 1,000,000 rows, in-process

| Case | Run | Path | Preview ms | Execute ms | Worker ms | Total ms | Rows written | Entries | Lock waits | Runner RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-import:multi-50k | 1 | insert | 93.0 | 38.9 | 10565.6 | 10697.9 | 50,000 | 50,000 | 0/168 samples, peak 0 | 493.4 | pass |
| issuance-import:multi-50k | 2 | update | 65.6 | 41.7 | 19210.1 | 19318.1 | 50,000 | 50,000 | 0/306 samples, peak 0 | 422.8 | pass |
| issuance-import:multi-50k | 3 | update | 69.0 | 34.3 | 19714.7 | 19818.2 | 50,000 | 50,000 | 0/315 samples, peak 0 | 338.5 | pass |
| issuance-import:multi-50k | 4 | update | 74.2 | 33.5 | 13950.2 | 14058.2 | 50,000 | 50,000 | 0/224 samples, peak 0 | 309.9 | pass |
| issuance-import:multi-50k | 5 | update | 65.1 | 36.5 | 4910.3 | 5012.2 | 50,000 | 50,000 | 0/79 samples, peak 0 | 373.7 | pass |

- `issuance-import:multi-50k`: file 212 KB, 50,000 entries; total p50 14058.2 ms, max 19818.2 ms over 5 runs

### Size 5,000,000 rows, in-process

| Case | Run | Path | Preview ms | Execute ms | Worker ms | Total ms | Rows written | Entries | Lock waits | Runner RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-import:multi-50k | 1 | update | 92.4 | 42.8 | 5064.6 | 5200.4 | 50,000 | 50,000 | 0/81 samples, peak 0 | 553.6 | info |
| issuance-import:multi-50k | 2 | update | 86.8 | 34.0 | 5024.5 | 5145.6 | 50,000 | 50,000 | 0/80 samples, peak 0 | 639.7 | info |
| issuance-import:multi-50k | 3 | update | 65.4 | 30.0 | 4985.0 | 5080.8 | 50,000 | 50,000 | 0/80 samples, peak 0 | 459.5 | info |
| issuance-import:multi-50k | 4 | update | 59.9 | 36.3 | 4952.8 | 5049.4 | 50,000 | 50,000 | 0/79 samples, peak 0 | 358.6 | info |
| issuance-import:multi-50k | 5 | update | 59.1 | 31.8 | 4986.0 | 5077.3 | 50,000 | 50,000 | 0/80 samples, peak 0 | 336.4 | info |

- `issuance-import:multi-50k`: file 212 KB, 50,000 entries; total p50 5080.8 ms, max 5200.4 ms over 5 runs

## Flow: Outlet SALES upload

### Size 1,000,000 rows, in-process

| Case | Run | Path | Preview ms | Execute ms | Worker ms | Total ms | Rows written | Entries | Lock waits | Runner RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-upload:sales-50k | 1 | insert | 125.7 | 62.7 | n/a — no worker step | 188.5 | 50,000 | 50,000 | 0/2 samples, peak 0 | 322.0 | pass |
| outlet-upload:sales-50k | 2 | update | 123.3 | 67.8 | n/a — no worker step | 191.1 | 50,000 | 50,000 | 0/2 samples, peak 0 | 398.9 | pass |
| outlet-upload:sales-50k | 3 | update | 113.7 | 61.7 | n/a — no worker step | 175.4 | 50,000 | 50,000 | 0/2 samples, peak 0 | 406.6 | pass |
| outlet-upload:sales-50k | 4 | update | 130.0 | 64.5 | n/a — no worker step | 194.5 | 50,000 | 50,000 | 0/2 samples, peak 0 | 441.4 | pass |
| outlet-upload:sales-50k | 5 | update | 116.0 | 61.6 | n/a — no worker step | 177.6 | 50,000 | 50,000 | 0/2 samples, peak 0 | 386.1 | pass |

- `outlet-upload:sales-50k`: file 4,775 KB, 50,000 entries; total p50 188.5 ms, max 194.5 ms over 5 runs

### Size 5,000,000 rows, in-process

| Case | Run | Path | Preview ms | Execute ms | Worker ms | Total ms | Rows written | Entries | Lock waits | Runner RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-upload:sales-50k | 1 | insert | 124.3 | 76.2 | n/a — no worker step | 200.4 | 50,000 | 50,000 | 0/2 samples, peak 0 | 389.9 | info |
| outlet-upload:sales-50k | 2 | update | 121.3 | 64.8 | n/a — no worker step | 186.1 | 50,000 | 50,000 | 0/2 samples, peak 0 | 434.2 | info |
| outlet-upload:sales-50k | 3 | update | 112.6 | 62.8 | n/a — no worker step | 175.4 | 50,000 | 50,000 | 0/2 samples, peak 0 | 487.6 | info |
| outlet-upload:sales-50k | 4 | update | 121.1 | 62.6 | n/a — no worker step | 183.7 | 50,000 | 50,000 | 0/2 samples, peak 0 | 518.5 | info |
| outlet-upload:sales-50k | 5 | update | 113.1 | 61.8 | n/a — no worker step | 174.9 | 50,000 | 50,000 | 0/2 samples, peak 0 | 479.4 | info |

- `outlet-upload:sales-50k`: file 4,775 KB, 50,000 entries; total p50 183.7 ms, max 200.4 ms over 5 runs

## Integrity and boundary checks

| Size | Check | What it proves | Result | Detail |
| --- | --- | --- | --- | --- |
| 1,000,000, in-process | AC6-window | Page 500 at take=20 returns 200 and page 501 returns 422 | ok | page 500: 200, page 501: 422 |
| 1,000,000, in-process | AC5-rekap-window | Rekap page 501 at take=20 (beyond the list window) returns 400 | ok | page 501: 400 |
| 1,000,000, in-process | AC7-hot-balance | 20 parallel postings on one item: balance = start + posted | ok | start 1, posted 20, end 21, errors 0 |
| 1,000,000, in-process | AC7b-unique-keys | Parallel postings with their own keys create one movement each | ok | postings 20, new movements 20 |
| 1,000,000, in-process | AC7-issuance-import-run-1 | Import run 1: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 1000000 (before 1000000) |
| 1,000,000, in-process | AC7-issuance-import-run-2 | Import run 2: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 1000000 (before 1000000) |
| 1,000,000, in-process | AC7-issuance-import-run-3 | Import run 3: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 1000000 (before 1000000) |
| 1,000,000, in-process | AC7-issuance-import-run-4 | Import run 4: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 1000000 (before 1000000) |
| 1,000,000, in-process | AC7-issuance-import-run-5 | Import run 5: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 1000000 (before 1000000) |
| 1,000,000, in-process | AC9-outlet-upload-run-1 | Upload run 1: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file 48cf9a76dd4d, execute 48cf9a76dd4d, grid 48cf9a76dd4d |
| 1,000,000, in-process | AC9-outlet-upload-run-2 | Upload run 2: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file b33b404e923c, execute b33b404e923c, grid b33b404e923c |
| 1,000,000, in-process | AC9-outlet-upload-run-3 | Upload run 3: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file 220f9d2cca9f, execute 220f9d2cca9f, grid 220f9d2cca9f |
| 1,000,000, in-process | AC9-outlet-upload-run-4 | Upload run 4: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file 63021d7e68be, execute 63021d7e68be, grid 63021d7e68be |
| 1,000,000, in-process | AC9-outlet-upload-run-5 | Upload run 5: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file fbe08031d560, execute fbe08031d560, grid fbe08031d560 |
| 1,000,000, in-process | AC7-hot-balance-case | Hot item balance = start + posted quantities (qty 1 each) | ok | start 21, posted 660, end 681 |
| 1,000,000, in-process | AC7b-keys-stock-write:hot-item | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 1,000,000, in-process | AC7b-keys-stock-write:distinct-items | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 1,000,000, in-process | AC6b-list-values | FG stock list, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 1,000,000, in-process | AC6b-summary-values | FG stock summary, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 1,000,000, in-process | replay-first-result | The replay returns the first result and only the setup posting created a movement | ok | status 200, first movement 1000001341, replay movement 1000001341, new movements 1 |
| 1,000,000, in-process | AB3-no-negative | No balance written by this run is negative | ok | 0 negative balances |
| 1,000,000, http | AC6-window | Page 500 at take=20 returns 200 and page 501 returns 422 | ok | page 500: 200, page 501: 422 |
| 1,000,000, http | AC7-hot-balance | 20 parallel postings on one item: balance = start + posted | ok | start 684, posted 20, end 704, errors 0 |
| 1,000,000, http | AC7b-unique-keys | Parallel postings with their own keys create one movement each | ok | postings 20, new movements 20 |
| 1,000,000, http | AC6b-list-values | FG stock list, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 1,000,000, http | AC6b-summary-values | FG stock summary, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 1,000,000, http | AB3-no-negative | No balance written by this run is negative | ok | 0 negative balances |
| 5,000,000, in-process | AC6-window | Page 500 at take=20 returns 200 and page 501 returns 422 | ok | page 500: 200, page 501: 422 |
| 5,000,000, in-process | AC5-rekap-window | Rekap page 501 at take=20 (beyond the list window) returns 400 | ok | page 501: 400 |
| 5,000,000, in-process | AC7-hot-balance | 20 parallel postings on one item: balance = start + posted | ok | start 724, posted 20, end 744, errors 0 |
| 5,000,000, in-process | AC7b-unique-keys | Parallel postings with their own keys create one movement each | ok | postings 20, new movements 20 |
| 5,000,000, in-process | AC7-issuance-import-run-1 | Import run 1: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 5000000 (before 5000000) |
| 5,000,000, in-process | AC7-issuance-import-run-2 | Import run 2: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 5000000 (before 5000000) |
| 5,000,000, in-process | AC7-issuance-import-run-3 | Import run 3: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 5000000 (before 5000000) |
| 5,000,000, in-process | AC7-issuance-import-run-4 | Import run 4: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 5000000 (before 5000000) |
| 5,000,000, in-process | AC7-issuance-import-run-5 | Import run 5: the import month holds exactly the file quantities; other months unchanged | ok | rows 50000 of 50000, mismatches 0, other months 5000000 (before 5000000) |
| 5,000,000, in-process | AC9-outlet-upload-run-1 | Upload run 1: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file 48cf9a76dd4d, execute 48cf9a76dd4d, grid 48cf9a76dd4d |
| 5,000,000, in-process | AC9-outlet-upload-run-2 | Upload run 2: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file b33b404e923c, execute b33b404e923c, grid b33b404e923c |
| 5,000,000, in-process | AC9-outlet-upload-run-3 | Upload run 3: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file 220f9d2cca9f, execute 220f9d2cca9f, grid 220f9d2cca9f |
| 5,000,000, in-process | AC9-outlet-upload-run-4 | Upload run 4: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file 63021d7e68be, execute 63021d7e68be, grid 63021d7e68be |
| 5,000,000, in-process | AC9-outlet-upload-run-5 | Upload run 5: the stored file holds every source row; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, file fbe08031d560, execute fbe08031d560, grid fbe08031d560 |
| 5,000,000, in-process | AC7-hot-balance-case | Hot item balance = start + posted quantities (qty 1 each) | ok | start 744, posted 660, end 1404 |
| 5,000,000, in-process | AC7b-keys-stock-write:hot-item | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 5,000,000, in-process | AC7b-keys-stock-write:distinct-items | One new movement per posting: every posting used its own key | ok | postings 660, new movements 660 |
| 5,000,000, in-process | AC6b-list-values | FG stock list, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 5,000,000, in-process | AC6b-summary-values | FG stock summary, last page: rows with stock values | ok | 20 of 20 rows have stock |
| 5,000,000, in-process | replay-first-result | The replay returns the first result and only the setup posting created a movement | ok | status 200, first movement 1000002730, replay movement 1000002730, new movements 1 |
| 5,000,000, in-process | AB3-no-negative | No balance written by this run is negative | ok | 0 negative balances |

## Bottleneck candidates

A case is a candidate when its plan has a Seq Scan on a table of 1,000,000 rows or more, or when a read case processes more than 100 times the rows it returns (BR8). The ratio skips write cases and the auth statements (plans that touch only accounts or refresh_tokens). The Seq Scan trigger covers every case. The list is input for a decision: no GitHub issue exists until the user approves a candidate.

### Candidates at 1,000,000 rows, in-process

- `activity-log:page-1` (Activity log, page 1): processed 10,022 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 20,002 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): processed 51,772 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 12,432 rows for 20 returned (limit 2,000)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 8,991 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 10,971 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 8,820 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 10,800 rows for 20 returned (limit 2,000)
- `issuance-report:analytics-list` (Sales analytics list, 12 months, page 1): processed 264,000 rows for 20 returned (limit 2,000)
- `issuance-report:rekap-page-1` (FG issuance rekap, latest month, page 1): processed 22,255 rows for 20 returned (limit 2,000)
- `issuance-report:rekap-last` (FG issuance rekap, latest month, page 100 (last non-empty)): processed 22,255 rows for 20 returned (limit 2,000)

### Candidates at 1,000,000 rows, http

- `fg-stock:list-page-1` (FG stock list, page 1): processed 8,991 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 10,971 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 8,820 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 10,800 rows for 20 returned (limit 2,000)

### Candidates at 5,000,000 rows, in-process

- `activity-log:page-1` (Activity log, page 1): processed 10,022 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 20,002 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): processed 254,070 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 49,300 rows for 20 returned (limit 2,000)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 8,991 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 10,971 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 8,820 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 10,800 rows for 20 returned (limit 2,000)
- `issuance-report:analytics-list` (Sales analytics list, 12 months, page 1): processed 264,000 rows for 20 returned (limit 2,000)
- `issuance-report:rekap-page-1` (FG issuance rekap, latest month, page 1): processed 22,255 rows for 20 returned (limit 2,000)
- `issuance-report:rekap-last` (FG issuance rekap, latest month, page 100 (last non-empty)): processed 22,255 rows for 20 returned (limit 2,000)

## FG stock investigation (added by hand, ADR 0020 §7, AC14)

Run r6 at 1,000,000 rows, same instance and fixture. The `http` run sends `fetch` from the runner process to the API in a child process on 127.0.0.1; the `in-process` run shares one Bun process (raw files `2026-11-28-1000000.json` and `2026-11-28-1000000-http.json`).

| Case | Transport | c=1 p50 ms | c=10 p50 ms | c=25 p50 ms | c=25 p95 ms |
| --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | in-process | 6.4 | 65.4 | 171.4 | 195.2 |
| fg-stock:list-page-1 | http | 9.1 | 66.2 | 172.0 | 192.8 |
| fg-stock:summary-page-1 | in-process | 2.8 | 25.1 | 63.0 | 74.4 |
| fg-stock:summary-page-1 | http | 3.1 | 25.9 | 60.7 | 69.3 |

CPU profile (`bun --cpu-prof-md`, in-process, `fg-stock:list-page-1`, 220 requests at c=25, 1,263 samples of 1 ms; file kept outside the repo). Top frames by self time, grouped:

| Group | Self time | Frames |
| --- | --- | --- |
| pg row decoding | about 11% | `toString` 9.2%, `_handleDataRow`, `parseInteger`, pg-protocol `parse` (total 10.7%) |
| Prisma result mapping | about 9% | `Date` 4.6%, `normalize_timestamp` 2.1%, Prisma client frames |
| Response serialization | 5.4% | `stringify` |
| Service code | about 5% | `pivotStocks` 2.1%, `stock.service.ts` closures |
| Async scheduling (native) | 21.4% | `resume` (promise continuations) |

Cause [Likely]: the cost is CPU inside the API, not the load generator. The `http` transport gives the same latency at every level, and latency grows about linearly with concurrency (about 6–7 ms of CPU per request, one event loop, about 150 requests per second). One page of 20 items reads about 6,800 `fg_stocks` rows into the application (20 items × 170 locations × 2 conditions; EXPLAIN shows 8,991 rows processed), and the driver decodes, Prisma maps (one `Date` per row), and the service pivots each row. The SQL itself takes about 1 ms. The fixture puts a balance row in every location for every item, so production pages with fewer locations per item read fewer rows.

## Notes on run r6 (added by hand)

- Every threshold row is `pass` at 1,000,000 rows, c=10, in-process; every integrity check is `ok`.
- Import variance: at 1,000,000 rows, worker runs 2–4 of the FG issuance import took 14–20 s and run 5 took 5 s; at 5,000,000 rows every run took about 5 s. All runs stay under 60 s. A single run per size is noisy here; repeat before a threshold change.
- The 5,000,000 step reports the FG issuance import run 1 as `update`: the 1,000,000 step had already written the import month, and the growth step does not clear it.
- The outlet SALES grid parses the whole 4.8 MB period file and validates 50,000 rows on every request. It passes at c=10 (p95 761 ms) and reaches p95 1,610 ms at c=25 (`info`). Its cost does not depend on the table size.
- The FG issuance reports stay flat from 1,000,000 to 5,000,000 rows: the sales analytics list reads 264,000 rows (12 months) per request at both sizes, because the window, not the table, bounds it.
