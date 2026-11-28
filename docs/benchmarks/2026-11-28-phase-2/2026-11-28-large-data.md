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
| Fixture load time | 74.2 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 760.1 MB |
| Peak memory (PostgreSQL) | 1444.9 MB |
| Lock waits | 8 of 965 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-28T07:06:19.645Z |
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
| Fixture load time | 1.3 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 234.3 MB |
| Peak memory (PostgreSQL) | n/a — BENCH_PGDATA is not set, so the PostgreSQL pid is unknown |
| Lock waits | 0 of 265 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-28T07:09:40.272Z |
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
| Fixture load time | 336.3 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 505.4 MB |
| Peak memory (PostgreSQL) | 6221.5 MB |
| Lock waits | 6 of 1,708 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-28T07:15:37.317Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

## Flow: Activity log list

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 0.6 | 1.0 | 1.2 | 0.0% | 0/3 samples, peak 0 | 0 | 309.5 | 135.2 | info |
| activity-log:page-1 | 10 | 200 | 0 | 1.4 | 2.1 | 2.5 | 0.0% | 0/1 samples, peak 0 | 0 | 309.6 | 255.8 | pass |
| activity-log:page-1 | 25 | 200 | 0 | 3.5 | 7.3 | 7.8 | 0.0% | 0/1 samples, peak 0 | 0 | 310.0 | 255.9 | info |
| activity-log:page-500 | 1 | 200 | 0 | 2.0 | 2.1 | 3.6 | 0.0% | 0/7 samples, peak 0 | 0 | 309.8 | 152.1 | info |
| activity-log:page-500 | 10 | 200 | 0 | 4.8 | 6.6 | 7.4 | 0.0% | 0/2 samples, peak 0 | 0 | 309.8 | 273.2 | pass |
| activity-log:page-500 | 25 | 200 | 0 | 11.5 | 15.3 | 15.8 | 0.0% | 0/2 samples, peak 0 | 0 | 309.9 | 273.1 | info |
| activity-log:search-description | 1 | 200 | 0 | 18.7 | 21.4 | 24.0 | 0.0% | 0/60 samples, peak 0 | 0 | 309.0 | 467.3 | info |
| activity-log:search-description | 10 | 200 | 0 | 29.7 | 36.7 | 41.7 | 0.0% | 0/9 samples, peak 0 | 0 | 309.1 | 1443.8 | pass |
| activity-log:search-description | 25 | 200 | 0 | 80.6 | 95.9 | 99.9 | 0.0% | 0/10 samples, peak 0 | 0 | 309.1 | 1444.9 | info |
| activity-log:search-email | 1 | 200 | 0 | 29.7 | 31.7 | 37.5 | 0.0% | 0/94 samples, peak 0 | 0 | 309.2 | 359.4 | info |
| activity-log:search-email | 10 | 200 | 0 | 41.7 | 50.6 | 60.4 | 0.0% | 0/12 samples, peak 0 | 0 | 309.2 | 982.9 | pass |
| activity-log:search-email | 25 | 200 | 0 | 112.5 | 154.8 | 172.7 | 0.0% | 0/13 samples, peak 0 | 0 | 309.2 | 985.8 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 1,000,000 | 20 | 10,224 | 66 | 0 | 3 | 18.2 | pass |
| activity-log:page-500 | logging_activities: 1,000,000 | 20 | 20,203 | 888 | 0 | 3 | 8.0 | pass |
| activity-log:search-description | logging_activities: 1,000,000 | 20 | 51,973 | 14,034 | 0 | 3 | 35.1 | pass |
| activity-log:search-email | logging_activities: 1,000,000 | 20 | 12,633 | 9,693 | 0 | 3 | 64.9 | pass |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.1 ms, 22 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:page-500`: 3 statements
  - 2.1 ms, 10,001 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 26.6 ms, 49,951 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 0.6 ms, 1,821 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 30.8 ms, 8,888 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 0.8 ms, 3,544 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 0.6 | 0.7 | 0.9 | 0.0% | 0/2 samples, peak 0 | 0 | 341.5 | 135.3 | info |
| activity-log:page-1 | 10 | 200 | 0 | 1.4 | 2.0 | 2.5 | 0.0% | 0/1 samples, peak 0 | 0 | 341.9 | 255.5 | info |
| activity-log:page-1 | 25 | 200 | 0 | 3.3 | 4.2 | 4.9 | 0.0% | 0/1 samples, peak 0 | 0 | 342.6 | 255.9 | info |
| activity-log:page-500 | 1 | 200 | 0 | 1.8 | 1.9 | 2.0 | 0.0% | 0/6 samples, peak 0 | 0 | 341.7 | 152.3 | info |
| activity-log:page-500 | 10 | 200 | 0 | 4.2 | 6.0 | 6.8 | 0.0% | 0/2 samples, peak 0 | 0 | 342.0 | 274.1 | info |
| activity-log:page-500 | 25 | 200 | 0 | 10.1 | 12.2 | 13.8 | 0.0% | 0/2 samples, peak 0 | 0 | 342.1 | 274.2 | info |
| activity-log:search-description | 1 | 200 | 0 | 99.7 | 106.2 | 112.0 | 0.0% | 0/310 samples, peak 0 | 0 | 341.4 | 1803.0 | info |
| activity-log:search-description | 10 | 200 | 0 | 169.2 | 204.5 | 216.3 | 0.0% | 0/46 samples, peak 0 | 0 | 339.0 | 6217.8 | info |
| activity-log:search-description | 25 | 200 | 0 | 439.7 | 524.4 | 554.8 | 0.0% | 0/48 samples, peak 0 | 0 | 338.3 | 6221.5 | info |
| activity-log:search-email | 1 | 200 | 0 | 150.5 | 156.2 | 173.6 | 0.0% | 0/464 samples, peak 0 | 0 | 338.3 | 1254.8 | info |
| activity-log:search-email | 10 | 200 | 0 | 217.0 | 243.9 | 266.0 | 0.0% | 0/58 samples, peak 0 | 0 | 337.4 | 3882.4 | info |
| activity-log:search-email | 25 | 200 | 0 | 493.8 | 633.4 | 668.1 | 0.0% | 0/54 samples, peak 0 | 0 | 338.1 | 3885.7 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 5,000,000 | 20 | 10,224 | 70 | 0 | 3 | 32.8 | info |
| activity-log:page-500 | logging_activities: 5,000,000 | 20 | 20,203 | 1,601 | 0 | 3 | 16.2 | info |
| activity-log:search-description | logging_activities: 5,000,000 | 20 | 254,271 | 67,351 | 0 | 3 | 343.3 | info |
| activity-log:search-email | logging_activities: 5,000,000 | 20 | 49,501 | 45,920 | 0 | 3 | 571.8 | info |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 0.9 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 22 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:page-500`: 3 statements
  - 2.1 ms, 10,001 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.8 ms, 10,001 processed, Aggregate > Limit > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 ORDER BY "public"."logging_activit`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 129.5 ms, 250,845 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 1.1 ms, 3,225 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 153.6 ms, 44,352 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 1.2 ms, 4,948 processed, Limit > Incremental Sort > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

