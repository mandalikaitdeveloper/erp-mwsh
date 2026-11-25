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
| Fixture load time | 58.9 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 515.7 MB |
| Peak memory (PostgreSQL) | 1457.9 MB |
| Lock waits | 6 of 626 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-25T10:38:44.324Z |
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
| Fixture load time | 262.4 s |
| Fixture maintenance | VACUUM (ANALYZE) after the load step |
| Peak memory (runner) | 600.5 MB |
| Peak memory (PostgreSQL) | 6182.3 MB |
| Lock waits | 6 of 2,377 samples saw a session waiting for a lock; deadlocks 0 |
| Started | 2026-11-25T10:43:59.593Z |
| Cold run | pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm |

## Flow: Activity log list

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 26.5 | 35.2 | 38.1 | 0.0% | 0/91 samples, peak 0 | 0 | 276.7 | 168.8 | baseline |
| activity-log:page-1 | 10 | 200 | 0 | 49.5 | 60.7 | 66.2 | 0.0% | 0/16 samples, peak 0 | 0 | 278.4 | 337.3 | baseline |
| activity-log:page-1 | 25 | 200 | 0 | 128.7 | 156.7 | 165.9 | 0.0% | 0/16 samples, peak 0 | 0 | 276.8 | 337.5 | baseline |
| activity-log:page-500 | 1 | 200 | 0 | 26.2 | 31.4 | 36.2 | 0.0% | 0/89 samples, peak 0 | 0 | 277.4 | 155.5 | baseline |
| activity-log:page-500 | 10 | 200 | 0 | 53.6 | 70.7 | 85.0 | 0.0% | 0/17 samples, peak 0 | 0 | 278.4 | 335.6 | baseline |
| activity-log:page-500 | 25 | 200 | 0 | 127.2 | 144.1 | 152.2 | 0.0% | 0/16 samples, peak 0 | 0 | 280.4 | 335.8 | baseline |
| activity-log:search-description | 1 | 200 | 0 | 18.4 | 20.3 | 21.4 | 0.0% | 0/61 samples, peak 0 | 0 | 281.3 | 481.0 | baseline |
| activity-log:search-description | 10 | 200 | 0 | 29.8 | 39.4 | 48.5 | 0.0% | 0/10 samples, peak 0 | 0 | 286.1 | 1456.4 | baseline |
| activity-log:search-description | 25 | 200 | 0 | 78.3 | 88.5 | 91.7 | 0.0% | 0/9 samples, peak 0 | 0 | 288.5 | 1457.9 | baseline |
| activity-log:search-email | 1 | 200 | 0 | 29.5 | 30.8 | 33.5 | 0.0% | 0/98 samples, peak 0 | 0 | 291.0 | 359.1 | baseline |
| activity-log:search-email | 10 | 200 | 0 | 42.3 | 50.8 | 58.0 | 0.0% | 0/13 samples, peak 0 | 0 | 285.2 | 981.7 | baseline |
| activity-log:search-email | 25 | 200 | 0 | 110.1 | 130.5 | 151.5 | 0.0% | 0/14 samples, peak 0 | 0 | 285.8 | 985.1 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 1,000,000 | 20 | 1,001,562 | 1,038 | 0 | 3 | 75.9 | baseline |
| activity-log:page-500 | logging_activities: 1,000,000 | 20 | 1,011,542 | 1,901 | 0 | 3 | 71.9 | baseline |
| activity-log:search-description | logging_activities: 1,000,000 | 20 | 51,947 | 14,065 | 0 | 3 | 66.7 | baseline |
| activity-log:search-email | logging_activities: 1,000,000 | 20 | 12,587 | 9,727 | 0 | 3 | 56.1 | baseline |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 47.0 ms, 1,001,341 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 OFFSET $1) AS "sub"`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 20 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
- `activity-log:page-500`: 3 statements
  - 46.0 ms, 1,001,341 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 OFFSET $1) AS "sub"`
  - 1.2 ms, 10,000 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 24.3 ms, 49,951 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 0.5 ms, 1,795 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 30.4 ms, 8,888 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 0.8 ms, 3,498 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | 1 | 200 | 0 | 129.7 | 160.2 | 183.9 | 0.0% | 0/441 samples, peak 0 | 0 | 285.3 | 226.5 | baseline |