## Flow: Parallel stock posting

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 2.2 | 3.5 | 5.6 | 0.0% | 0/8 samples, peak 0 | 0 | 309.1 | 994.5 | info |
| stock-write:hot-item | 10 | 200 | 0 | 12.2 | 15.5 | 18.3 | 0.0% | 3/4 samples, peak 8 | 0 | 308.7 | 1047.7 | pass |
| stock-write:hot-item | 25 | 200 | 0 | 46.4 | 75.3 | 81.7 | 0.0% | 5/6 samples, peak 9 | 0 | 309.0 | 1058.7 | info |
| stock-write:distinct-items | 1 | 200 | 0 | 3.3 | 5.7 | 8.2 | 0.0% | 0/11 samples, peak 0 | 0 | 309.3 | 1074.4 | info |
| stock-write:distinct-items | 10 | 200 | 0 | 12.3 | 22.2 | 25.0 | 0.0% | 0/4 samples, peak 0 | 0 | 351.8 | 1105.4 | pass |
| stock-write:distinct-items | 25 | 200 | 0 | 20.9 | 31.7 | 33.1 | 0.0% | 0/3 samples, peak 0 | 0 | 368.6 | 1127.9 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 359 | 183 | 0 | 14 | n/a — write flow, no cold run | pass |
| stock-write:distinct-items | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 359 | 110 | 1 | 14 | n/a — write flow, no cold run | pass |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
- `stock-write:distinct-items`: 14 statements
  - 0.3 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 1.8 | 2.9 | 3.6 | 0.0% | 0/7 samples, peak 0 | 0 | 340.8 | 3895.8 | info |
| stock-write:hot-item | 10 | 200 | 0 | 11.2 | 14.8 | 16.5 | 0.0% | 3/4 samples, peak 8 | 0 | 339.6 | 3954.8 | info |
| stock-write:hot-item | 25 | 200 | 0 | 24.6 | 35.8 | 39.5 | 0.0% | 3/4 samples, peak 8 | 0 | 339.5 | 3965.6 | info |
| stock-write:distinct-items | 1 | 200 | 0 | 2.1 | 3.2 | 4.1 | 0.0% | 0/7 samples, peak 0 | 0 | 339.8 | 3981.7 | info |
| stock-write:distinct-items | 10 | 200 | 0 | 7.3 | 10.8 | 11.8 | 0.0% | 0/3 samples, peak 0 | 0 | 339.6 | 4026.1 | info |
| stock-write:distinct-items | 25 | 200 | 0 | 17.7 | 23.6 | 27.0 | 0.0% | 0/3 samples, peak 0 | 0 | 339.8 | 4054.7 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 205 | 0 | 14 | n/a — write flow, no cold run | info |
| stock-write:distinct-items | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 133 | 4 | 14 | n/a — write flow, no cold run | info |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
- `stock-write:distinct-items`: 14 statements
  - 1.3 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `

## Flow: FG stock list and summary

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 7.2 | 13.7 | 22.0 | 0.0% | 0/24 samples, peak 0 | 0 | 570.7 | 186.4 | info |
| fg-stock:list-page-1 | 10 | 200 | 0 | 72.4 | 95.1 | 113.5 | 0.0% | 0/14 samples, peak 0 | 0 | 672.4 | 235.1 | pass |
| fg-stock:list-page-1 | 25 | 200 | 0 | 185.8 | 209.1 | 222.3 | 0.0% | 0/12 samples, peak 0 | 0 | 515.4 | 234.6 | info |
| fg-stock:list-last | 1 | 200 | 0 | 6.8 | 9.1 | 9.5 | 0.0% | 0/22 samples, peak 0 | 0 | 469.4 | 169.9 | info |
| fg-stock:list-last | 10 | 200 | 0 | 63.5 | 83.9 | 95.7 | 0.0% | 0/12 samples, peak 0 | 0 | 665.7 | 301.4 | pass |
| fg-stock:list-last | 25 | 200 | 0 | 168.5 | 203.8 | 218.7 | 0.0% | 0/12 samples, peak 0 | 0 | 558.9 | 301.5 | info |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 3.2 | 4.9 | 7.0 | 0.0% | 0/11 samples, peak 0 | 0 | 409.4 | 151.0 | info |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 26.8 | 36.0 | 39.1 | 0.0% | 0/7 samples, peak 0 | 0 | 408.7 | 293.7 | pass |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 68.2 | 79.4 | 82.3 | 0.0% | 0/6 samples, peak 0 | 0 | 402.9 | 295.3 | info |
| fg-stock:summary-last | 1 | 200 | 0 | 3.1 | 4.9 | 5.6 | 0.0% | 0/11 samples, peak 0 | 0 | 393.9 | 149.5 | info |
| fg-stock:summary-last | 10 | 200 | 0 | 25.8 | 34.8 | 40.9 | 0.0% | 0/7 samples, peak 0 | 0 | 380.8 | 293.8 | pass |
| fg-stock:summary-last | 25 | 200 | 0 | 67.7 | 81.5 | 85.7 | 0.0% | 0/5 samples, peak 0 | 0 | 406.6 | 294.8 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 1,000,000 | 20 | 9,192 | 440 | 0 | 7 | 35.9 | pass |
| fg-stock:list-last | fg_stocks: 1,000,000 | 20 | 11,172 | 469 | 0 | 7 | 57.1 | pass |
| fg-stock:summary-page-1 | fg_stocks: 1,000,000 | 20 | 9,021 | 429 | 0 | 5 | 14.1 | pass |
| fg-stock:summary-last | fg_stocks: 1,000,000 | 20 | 11,001 | 462 | 0 | 5 | 34.2 | pass |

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
| fg-stock:list-page-1 | 1 | 200 | 0 | 9.1 | 11.3 | 11.8 | 0.0% | 0/37 samples, peak 0 | 0 | 140.7 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-page-1 | 10 | 200 | 0 | 67.2 | 80.2 | 89.2 | 0.0% | 0/27 samples, peak 0 | 0 | 202.5 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-page-1 | 25 | 200 | 0 | 178.7 | 204.8 | 213.6 | 0.0% | 0/29 samples, peak 0 | 0 | 178.8 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-last | 1 | 200 | 0 | 9.4 | 12.2 | 14.4 | 0.0% | 0/39 samples, peak 0 | 0 | 216.3 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-last | 10 | 200 | 0 | 65.5 | 84.4 | 91.5 | 0.0% | 0/27 samples, peak 0 | 0 | 219.5 | n/a — PostgreSQL pid unknown | info |
| fg-stock:list-last | 25 | 200 | 0 | 172.8 | 200.2 | 209.0 | 0.0% | 0/28 samples, peak 0 | 0 | 234.3 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 3.1 | 5.0 | 5.2 | 0.0% | 0/13 samples, peak 0 | 0 | 214.3 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 31.2 | 95.4 | 136.6 | 0.0% | 0/16 samples, peak 0 | 0 | 214.8 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 82.1 | 110.4 | 114.2 | 0.0% | 0/14 samples, peak 0 | 0 | 125.6 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-last | 1 | 200 | 0 | 3.0 | 4.8 | 5.1 | 0.0% | 0/13 samples, peak 0 | 0 | 126.1 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-last | 10 | 200 | 0 | 25.7 | 35.6 | 38.5 | 0.0% | 0/11 samples, peak 0 | 0 | 125.9 | n/a — PostgreSQL pid unknown | info |
| fg-stock:summary-last | 25 | 200 | 0 | 64.6 | 72.9 | 77.6 | 0.0% | 0/11 samples, peak 0 | 0 | 125.9 | n/a — PostgreSQL pid unknown | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 1,000,000 | 20 | 9,192 | 440 | 0 | 7 | n/a — BENCH_PGDATA is not set, so PostgreSQL is not restarted | info |
| fg-stock:list-last | fg_stocks: 1,000,000 | 20 | 11,172 | 469 | 0 | 7 | n/a — BENCH_PGDATA is not set, so PostgreSQL is not restarted | info |
| fg-stock:summary-page-1 | fg_stocks: 1,000,000 | 20 | 9,021 | 429 | 0 | 5 | n/a — BENCH_PGDATA is not set, so PostgreSQL is not restarted | info |
| fg-stock:summary-last | fg_stocks: 1,000,000 | 20 | 11,001 | 462 | 0 | 5 | n/a — BENCH_PGDATA is not set, so PostgreSQL is not restarted | info |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 0.9 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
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

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.5 | 8.8 | 9.9 | 0.0% | 0/21 samples, peak 0 | 0 | 398.5 | 180.8 | info |
| fg-stock:list-page-1 | 10 | 200 | 0 | 64.7 | 85.4 | 94.4 | 0.0% | 0/13 samples, peak 0 | 0 | 433.2 | 309.9 | info |
| fg-stock:list-page-1 | 25 | 200 | 0 | 162.4 | 183.1 | 188.3 | 0.0% | 0/11 samples, peak 0 | 0 | 376.2 | 310.0 | info |
| fg-stock:list-last | 1 | 200 | 0 | 6.7 | 9.1 | 9.9 | 0.0% | 0/22 samples, peak 0 | 0 | 363.6 | 165.8 | info |
| fg-stock:list-last | 10 | 200 | 0 | 63.9 | 79.1 | 85.2 | 0.0% | 0/13 samples, peak 0 | 0 | 359.8 | 296.2 | info |
| fg-stock:list-last | 25 | 200 | 0 | 168.7 | 183.3 | 192.0 | 0.0% | 0/10 samples, peak 0 | 0 | 353.8 | 296.2 | info |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 2.9 | 4.4 | 5.1 | 0.0% | 0/10 samples, peak 0 | 0 | 337.7 | 144.9 | info |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 27.0 | 37.0 | 40.6 | 0.0% | 0/7 samples, peak 0 | 0 | 339.1 | 287.7 | info |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 64.9 | 75.5 | 82.7 | 0.0% | 0/6 samples, peak 0 | 0 | 339.4 | 288.2 | info |
| fg-stock:summary-last | 1 | 200 | 0 | 3.1 | 4.9 | 5.8 | 0.0% | 0/11 samples, peak 0 | 0 | 352.7 | 145.4 | info |
| fg-stock:summary-last | 10 | 200 | 0 | 26.5 | 39.5 | 43.5 | 0.0% | 0/7 samples, peak 0 | 0 | 351.9 | 289.8 | info |
| fg-stock:summary-last | 25 | 200 | 0 | 64.2 | 77.9 | 83.8 | 0.0% | 0/6 samples, peak 0 | 0 | 341.0 | 290.9 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 5,000,000 | 20 | 9,192 | 6,862 | 0 | 7 | 90.6 | info |
| fg-stock:list-last | fg_stocks: 5,000,000 | 20 | 11,172 | 6,867 | 0 | 7 | 45.3 | info |
| fg-stock:summary-page-1 | fg_stocks: 5,000,000 | 20 | 9,021 | 6,851 | 0 | 5 | 29.9 | info |
| fg-stock:summary-last | fg_stocks: 5,000,000 | 20 | 11,001 | 6,860 | 0 | 5 | 32.4 | info |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 1.4 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE ("public"."outlets"."id" IN ($1,$2,$3,$4,$5,$`
- `fg-stock:list-last`: 7 statements
  - 1.2 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