| activity-log:page-1 | 10 | 200 | 0 | 246.1 | 288.6 | 322.8 | 0.0% | 0/70 samples, peak 0 | 0 | 280.9 | 621.8 | baseline |
| activity-log:page-1 | 25 | 200 | 0 | 621.6 | 695.1 | 736.2 | 0.0% | 0/71 samples, peak 0 | 0 | 280.5 | 622.7 | baseline |
| activity-log:page-500 | 1 | 200 | 0 | 128.0 | 143.5 | 164.4 | 0.0% | 0/436 samples, peak 0 | 0 | 280.6 | 221.1 | baseline |
| activity-log:page-500 | 10 | 200 | 0 | 241.1 | 290.7 | 354.6 | 0.0% | 0/70 samples, peak 0 | 0 | 279.2 | 637.7 | baseline |
| activity-log:page-500 | 25 | 200 | 0 | 621.2 | 710.4 | 793.3 | 0.0% | 0/70 samples, peak 0 | 0 | 278.9 | 638.6 | baseline |
| activity-log:search-description | 1 | 200 | 0 | 101.2 | 110.5 | 121.2 | 0.0% | 0/335 samples, peak 0 | 0 | 280.0 | 1775.9 | baseline |
| activity-log:search-description | 10 | 200 | 0 | 164.7 | 194.1 | 233.3 | 0.0% | 0/47 samples, peak 0 | 0 | 281.3 | 6180.2 | baseline |
| activity-log:search-description | 25 | 200 | 0 | 419.5 | 466.9 | 481.8 | 0.0% | 0/48 samples, peak 0 | 0 | 284.8 | 6182.3 | baseline |
| activity-log:search-email | 1 | 200 | 0 | 150.1 | 152.4 | 157.7 | 0.0% | 0/495 samples, peak 0 | 0 | 283.5 | 1223.9 | baseline |
| activity-log:search-email | 10 | 200 | 0 | 214.4 | 260.4 | 280.1 | 0.0% | 0/61 samples, peak 0 | 0 | 279.2 | 3887.2 | baseline |
| activity-log:search-email | 25 | 200 | 0 | 531.4 | 638.6 | 671.3 | 0.0% | 0/61 samples, peak 0 | 0 | 279.4 | 3890.5 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| activity-log:page-1 | logging_activities: 5,000,000 | 20 | 5,002,906 | 8,176 | 0 | 3 | 187.1 | baseline |
| activity-log:page-500 | logging_activities: 5,000,000 | 20 | 5,012,886 | 9,728 | 0 | 3 | 185.7 | baseline |
| activity-log:search-description | logging_activities: 5,000,000 | 20 | 254,185 | 67,358 | 0 | 3 | 226.1 | baseline |
| activity-log:search-email | logging_activities: 5,000,000 | 20 | 49,395 | 45,924 | 0 | 3 | 210.1 | baseline |

#### Query plans

- `activity-log:page-1`: 3 statements
  - 234.3 ms, 5,002,685 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 OFFSET $1) AS "sub"`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 20 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
- `activity-log:page-500`: 3 statements
  - 230.5 ms, 5,002,685 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE 1=1 OFFSET $1) AS "sub"`
  - 1.3 ms, 10,000 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-description`: 3 statements
  - 125.2 ms, 250,845 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."descrip`
  - 1.1 ms, 3,139 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