- `fg-stock:summary-page-1`: 5 statements
  - 1.0 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `fg-stock:summary-last`: 5 statements
  - 1.0 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`

## Flow: Idempotency replay lookup

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.3 | 0.5 | 0.8 | 0.0% | 0/2 samples, peak 0 | 0 | 437.2 | 303.2 | info |
| idempotency-replay:replay | 10 | 200 | 0 | 1.9 | 5.5 | 7.8 | 0.0% | 0/1 samples, peak 0 | 0 | 496.5 | 309.0 | pass |
| idempotency-replay:replay | 25 | 200 | 0 | 25.6 | 111.3 | 119.5 | 0.0% | 0/2 samples, peak 0 | 0 | 650.0 | 253.2 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 1,000,000 | 1 | 354 | 21 | 0 | 5 | n/a — write flow, no cold run | pass |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code" FROM "public"."finish_goods" WHERE ("public"."finish_goods"."id" = $1 AND 1=1) LIMIT $2 OFFS`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.3 | 0.5 | 0.7 | 0.0% | 0/2 samples, peak 0 | 0 | 341.2 | 300.1 | info |
| idempotency-replay:replay | 10 | 200 | 0 | 1.6 | 2.4 | 2.9 | 0.0% | 0/1 samples, peak 0 | 0 | 340.8 | 305.6 | info |
| idempotency-replay:replay | 25 | 200 | 0 | 4.0 | 7.1 | 7.9 | 0.0% | 0/1 samples, peak 0 | 0 | 340.2 | 305.7 | info |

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
| fg-detail:hot | 1 | 200 | 0 | 0.7 | 1.3 | 3.0 | 0.0% | 0/3 samples, peak 0 | 0 | 690.8 | 178.7 | info |
| fg-detail:hot | 10 | 200 | 0 | 2.3 | 4.7 | 5.3 | 0.0% | 0/1 samples, peak 0 | 0 | 689.5 | 247.4 | pass |
| fg-detail:hot | 25 | 200 | 0 | 6.0 | 7.4 | 8.5 | 0.0% | 0/1 samples, peak 0 | 0 | 694.0 | 248.0 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-detail:hot | n/a — the flow reads no fixture table that grows with the size step | n/a — the response has no item list | 202 | 12 | 0 | 8 | 27.7 | pass |

#### Query plans

- `fg-detail:hot`: 8 statements
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code", "public"."finish_goods"."slug", "public"."finish_goods"."name", "public"."finish_goods"."ge`
  - 0.0 ms, 0 processed, Index Scan: `SELECT "public"."finish_good_forecast_params"."fg_id", "public"."finish_good_forecast_params"."z_value", "public"."finish_good_forecast_params"."lead_time", "pu`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-detail:hot | 1 | 200 | 0 | 0.4 | 0.6 | 1.1 | 0.0% | 0/2 samples, peak 0 | 0 | 337.0 | 178.4 | info |
| fg-detail:hot | 10 | 200 | 0 | 1.8 | 2.6 | 4.5 | 0.0% | 0/1 samples, peak 0 | 0 | 337.0 | 247.1 | info |
| fg-detail:hot | 25 | 200 | 0 | 4.5 | 8.4 | 9.0 | 0.0% | 0/1 samples, peak 0 | 0 | 337.2 | 247.8 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-detail:hot | n/a — the flow reads no fixture table that grows with the size step | n/a — the response has no item list | 202 | 12 | 0 | 8 | 28.2 | info |

#### Query plans

- `fg-detail:hot`: 8 statements
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code", "public"."finish_goods"."slug", "public"."finish_goods"."name", "public"."finish_goods"."ge`
  - 0.0 ms, 0 processed, Index Scan: `SELECT "public"."finish_good_forecast_params"."fg_id", "public"."finish_good_forecast_params"."z_value", "public"."finish_good_forecast_params"."lead_time", "pu`