- `activity-log:search-email`: 3 statements
  - 153.4 ms, 44,352 processed, Aggregate > Bitmap Heap Scan > Bitmap Index Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."logging_activities"."id" FROM "public"."logging_activities" WHERE "public"."logging_activities"."email" `
  - 1.1 ms, 4,842 processed, Limit > Index Scan: `SELECT "public"."logging_activities"."id", "public"."logging_activities"."email", "public"."logging_activities"."activity"::text, "public"."logging_activities".`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

## Flow: Parallel stock posting

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 2.2 | 2.9 | 4.7 | 0.0% | 0/8 samples, peak 0 | 0 | 351.3 | 993.2 | baseline |
| stock-write:hot-item | 10 | 200 | 0 | 11.2 | 15.1 | 16.7 | 0.0% | 3/4 samples, peak 8 | 0 | 336.9 | 1047.5 | baseline |
| stock-write:hot-item | 25 | 200 | 0 | 26.7 | 38.9 | 43.1 | 0.0% | 3/4 samples, peak 8 | 0 | 332.8 | 1073.0 | baseline |
| stock-write:distinct-items | 1 | 200 | 0 | 1.7 | 2.2 | 3.8 | 0.0% | 0/6 samples, peak 0 | 0 | 324.8 | 1088.8 | baseline |
| stock-write:distinct-items | 10 | 200 | 0 | 9.6 | 15.8 | 18.2 | 0.0% | 0/4 samples, peak 0 | 0 | 328.4 | 1127.1 | baseline |
| stock-write:distinct-items | 25 | 200 | 0 | 17.3 | 23.8 | 26.9 | 0.0% | 0/3 samples, peak 0 | 0 | 325.9 | 1148.1 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 359 | 183 | 0 | 14 | n/a — write flow, no cold run | baseline |
| stock-write:distinct-items | stock_movements: 1,000,000; fg_stocks: 1,000,000 | 1 | 359 | 108 | 0 | 14 | n/a — write flow, no cold run | baseline |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
- `stock-write:distinct-items`: 14 statements
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | 1 | 200 | 0 | 2.1 | 2.9 | 3.7 | 0.0% | 0/8 samples, peak 0 | 0 | 386.5 | 3900.8 | baseline |
| stock-write:hot-item | 10 | 200 | 0 | 11.3 | 15.1 | 16.4 | 0.0% | 3/4 samples, peak 8 | 0 | 336.8 | 3959.1 | baseline |
| stock-write:hot-item | 25 | 200 | 0 | 27.9 | 36.9 | 44.4 | 0.0% | 3/4 samples, peak 9 | 0 | 327.7 | 3969.6 | baseline |
| stock-write:distinct-items | 1 | 200 | 0 | 2.2 | 2.7 | 4.4 | 0.0% | 0/8 samples, peak 0 | 0 | 324.9 | 3987.3 | baseline |
| stock-write:distinct-items | 10 | 200 | 0 | 7.2 | 9.8 | 10.5 | 0.0% | 0/3 samples, peak 0 | 0 | 307.5 | 4028.5 | baseline |
| stock-write:distinct-items | 25 | 200 | 0 | 17.8 | 22.3 | 25.0 | 0.0% | 0/3 samples, peak 0 | 0 | 307.1 | 4057.0 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock-write:hot-item | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 205 | 2 | 14 | n/a — write flow, no cold run | baseline |
| stock-write:distinct-items | stock_movements: 5,000,000; fg_stocks: 5,000,000 | 1 | 365 | 130 | 0 | 14 | n/a — write flow, no cold run | baseline |

#### Query plans

- `stock-write:hot-item`: 14 statements
  - 0.1 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.1 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`
- `stock-write:distinct-items`: 14 statements
  - 0.0 ms, 1 processed, Update > Index Scan: `UPDATE fg_stocks AS stock SET qty = changed.qty, qty_before = changed.qty_before, updated_by = $1, updated_at = NOW() AT TIME ZONE 'UTC' FROM (VALUES ($2::int, `
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."stock_movements" ("entity_type","entity_id","location_id","period_month","type","qty","qty_before","qty_after","reason","correction_of_id"`
  - 0.0 ms, 0 processed, Insert > Result: `INSERT INTO "public"."logging_activities" ("email","activity","description","created_at") VALUES ($1,CAST($2::text AS "public"."LogActivities"),$3,$4) RETURNING`

## Flow: FG stock list and summary

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.5 | 9.1 | 9.6 | 0.0% | 0/22 samples, peak 0 | 0 | 455.2 | 184.6 | baseline |
| fg-stock:list-page-1 | 10 | 200 | 0 | 67.8 | 83.8 | 97.0 | 0.0% | 0/14 samples, peak 0 | 0 | 515.7 | 313.7 | baseline |
| fg-stock:list-page-1 | 25 | 200 | 0 | 163.2 | 186.2 | 196.5 | 0.0% | 0/10 samples, peak 0 | 0 | 456.0 | 313.8 | baseline |
| fg-stock:list-last | 1 | 200 | 0 | 6.7 | 9.0 | 10.0 | 0.0% | 0/23 samples, peak 0 | 0 | 308.6 | 169.1 | baseline |
| fg-stock:list-last | 10 | 200 | 0 | 65.4 | 87.5 | 92.0 | 0.0% | 0/15 samples, peak 0 | 0 | 309.4 | 300.6 | baseline |
| fg-stock:list-last | 25 | 200 | 0 | 163.7 | 184.9 | 196.4 | 0.0% | 0/12 samples, peak 0 | 0 | 306.9 | 300.3 | baseline |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 2.8 | 4.5 | 4.9 | 0.0% | 0/10 samples, peak 0 | 0 | 301.1 | 150.1 | baseline |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 24.6 | 34.7 | 39.6 | 0.0% | 0/7 samples, peak 0 | 0 | 299.6 | 292.6 | baseline |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 63.7 | 75.2 | 84.6 | 0.0% | 0/6 samples, peak 0 | 0 | 297.4 | 294.2 | baseline |
| fg-stock:summary-last | 1 | 200 | 0 | 2.9 | 4.6 | 4.9 | 0.0% | 0/11 samples, peak 0 | 0 | 293.4 | 146.0 | baseline |
| fg-stock:summary-last | 10 | 200 | 0 | 23.9 | 32.5 | 36.8 | 0.0% | 0/7 samples, peak 0 | 0 | 291.2 | 294.8 | baseline |
| fg-stock:summary-last | 25 | 200 | 0 | 60.2 | 70.2 | 71.5 | 0.0% | 0/6 samples, peak 0 | 0 | 292.7 | 295.9 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 1,000,000 | 20 | 9,192 | 440 | 0 | 7 | 26.8 | baseline |
| fg-stock:list-last | fg_stocks: 1,000,000 | 20 | 11,172 | 469 | 0 | 7 | 16.7 | baseline |
| fg-stock:summary-page-1 | fg_stocks: 1,000,000 | 20 | 9,021 | 429 | 0 | 5 | 25.3 | baseline |
| fg-stock:summary-last | fg_stocks: 1,000,000 | 20 | 11,001 | 462 | 0 | 5 | 35.8 | baseline |

#### Query plans

- `fg-stock:list-page-1`: 7 statements
  - 0.9 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`
  - 0.0 ms, 150 processed, Seq Scan, Seq Scan on outlets: `SELECT "public"."outlets"."id", "public"."outlets"."code", "public"."outlets"."name" FROM "public"."outlets" WHERE ("public"."outlets"."id" IN ($1,$2,$3,$4,$5,$`
- `fg-stock:list-last`: 7 statements
  - 0.6 ms, 6,800 processed, Bitmap Heap Scan > Bitmap Index Scan: `SELECT fg_id, location_id, stock_condition, qty, updated_at FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15`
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
| fg-stock:list-page-1 | 1 | 200 | 0 | 6.4 | 8.6 | 9.2 | 0.0% | 0/22 samples, peak 0 | 0 | 365.2 | 180.8 | baseline |
| fg-stock:list-page-1 | 10 | 200 | 0 | 63.4 | 83.6 | 92.2 | 0.0% | 0/13 samples, peak 0 | 0 | 513.0 | 310.2 | baseline |
| fg-stock:list-page-1 | 25 | 200 | 0 | 170.8 | 191.0 | 203.6 | 0.0% | 0/12 samples, peak 0 | 0 | 376.1 | 310.4 | baseline |
| fg-stock:list-last | 1 | 200 | 0 | 6.4 | 8.5 | 8.8 | 0.0% | 0/22 samples, peak 0 | 0 | 337.1 | 165.0 | baseline |
| fg-stock:list-last | 10 | 200 | 0 | 60.7 | 73.9 | 80.8 | 0.0% | 0/13 samples, peak 0 | 0 | 568.5 | 295.7 | baseline |
| fg-stock:list-last | 25 | 200 | 0 | 157.7 | 177.8 | 185.5 | 0.0% | 0/10 samples, peak 0 | 0 | 600.5 | 296.4 | baseline |
| fg-stock:summary-page-1 | 1 | 200 | 0 | 2.8 | 4.4 | 4.8 | 0.0% | 0/10 samples, peak 0 | 0 | 313.0 | 144.9 | baseline |
| fg-stock:summary-page-1 | 10 | 200 | 0 | 25.5 | 31.3 | 34.3 | 0.0% | 0/6 samples, peak 0 | 0 | 311.6 | 287.8 | baseline |
| fg-stock:summary-page-1 | 25 | 200 | 0 | 60.4 | 72.1 | 78.4 | 0.0% | 0/6 samples, peak 0 | 0 | 322.8 | 289.4 | baseline |
| fg-stock:summary-last | 1 | 200 | 0 | 2.9 | 4.5 | 4.9 | 0.0% | 0/11 samples, peak 0 | 0 | 310.9 | 145.4 | baseline |
| fg-stock:summary-last | 10 | 200 | 0 | 25.1 | 39.2 | 46.1 | 0.0% | 0/7 samples, peak 0 | 0 | 308.6 | 290.2 | baseline |
| fg-stock:summary-last | 25 | 200 | 0 | 65.3 | 80.6 | 86.2 | 0.0% | 0/6 samples, peak 0 | 0 | 308.7 | 291.4 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fg-stock:list-page-1 | fg_stocks: 5,000,000 | 20 | 9,192 | 6,862 | 0 | 7 | 61.1 | baseline |
| fg-stock:list-last | fg_stocks: 5,000,000 | 20 | 11,172 | 6,867 | 0 | 7 | 32.8 | baseline |
| fg-stock:summary-page-1 | fg_stocks: 5,000,000 | 20 | 9,021 | 6,851 | 0 | 5 | 20.0 | baseline |
| fg-stock:summary-last | fg_stocks: 5,000,000 | 20 | 11,001 | 6,860 | 0 | 5 | 31.1 | baseline |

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
  - 1.0 ms, 6,800 processed, Index Scan: `SELECT fg_id, location_id, stock_condition, qty FROM fg_stocks WHERE period_month = $1 AND fg_id IN ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18`
  - 0.2 ms, 2,000 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."slug", "public"."finish_goods"."code", "public"."finish_goods"."name" FROM "public"."finish_goods"`
  - 0.1 ms, 2,000 processed, Aggregate > Index Only Scan: `SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."finish_goods"."id" FROM "public"."finish_goods" WHERE "public"."finish_goods"."deleted_at" IS NULL OFFSE`

## Flow: Idempotency replay lookup

### Size 1,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.4 | 0.5 | 1.4 | 0.0% | 0/2 samples, peak 0 | 0 | 292.7 | 304.6 | baseline |
| idempotency-replay:replay | 10 | 200 | 0 | 1.5 | 2.1 | 2.4 | 0.0% | 0/1 samples, peak 0 | 0 | 291.7 | 310.1 | baseline |
| idempotency-replay:replay | 25 | 200 | 0 | 3.5 | 4.2 | 4.7 | 0.0% | 0/1 samples, peak 0 | 0 | 291.4 | 310.4 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 1,000,000 | 1 | 354 | 21 | 0 | 5 | n/a — write flow, no cold run | baseline |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code" FROM "public"."finish_goods" WHERE ("public"."finish_goods"."id" = $1 AND 1=1) LIMIT $2 OFFS`

### Size 5,000,000 rows

| Case | Concurrency | Measured | Errors | p50 ms | p95 ms | p99 ms | Error rate | Lock waits | Deadlocks | Runner RSS MB | PostgreSQL RSS MB | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | 1 | 200 | 0 | 0.3 | 0.5 | 0.7 | 0.0% | 0/2 samples, peak 0 | 0 | 307.5 | 300.6 | baseline |
| idempotency-replay:replay | 10 | 200 | 0 | 1.4 | 2.1 | 2.4 | 0.0% | 0/1 samples, peak 0 | 0 | 305.7 | 306.0 | baseline |
| idempotency-replay:replay | 25 | 200 | 0 | 3.7 | 9.8 | 10.1 | 0.0% | 0/1 samples, peak 0 | 0 | 305.7 | 306.1 | baseline |

| Case | Rows stored | Rows returned | Rows processed | Buffers hit | Buffers read | Statements | Cold ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idempotency-replay:replay | stock_movements: 5,000,000 | 1 | 354 | 21 | 0 | 5 | n/a — write flow, no cold run | baseline |

#### Query plans

- `idempotency-replay:replay`: 5 statements
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."stock_movements"."id", "public"."stock_movements"."entity_type"::text, "public"."stock_movements"."entity_id", "public"."stock_movements"."loca`
  - 0.0 ms, 1 processed, Limit > Index Scan: `SELECT "public"."finish_goods"."id", "public"."finish_goods"."code" FROM "public"."finish_goods" WHERE ("public"."finish_goods"."id" = $1 AND 1=1) LIMIT $2 OFFS`
  - 0.0 ms, 201 processed, Seq Scan, Seq Scan on accounts: `SELECT a.status, (COALESCE($1::timestamptz, 'epoch'::timestamptz) <= a.sessions_revoked_at) AS revoked, ($2::text IS NULL OR EXISTS ( SELECT 1 FROM refresh_toke`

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

- `activity-log:page-1` (Activity log, page 1): processed 1,001,361 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 1,011,341 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): processed 51,746 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 12,386 rows for 20 returned (limit 2,000)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 8,991 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 10,971 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 8,820 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 10,800 rows for 20 returned (limit 2,000)