## Flow: FG issuance reports

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-report:analytics-list | 1 | 200 | 0 | 59.7 | 72.1 | 86.4 | 0.0% | 0/187 samples, peak 0 | 0 | 381.9 | 184.3 | info |
| issuance-report:analytics-list | 10 | 200 | 0 | 99.4 | 148.3 | 195.1 | 0.0% | 0/30 samples, peak 0 | 0 | 382.1 | 620.7 | pass |
| issuance-report:analytics-list | 25 | 200 | 0 | 268.2 | 337.3 | 357.9 | 0.0% | 0/29 samples, peak 0 | 0 | 389.1 | 623.1 | info |
| issuance-report:analytics-summary | 1 | 200 | 0 | 21.1 | 27.7 | 39.2 | 0.0% | 0/68 samples, peak 0 | 0 | 386.7 | 213.5 | info |
| issuance-report:analytics-summary | 10 | 200 | 0 | 66.6 | 92.1 | 102.5 | 0.0% | 0/19 samples, peak 0 | 0 | 390.8 | 585.8 | pass |
| issuance-report:analytics-summary | 25 | 200 | 0 | 156.3 | 181.1 | 201.1 | 0.0% | 0/18 samples, peak 0 | 0 | 392.2 | 587.6 | info |
| issuance-report:rekap-page-1 | 1 | 200 | 0 | 5.8 | 6.8 | 8.0 | 0.0% | 0/19 samples, peak 0 | 0 | 437.5 | 146.7 | info |
| issuance-report:rekap-page-1 | 10 | 200 | 0 | 11.0 | 18.6 | 21.8 | 0.0% | 0/4 samples, peak 0 | 0 | 401.4 | 315.8 | pass |
| issuance-report:rekap-page-1 | 25 | 200 | 0 | 29.6 | 37.4 | 40.2 | 0.0% | 0/4 samples, peak 0 | 0 | 401.2 | 316.5 | info |
| issuance-report:rekap-last | 1 | 200 | 0 | 5.9 | 6.4 | 7.4 | 0.0% | 0/19 samples, peak 0 | 0 | 399.9 | 130.7 | info |
| issuance-report:rekap-last | 10 | 200 | 0 | 12.2 | 17.0 | 18.7 | 0.0% | 0/4 samples, peak 0 | 0 | 474.2 | 298.4 | pass |
| issuance-report:rekap-last | 25 | 200 | 0 | 36.2 | 94.9 | 97.8 | 0.0% | 0/5 samples, peak 0 | 0 | 648.1 | 299.5 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-report:analytics-list | fg_issuances: 1,000,000 | 20 | 264,201 | 3,241 | 0 | 3 | 120.2 | pass |
| issuance-report:analytics-summary | fg_issuances: 1,000,000 | n/a — the response has no item list | 264,201 | 3,260 | 0 | 2 | 60.0 | pass |
| issuance-report:rekap-page-1 | fg_issuances: 1,000,000 | 20 | 22,456 | 539 | 0 | 6 | 32.4 | pass |
| issuance-report:rekap-last | fg_issuances: 1,000,000 | 20 | 22,456 | 547 | 0 | 6 | 36.4 | pass |

#### Query plans

- `issuance-report:analytics-list`: 3 statements
  - 71.9 ms, 262,000 processed, Sort > Hash Join > Seq Scan > Hash > Aggregate > Bitmap Heap Scan > Bitmap Index Scan > CTE Scan > Nested Loop > Subquery Scan > WindowAgg, Seq Scan on finish_goods, finish_good_categories, finish_good_sizes, units: `WITH scope AS ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg LEFT JOIN finish_`
  - 0.2 ms, 2,000 processed, Aggregate > Seq Scan, Seq Scan on finish_goods: `SELECT COUNT(*)::int AS n FROM ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg `
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `issuance-report:analytics-summary`: 2 statements
  - 25.9 ms, 264,000 processed, Aggregate > Gather Merge > Sort > Hash Join > Bitmap Heap Scan > Bitmap Index Scan > Hash > Seq Scan, Seq Scan on finish_goods: `WITH scope AS ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg LEFT JOIN finish_`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `issuance-report:rekap-page-1`: 6 statements
  - 5.2 ms, 22,000 processed, Sort > Aggregate > Hash Join > Bitmap Heap Scan > Bitmap Index Scan > Hash > Seq Scan > CTE Scan > Nested Loop > Result > Limit > WindowAgg, Seq Scan on finish_goods: `WITH filtered AS ( SELECT fg.id, fg.slug, COALESCE(SUM(iss.qty), 0) AS sort_value FROM finish_goods fg INNER JOIN fg_issuances iss ON iss.fg_id = fg.id AND iss.`
  - 0.2 ms, 210 processed, Sort > Nested Loop > Bitmap Heap Scan > Bitmap Index Scan > Memoize > Index Scan: `SELECT "public"."fg_issuances"."id", "public"."fg_issuances"."fg_id", "public"."fg_issuances"."channel_id", "public"."fg_issuances"."year", "public"."fg_issuanc`
  - 0.1 ms, 20 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
- `issuance-report:rekap-last`: 6 statements
  - 5.4 ms, 22,000 processed, Sort > Aggregate > Hash Join > Bitmap Heap Scan > Bitmap Index Scan > Hash > Seq Scan > CTE Scan > Nested Loop > Result > Limit > WindowAgg, Seq Scan on finish_goods: `WITH filtered AS ( SELECT fg.id, fg.slug, COALESCE(SUM(iss.qty), 0) AS sort_value FROM finish_goods fg INNER JOIN fg_issuances iss ON iss.fg_id = fg.id AND iss.`
  - 0.2 ms, 210 processed, Sort > Nested Loop > Bitmap Heap Scan > Bitmap Index Scan > Memoize > Index Scan: `SELECT "public"."fg_issuances"."id", "public"."fg_issuances"."fg_id", "public"."fg_issuances"."channel_id", "public"."fg_issuances"."year", "public"."fg_issuanc`
  - 0.1 ms, 20 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-report:analytics-list | 1 | 200 | 0 | 59.8 | 63.3 | 65.4 | 0.0% | 0/184 samples, peak 0 | 0 | 337.2 | 184.0 | info |