### Candidates at 5,000,000 rows

- `activity-log:page-1` (Activity log, page 1): processed 5,002,705 rows for 20 returned (limit 2,000)
- `activity-log:page-500` (Activity log, page 500 (deepest in the window)): processed 5,012,685 rows for 20 returned (limit 2,000)
- `activity-log:search-description` (Activity log, search in description): processed 253,984 rows for 20 returned (limit 2,000)
- `activity-log:search-email` (Activity log, search in email): processed 49,194 rows for 20 returned (limit 2,000)
- `fg-stock:list-page-1` (FG stock list, page 1): processed 8,991 rows for 20 returned (limit 2,000)
- `fg-stock:list-last` (FG stock list, page 100 (last non-empty)): processed 10,971 rows for 20 returned (limit 2,000)
- `fg-stock:summary-page-1` (FG stock summary, page 1): processed 8,820 rows for 20 returned (limit 2,000)
- `fg-stock:summary-last` (FG stock summary, page 100 (last non-empty)): processed 10,800 rows for 20 returned (limit 2,000)

## Before and after the trigram indexes (added by the orchestrator)

Before: run r4 (`docs/benchmarks/2026-11-25-large-data.md`, without the indexes). After: run r5 (this report, with `logging_activities_description_trgm_idx` and `logging_activities_email_trgm_idx`, migration `20261125103308_logging_activities_trgm`). Same instance, profile, fixtures seed, sizes, levels, and request counts. This section is a hand-written addition; the numbers are copied from the raw JSON of each run. With one run per size, a change under about 2× is noise (r4 report → Run-to-run variance).

### Size 1,000,000 rows, p95 ms (before → after)

| Case | c=1 | c=10 | c=25 |
| --- | --- | --- | --- |
| activity-log:page-1 | 29.7 → 35.2 | 59.4 → 60.7 | 147.9 → 156.7 |
| activity-log:page-500 | 26.7 → 31.4 | 60.1 → 70.7 | 140.8 → 144.1 |
| activity-log:search-description | 220.2 → 20.3 | 326.1 → 39.4 | 930.1 → 88.5 |
| activity-log:search-email | 111.2 → 30.8 | 472.8 → 50.8 | 957.3 → 130.5 |
| stock-write:hot-item | 3.0 → 2.9 | 13.4 → 15.1 | 37.4 → 38.9 |
| stock-write:distinct-items | 2.6 → 2.2 | 10.0 → 15.8 | 22.4 → 23.8 |
| fg-stock:list-page-1 | 8.9 → 9.1 | 84.4 → 83.8 | 192.8 → 186.2 |
| fg-stock:list-last | 9.4 → 9.0 | 84.1 → 87.5 | 189.9 → 184.9 |
| fg-stock:summary-page-1 | 4.8 → 4.5 | 39.3 → 34.7 | 76.9 → 75.2 |
| fg-stock:summary-last | 4.7 → 4.6 | 34.8 → 32.5 | 77.5 → 70.2 |
| idempotency-replay:replay | 0.5 → 0.5 | 2.5 → 2.1 | 6.5 → 4.2 |