| issuance-report:analytics-list | 10 | 200 | 0 | 98.4 | 121.3 | 131.9 | 0.0% | 0/27 samples, peak 0 | 0 | 336.7 | 668.5 | info |
| issuance-report:analytics-list | 25 | 200 | 0 | 234.9 | 277.7 | 305.2 | 0.0% | 0/26 samples, peak 0 | 0 | 336.6 | 672.5 | info |
| issuance-report:analytics-summary | 1 | 200 | 0 | 21.1 | 21.9 | 23.3 | 0.0% | 0/65 samples, peak 0 | 0 | 336.7 | 214.3 | info |
| issuance-report:analytics-summary | 10 | 200 | 0 | 64.7 | 80.9 | 90.0 | 0.0% | 0/18 samples, peak 0 | 0 | 336.8 | 585.5 | info |
| issuance-report:analytics-summary | 25 | 200 | 0 | 157.6 | 186.3 | 197.7 | 0.0% | 0/18 samples, peak 0 | 0 | 336.8 | 585.5 | info |
| issuance-report:rekap-page-1 | 1 | 200 | 0 | 5.8 | 6.6 | 7.3 | 0.0% | 0/19 samples, peak 0 | 0 | 337.3 | 144.3 | info |
| issuance-report:rekap-page-1 | 10 | 200 | 0 | 11.8 | 15.6 | 18.2 | 0.0% | 0/4 samples, peak 0 | 0 | 337.3 | 312.4 | info |
| issuance-report:rekap-page-1 | 25 | 200 | 0 | 30.0 | 37.6 | 42.7 | 0.0% | 0/4 samples, peak 0 | 0 | 337.4 | 313.1 | info |
| issuance-report:rekap-last | 1 | 200 | 0 | 5.9 | 6.3 | 7.5 | 0.0% | 0/19 samples, peak 0 | 0 | 337.3 | 127.8 | info |
| issuance-report:rekap-last | 10 | 200 | 0 | 11.5 | 15.6 | 16.4 | 0.0% | 0/4 samples, peak 0 | 0 | 337.3 | 294.6 | info |
| issuance-report:rekap-last | 25 | 200 | 0 | 28.3 | 36.6 | 43.9 | 0.0% | 0/4 samples, peak 0 | 0 | 337.3 | 295.9 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-report:analytics-list | fg_issuances: 5,000,000 | 20 | 264,201 | 3,241 | 0 | 3 | 106.8 | info |
| issuance-report:analytics-summary | fg_issuances: 5,000,000 | n/a — the response has no item list | 264,201 | 3,260 | 0 | 2 | 63.1 | info |
| issuance-report:rekap-page-1 | fg_issuances: 5,000,000 | 20 | 22,456 | 542 | 0 | 6 | 49.3 | info |
| issuance-report:rekap-last | fg_issuances: 5,000,000 | 20 | 22,456 | 547 | 0 | 6 | 44.6 | info |

#### Query plans