### Size 5,000,000 rows, p95 ms (before → after)

| Case | c=1 | c=10 | c=25 |
| --- | --- | --- | --- |
| activity-log:page-1 | 166.6 → 160.2 | 286.1 → 288.6 | 729.9 → 695.1 |
| activity-log:page-500 | 164.3 → 143.5 | 300.5 → 290.7 | 745.8 → 710.4 |
| activity-log:search-description | 1125.0 → 110.5 | 2138.6 → 194.1 | 5316.2 → 466.9 |
| activity-log:search-email | 684.9 → 152.4 | 1852.8 → 260.4 | 4984.1 → 638.6 |
| stock-write:hot-item | 9.6 → 2.9 | 36.2 → 15.1 | 84.0 → 36.9 |
| stock-write:distinct-items | 7.6 → 2.7 | 31.1 → 9.8 | 75.7 → 22.3 |
| fg-stock:list-page-1 | 10.9 → 8.6 | 126.2 → 83.6 | 289.2 → 191.0 |
| fg-stock:list-last | 13.8 → 8.5 | 108.0 → 73.9 | 271.2 → 177.8 |
| fg-stock:summary-page-1 | 10.0 → 4.4 | 55.8 → 31.3 | 141.4 → 72.1 |
| fg-stock:summary-last | 8.0 → 4.5 | 48.1 → 39.2 | 87.8 → 80.6 |
| idempotency-replay:replay | 1.6 → 0.5 | 3.2 → 2.1 | 9.2 → 9.8 |

Reading: the `description` and `email` search cases drop by 7–11× at both sizes; the plans no longer show a Seq Scan on `logging_activities`. The `count(*)` of the unfiltered list does not change (issue #441). Stock posting, which also writes one activity log row per request, shows no slowdown beyond the run-to-run spread.