- `issuance-report:analytics-list`: 3 statements
  - 72.4 ms, 262,000 processed, Sort > Hash Join > Seq Scan > Hash > Aggregate > Bitmap Heap Scan > Bitmap Index Scan > CTE Scan > Nested Loop > Subquery Scan > WindowAgg, Seq Scan on finish_goods, finish_good_categories, finish_good_sizes, units: `WITH scope AS ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg LEFT JOIN finish_`
  - 0.2 ms, 2,000 processed, Aggregate > Seq Scan, Seq Scan on finish_goods: `SELECT COUNT(*)::int AS n FROM ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg `
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `issuance-report:analytics-summary`: 2 statements
  - 25.8 ms, 264,000 processed, Aggregate > Gather Merge > Sort > Hash Join > Bitmap Heap Scan > Bitmap Index Scan > Hash > Seq Scan, Seq Scan on finish_goods: `WITH scope AS ( SELECT fg.id, fg.slug, fg.code, fg.name, c.name AS category_name, sz.size AS fg_size, u.name AS unit_name FROM finish_goods fg LEFT JOIN finish_`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `issuance-report:rekap-page-1`: 6 statements
  - 5.1 ms, 22,000 processed, Sort > Aggregate > Hash Join > Index Scan > Hash > Seq Scan > CTE Scan > Nested Loop > Result > Limit > WindowAgg, Seq Scan on finish_goods: `WITH filtered AS ( SELECT fg.id, fg.slug, COALESCE(SUM(iss.qty), 0) AS sort_value FROM finish_goods fg INNER JOIN fg_issuances iss ON iss.fg_id = fg.id AND iss.`
  - 0.2 ms, 210 processed, Sort > Nested Loop > Bitmap Heap Scan > Bitmap Index Scan > Memoize > Index Scan: `SELECT "public"."fg_issuances"."id", "public"."fg_issuances"."fg_id", "public"."fg_issuances"."channel_id", "public"."fg_issuances"."year", "public"."fg_issuanc`
  - 0.1 ms, 20 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`
- `issuance-report:rekap-last`: 6 statements
  - 5.4 ms, 22,000 processed, Sort > Aggregate > Hash Join > Index Scan > Hash > Seq Scan > CTE Scan > Nested Loop > Result > Limit > WindowAgg, Seq Scan on finish_goods: `WITH filtered AS ( SELECT fg.id, fg.slug, COALESCE(SUM(iss.qty), 0) AS sort_value FROM finish_goods fg INNER JOIN fg_issuances iss ON iss.fg_id = fg.id AND iss.`
  - 0.2 ms, 210 processed, Sort > Nested Loop > Bitmap Heap Scan > Bitmap Index Scan > Memoize > Index Scan: `SELECT "public"."fg_issuances"."id", "public"."fg_issuances"."fg_id", "public"."fg_issuances"."channel_id", "public"."fg_issuances"."year", "public"."fg_issuanc`
  - 0.1 ms, 20 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name", "public"."finish_goods"."up`

## Flow: Outlet SALES grid

### Size 1,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-grid:sales | 1 | 200 | 0 | 59.3 | 69.2 | 73.0 | 0.0% | 0/101 samples, peak 0 | 0 | 673.6 | 139.1 | info |
| outlet-grid:sales | 10 | 200 | 0 | 574.0 | 718.7 | 797.8 | 0.0% | 0/31 samples, peak 0 | 0 | 760.1 | 224.0 | pass |
| outlet-grid:sales | 25 | 200 | 0 | 1400.6 | 1592.4 | 1665.5 | 0.0% | 0/24 samples, peak 0 | 0 | 742.8 | 218.2 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-grid:sales | n/a — the flow reads no fixture table that grows with the size step | 12 | 363 | 11 | 0 | 3 | 79.2 | pass |

#### Query plans

- `outlet-grid:sales`: 3 statements
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE "public"."outlets"."code" IN ($1,$2,$3,$4,$5,`
  - 0.0 ms, 12 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods" WHERE "public"."finish_goods"."`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

### Size 5,000,000 rows, in-process

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-grid:sales | 1 | 200 | 0 | 58.4 | 66.6 | 68.4 | 0.0% | 0/101 samples, peak 0 | 0 | 376.2 | 139.3 | info |
| outlet-grid:sales | 10 | 200 | 0 | 561.8 | 739.7 | 788.9 | 0.0% | 0/27 samples, peak 0 | 0 | 505.4 | 273.0 | info |
| outlet-grid:sales | 25 | 200 | 0 | 1368.4 | 1638.0 | 1790.5 | 0.0% | 0/21 samples, peak 0 | 0 | 413.7 | 273.4 | info |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-grid:sales | n/a — the flow reads no fixture table that grows with the size step | 12 | 363 | 11 | 0 | 3 | 90.9 | info |

#### Query plans

- `outlet-grid:sales`: 3 statements
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE "public"."outlets"."code" IN ($1,$2,$3,$4,$5,`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 12 processed, Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods" WHERE "public"."finish_goods"."`

## Flow: FG issuance import

### Size 1,000,000 rows, in-process

| Case | Run | Path | Preview ms | Execute ms | Worker ms | Total ms | Rows written | Entries | Lock waits | Runner RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-import:multi-50k | 1 | insert | 92.0 | 48.2 | 10760.9 | 10901.7 | 50,000 | 50,000 | 0/169 samples, peak 0 | 501.7 | pass |
| issuance-import:multi-50k | 2 | update | 69.2 | 38.0 | 19599.1 | 19706.7 | 50,000 | 50,000 | 0/306 samples, peak 0 | 421.3 | pass |
| issuance-import:multi-50k | 3 | update | 69.3 | 33.7 | 19982.4 | 20085.8 | 50,000 | 50,000 | 0/313 samples, peak 0 | 458.7 | pass |
| issuance-import:multi-50k | 4 | update | 75.8 | 33.1 | 21197.1 | 21306.4 | 50,000 | 50,000 | 0/332 samples, peak 0 | 339.0 | pass |
| issuance-import:multi-50k | 5 | update | 72.6 | 29.5 | 11199.4 | 11301.8 | 50,000 | 50,000 | 0/175 samples, peak 0 | 341.6 | pass |

- `issuance-import:multi-50k`: file 212 KB, 50,000 entries; total p50 19706.7 ms, max 21306.4 ms over 5 runs

### Size 5,000,000 rows, in-process

| Case | Run | Path | Preview ms | Execute ms | Worker ms | Total ms | Rows written | Entries | Lock waits | Runner RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| issuance-import:multi-50k | 1 | update | 99.2 | 49.6 | 5106.4 | 5255.7 | 50,000 | 50,000 | 0/80 samples, peak 0 | 618.9 | info |
| issuance-import:multi-50k | 2 | update | 69.5 | 39.7 | 5070.4 | 5180.0 | 50,000 | 50,000 | 0/79 samples, peak 0 | 557.3 | info |
| issuance-import:multi-50k | 3 | update | 78.1 | 32.4 | 4970.6 | 5081.4 | 50,000 | 50,000 | 0/79 samples, peak 0 | 463.7 | info |
| issuance-import:multi-50k | 4 | update | 62.2 | 31.4 | 4992.6 | 5086.6 | 50,000 | 50,000 | 0/78 samples, peak 0 | 477.9 | info |
| issuance-import:multi-50k | 5 | update | 58.5 | 31.2 | 5049.8 | 5139.8 | 50,000 | 50,000 | 0/79 samples, peak 0 | 514.3 | info |

- `issuance-import:multi-50k`: file 212 KB, 50,000 entries; total p50 5139.8 ms, max 5255.7 ms over 5 runs

## Flow: Outlet SALES upload

### Size 1,000,000 rows, in-process

| Case | Run | Path | Preview ms | Execute ms | Worker ms | Total ms | Rows written | Entries | Lock waits | Runner RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-upload:sales-50k | 1 | insert | 130.8 | 66.1 | n/a — no worker step | 196.9 | 50,000 | 50,000 | 0/2 samples, peak 0 | 390.3 | pass |
| outlet-upload:sales-50k | 2 | update | 122.8 | 75.0 | n/a — no worker step | 197.8 | 50,000 | 50,000 | 0/2 samples, peak 0 | 462.3 | pass |
| outlet-upload:sales-50k | 3 | update | 116.6 | 61.7 | n/a — no worker step | 178.2 | 50,000 | 50,000 | 0/2 samples, peak 0 | 423.9 | pass |
| outlet-upload:sales-50k | 4 | update | 115.1 | 62.7 | n/a — no worker step | 177.8 | 50,000 | 50,000 | 0/2 samples, peak 0 | 405.0 | pass |
| outlet-upload:sales-50k | 5 | update | 116.2 | 60.5 | n/a — no worker step | 176.6 | 50,000 | 50,000 | 0/2 samples, peak 0 | 382.3 | pass |

- `outlet-upload:sales-50k`: file 4,775 KB, 50,000 entries; total p50 178.2 ms, max 197.8 ms over 5 runs

### Size 5,000,000 rows, in-process

| Case | Run | Path | Preview ms | Execute ms | Worker ms | Total ms | Rows written | Entries | Lock waits | Runner RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outlet-upload:sales-50k | 1 | insert | 130.3 | 70.1 | n/a — no worker step | 200.3 | 50,000 | 50,000 | 0/2 samples, peak 0 | 407.6 | info |
| outlet-upload:sales-50k | 2 | update | 119.2 | 64.9 | n/a — no worker step | 184.1 | 50,000 | 50,000 | 0/2 samples, peak 0 | 553.2 | info |
| outlet-upload:sales-50k | 3 | update | 130.3 | 62.0 | n/a — no worker step | 192.3 | 50,000 | 50,000 | 0/2 samples, peak 0 | 575.3 | info |
| outlet-upload:sales-50k | 4 | update | 118.7 | 70.1 | n/a — no worker step | 188.8 | 50,000 | 50,000 | 0/2 samples, peak 0 | 506.9 | info |
| outlet-upload:sales-50k | 5 | update | 111.9 | 66.6 | n/a — no worker step | 178.5 | 50,000 | 50,000 | 0/2 samples, peak 0 | 511.0 | info |

- `outlet-upload:sales-50k`: file 4,775 KB, 50,000 entries; total p50 188.8 ms, max 200.3 ms over 5 runs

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
| 1,000,000, in-process | AC9-outlet-upload-run-1 | Upload run 1: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file 48cf9a76dd4d, execute 48cf9a76dd4d, grid 48cf9a76dd4d |
| 1,000,000, in-process | AC9-outlet-upload-run-2 | Upload run 2: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file b33b404e923c, execute b33b404e923c, grid b33b404e923c |
| 1,000,000, in-process | AC9-outlet-upload-run-3 | Upload run 3: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file 220f9d2cca9f, execute 220f9d2cca9f, grid 220f9d2cca9f |
| 1,000,000, in-process | AC9-outlet-upload-run-4 | Upload run 4: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file 63021d7e68be, execute 63021d7e68be, grid 63021d7e68be |
| 1,000,000, in-process | AC9-outlet-upload-run-5 | Upload run 5: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file fbe08031d560, execute fbe08031d560, grid fbe08031d560 |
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
| 5,000,000, in-process | AC9-outlet-upload-run-1 | Upload run 1: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file 48cf9a76dd4d, execute 48cf9a76dd4d, grid 48cf9a76dd4d |
| 5,000,000, in-process | AC9-outlet-upload-run-2 | Upload run 2: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file b33b404e923c, execute b33b404e923c, grid b33b404e923c |
| 5,000,000, in-process | AC9-outlet-upload-run-3 | Upload run 3: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file 220f9d2cca9f, execute 220f9d2cca9f, grid 220f9d2cca9f |
| 5,000,000, in-process | AC9-outlet-upload-run-4 | Upload run 4: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file 63021d7e68be, execute 63021d7e68be, grid 63021d7e68be |
| 5,000,000, in-process | AC9-outlet-upload-run-5 | Upload run 5: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions | ok | stored 50000 of 50000, mismatches 0, file fbe08031d560, execute fbe08031d560, grid fbe08031d560 |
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

- `activity-log:page-1` (Activity log, page 1): processed 10,023 rows for 20 returned (limit 2,000)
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

- `activity-log:page-1` (Activity log, page 1): processed 10,023 rows for 20 returned (limit 2,000)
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

Run r7 at 1,000,000 rows, same instance and fixture. The `http` run sends `fetch` from the runner process to the API in a child process on 127.0.0.1; the `in-process` run shares one Bun process (raw files `2026-11-28-1000000.json` and `2026-11-28-1000000-http.json`).

| Case | Transport | c=1 p50 ms | c=10 p50 ms | c=25 p50 ms | c=25 p95 ms |
| --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | in-process | 7.2 | 72.4 | 185.8 | 209.1 |
| fg-stock:list-page-1 | http | 9.1 | 67.2 | 178.7 | 204.8 |
| fg-stock:summary-page-1 | in-process | 3.2 | 26.8 | 68.2 | 79.4 |
| fg-stock:summary-page-1 | http | 3.1 | 31.2 | 82.1 | 110.4 |

CPU profile (`bun --cpu-prof-md`, in-process, `fg-stock:list-page-1`, 220 requests at c=25, 1,374 samples of 1 ms; file kept outside the repo). Top frames by self time, grouped:

| Group | Self time | Frames |
| --- | --- | --- |
| pg driver | about 19% | `toString` 11.0% (row decoding), `submit` 7.3%, `parseInteger`, `_handleDataRow` |
| Prisma result mapping | about 8% | `Date` 6.1%, `normalize_timestamp` 1.7% |
| Response serialization | 5.4% | `stringify` |
| Service code | about 2% | `pivotStocks` (`stock.service.ts:147-149`) |
| Timers and scheduling (native) | 16.4% | `setTimeout` |

Run r6 (`fa351d665`) gave the same picture: pg decoding about 11%, Prisma mapping about 9%, `stringify` 5.4%.

Cause [Likely]: the cost is CPU inside the API, not the load generator. The `http` transport gives about the same latency at every level, and latency grows about linearly with concurrency (about 7 ms of CPU per request, one event loop, about 140 requests per second). One page of 20 items reads about 6,800 `fg_stocks` rows into the application (20 items × 170 locations × 2 conditions; EXPLAIN shows 9,192 rows processed over the request), and the driver decodes, Prisma maps (one `Date` per row), and the service pivots each row. The SQL itself takes about 1 ms. The fixture puts a balance row in every location for every item, so production pages with fewer locations per item read fewer rows.

## Notes on run r7 (added by hand)

- Run r7 follows the CODE review r1 fixes (`ac401ad63`); it replaced run r6 (`fa351d665`) in this folder.
- Every threshold row is `pass` at 1,000,000 rows, c=10, in-process; every integrity check is `ok`, and every outlet upload check reports 0 content mismatches.
- Import variance: at 1,000,000 rows, worker runs 2–4 of the FG issuance import took 19–21 s and runs 1 and 5 took 11 s; at 5,000,000 rows every run took about 5 s. All runs stay under 60 s. Run r6 showed the same pattern, so repeat before a threshold change.
- The 5,000,000 step reports the FG issuance import run 1 as `update`: the 1,000,000 step had already written the import month, and the growth step does not clear it.
- The outlet SALES grid parses the whole 4.8 MB period file and validates 50,000 rows on every request. It passes at c=10 (p95 719 ms) and reaches p95 1,592 ms at c=25 (`info`). Its cost does not depend on the table size.
- The FG issuance reports stay flat from 1,000,000 to 5,000,000 rows: the sales analytics list reads 264,000 rows (12 months) per request at both sizes, because the window, not the table, bounds it.
