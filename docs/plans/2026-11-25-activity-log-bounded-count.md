# Activity log bounded list count (#441)

Branch: `feature/activity-log-bounded-count` · Tier: Full (be and fe tracks, `@erp/shared` response
change) · Team mode: solo · Issue: #441 · Evidence: #433 (PR #463,
`docs/benchmarks/2026-11-25-large-data.md`) · Related: #443 (PR #450, ADR 0013 list window).
Module: `activity-log` (`docs/modules/activity-log/`).

## Discovery

### Problem and impact

- **Problem.** Every request of the activity log list runs an exact `count(*)` over all matching
  rows. The count cost grows with the table, not with the page. At 5,000,000 rows the count
  reads about 5,002,685 rows (240 ms in EXPLAIN), and the list p95 is 729.9 ms at concurrency 25
  (`docs/benchmarks/2026-11-25-large-data.md`). The list also sorts by `created_at` only, so rows
  with an equal `created_at` have no stable order between pages.
- **Who has it.** Holders of `activity_log:read` who open and filter `/activity-log`.
- **Outcome.** The count work of one list request is bounded by the list window
  (`MAX_LIST_WINDOW = 10,000`, ADR 0013), and the page order is stable.
- **Success signal.** In a `bench:large` rerun on the same data, filters, sort, and hardware, the
  count statement processes at most 10,001 rows (pass rule, Q5). The report records the p95
  before and after as evidence, with no latency threshold (Q5).
- **Non-goals.** Cursor or keyset pagination (page 1 and page 500 cost the same, benchmark). The
  `contains` search filters (trigram indexes, PR #463). Other lists and a shared count helper
  (user 2026-11-25, Q4). Status aggregates (no aggregate on this list). The FG stock list
  application-side cost (#433 investigation item).
- **Affected modules and data.** `activity-log` (service, `@erp/shared` list response, web list
  screen); table `logging_activities`. The shared `DataTablePagination` component only if the
  design chooses to show the capped total there.

### Codebase findings

- Exists: `listActivityLogs` runs `findMany` (`orderBy: { created_at: "desc" }`, `skip`, `take`)
  and `count({ where })` in `Promise.all`
  (`apps/api/src/modules/application/activity-log/activity-log.service.ts:9-45`). The sort has no
  unique tie-breaker.
- Exists: `QueryActivityLogSchema` bounds `take` to 1–500 and `page × take` to 10,000 through
  `withListWindow` (`packages/shared/src/activity-log/activity-log.schema.ts:5-13`,
  `packages/shared/src/lib/boundary.ts:68-90`). Filters: `search` (description), `email`,
  `activity`, `date_from`, `date_to`. No sort parameter: the order is always newest first.
- Exists: `ResponseActivityLogListSchema` returns `items`, `total`, `page`, `take`, `query`
  (`packages/shared/src/activity-log/activity-log.schema.ts:41-48`).
- Exists: indexes on `logging_activities`: `(email, activity)`, `(created_at)`,
  `(activity, created_at)`, and GIN trigram on `description` and `email`
  (`apps/api/prisma/schema.prisma:385-398`). `id` is an autoincrement primary key.
- Exists: the only caller of `GET /api/app/activity-logs` is the web screen `/activity-log`
  (`apps/web/src/features/activity-log/activity-log.service.ts:9`). No export, report, or
  integration API reads this list.
- Exists: `DataTablePagination` caps the page count at the window (`listPageCount`), shows
  "Hanya 10.000 data pertama yang bisa dibuka. …" when `isListWindowCapped`, and prints
  "Menampilkan a-b dari {total}" with the raw total
  (`apps/web/src/components/ui/table/data-table-pagination.tsx:1-60,131-136`). Every list screen
  uses it, so a capped total needs a per-response signal, not a global display rule.
- Exists: retention keeps 365 days of rows; a daily job deletes older rows (ADR 0012,
  `docs/modules/activity-log/README.md` BR1, BR2). Rows are append-only: no update path. So the
  table size is the daily write volume × 365. The production volume is unknown (Q1).
- Benchmark (`docs/benchmarks/2026-11-25-large-data.md`, PR #463): activity log p95 in ms,
  `take=20`: page 1 = 29.7 / 147.9 / 166.6 / 729.9 and page 500 = 26.7 / 140.8 / 164.3 / 745.8
  (1M c=1, 1M c=25, 5M c=1, 5M c=25). The count reads about 1,001,341 rows at 1M and 5,002,685
  rows at 5M. The row query reads at most 10,000 rows. Prisma renders `count` as
  `SELECT COUNT(*) FROM (SELECT id … OFFSET $1) AS sub`.
- [Likely] Prisma `count` accepts `take`, which renders a `LIMIT` inside that subquery. Verify in
  design on the generated client.
- Practice: "PostgreSQL **must** walk through all rows to determine visibility"
  (https://wiki.postgresql.org/wiki/Slow_Counting, read 2026-11-25). The page lists estimates as
  the alternative.
- Practice: `pg_class.reltuples` "is only an estimate used by the planner"; an EXPLAIN-based
  estimate gave 100 for an actual count of 99 (https://wiki.postgresql.org/wiki/Count_estimate,
  read 2026-11-25).
- Practice: "The rows skipped by an `OFFSET` clause still have to be computed inside the server"
  (https://www.postgresql.org/docs/current/queries-limit.html, read 2026-11-25 for #441).

### Weak points

1. The production size of `logging_activities` is unknown. With 365-day retention, 3,000 rows a
   day give about 1.1M rows, where the baseline p95 is 29.7 ms at c=1. If the volume is low, the
   count change is premature; the tie-breaker fix is still needed. Evidence: ADR 0012, benchmark.
2. A capped total removes information. An admin who counts events (for example, the logins of
   one email in a month) above 10,000 sees "10.000+", not the number. Evidence: the user chose
   this trade-off (Q2); the same admin cannot open rows above 10,000 anyway (ADR 0013).
3. The capped signal is a contract change of `ResponseActivityLogListSchema` (H06). The web app is
   the only client, so it is additive and ships in one release. Evidence: findings above.

### Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR7 | The activity log list orders rows by `created_at` newest first, then by `id` highest first | #441 AC "unique stable tie-breaker" | service | planned |
| BR8 | One list request counts at most `MAX_LIST_WINDOW + 1` (10,001) matching rows | #441; Q2 (user 2026-11-25); ADR 0013 | service | planned |
| BR9 | When more than 10,000 rows match, the response marks the total as capped. At 10,000 rows or fewer, the total is exact and not capped | Q2 | service + `@erp/shared` | planned |
| BR10 | A capped list shows "10.000+" as its total and keeps the window info text. An exact total shows as today | Q2 | web list | planned |
| BR11 | The list stays paged: the user can open any page inside the window | Q3 (user 2026-11-25) | web list | planned |
| BR12 | Every filter applies to the rows and to the count in the same way | #441 AC "scope … apply to rows, counts" | service | planned |

The numbering continues the module README (BR1–BR6 are the retention rules).

### Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC12 | BR7 | Given rows id 10, 11, 12 with the same `created_at` and `take=2`, when page 1 and page 2 load, then page 1 is [12, 11] and page 2 is [10] | - | service test |
| AC13 | BR7 | Given 5 rows and `take=2`, when page 3 loads, then it holds 1 row; when page 4 loads, then it holds 0 rows and the total is 5 | - | service test |
| AC14 | BR7 | Given page 1 loaded with `take=2` over rows [12, 11, 10], when row 13 is written and page 2 loads, then page 2 is [11, 10]: row 11 at the page edge repeats (offset paging; no row is skipped by an insert) | - | service test |
| AC15 | BR7 | Given page 1 loaded with `take=2` over rows [12, 11, 10, 9], when the retention job deletes row 9 and page 2 loads, then page 2 is [10] | - | service test |
| AC16 | BR8, BR9 | Given 10,001 rows match, when the list loads, then `total` is 10,000 and `total_capped` is true | - | service test |
| AC17 | BR9 | Given exactly 10,000 rows match, when the list loads, then `total` is 10,000 and `total_capped` is false | - | service test |
| AC18 | BR9 | Given no row matches, when the list loads, then `items` is empty, `total` is 0, and `total_capped` is false | - | service test |
| AC19 | BR12 | Given 20,000 rows where 30 have `activity = LOGIN`, when the list loads with `activity=LOGIN`, then `total` is 30 and `total_capped` is false | - | service test |
| AC20 | BR8 | Given 5,000,000 rows in the `bench:large` fixture, when the activity log flow runs, then the count statement processes at most 10,001 rows, on the same data, filters, and hardware as the baseline | - | benchmark rerun |
| AC21 | BR10, BR11 | Given a capped response with `take=20`, when the list renders, then the footer reads "Menampilkan 1-20 dari 10.000+", the window info text shows, and "Halaman terakhir" opens page 500 | `/activity-log` | UI test + QA black box |
| AC22 | BR10 | Given an exact total of 25 with `take=20`, when the list renders, then the footer reads "Menampilkan 1-20 dari 25" and no window info text shows | `/activity-log` | UI test |
| AC23 | - | Given no token, the list answers 401; given a token without `activity_log:read`, it answers 403 | - | route test (existing; keep) |

### Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB5 | Count flood | Many parallel list requests without a filter on a large table | Each request counts at most 10,001 rows | BR8 | AC20 | planned |
| AB6 | Deep page | `page × take` above 10,000 | 422 `VALIDATION_ERROR` (existing, ADR 0013) | - | existing shared test | implemented |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Benchmark; Q5: structural pass rule |
| C2 | Actors, permissions, scope | Clear | `activity_log:read`, all rows, no scope (module README) |
| C3 | Scope and non-goals | Clear | Q4; Non-goals |
| C4 | Rules and examples | Clear | BR7–BR12, AC12–AC23 |
| C5 | Data, lifecycle, delete strategy | Clear | ADR 0012: append-only, 365-day retention |
| C6 | States and transitions | N/A | No status on a log row |
| C7 | UX flow and list mode | Clear | Q3: paged |
| C8 | Edge, failure, and abuse cases | Clear | AC13–AC15, AC18; AB5, AB6 |
| C9 | Integrations and background work | Clear | Only the retention job deletes rows (AC15); no integration reads the list |
| C10 | Non-functional, privacy, compliance | Clear | ASSUMPTION A1 (Q1); no personal data change |
| C11 | Impact on modules and the contract | Clear | One caller; additive response field (H06) |
| C12 | Terminology | Clear | "list window" (ADR 0013); no new term |
| C13 | Completion signal | Clear | AC12–AC23 |

### Clarifications

#### Session 2026-11-25

- Q1 Production rows per day of `logging_activities`? → Unknown. The user chose to continue as
  ASSUMPTION A1.
- Q2 Total above 10,000 matching rows? → "10.000+"; the count stops at 10,001 rows (user).
- Q3 Loading mode of the activity log list? → Paged (user).
- Q4 Scope? → Activity log pilot only; no shared helper now (user).
- Q5 Success threshold for the benchmark rerun? → Structural only: the count statement processes
  at most 10,001 rows. p95 before and after is evidence, not a gate (user).
- ASSUMPTION A1: the production table can reach 1,000,000 rows or more within the 365-day
  retention. If the real volume is low, the count change gives little gain; BR7 is needed at any
  volume. Default applied: build BR8–BR10.

#### Design session 2026-11-25

- Q-D1 Contract of a capped total? → `total` (at most 10,000) plus a new `total_capped: boolean`;
  the shared `DataTablePagination` gets an optional capped flag (user).

### Ready

Ready: 2026-11-25, user. Screens change (`/activity-log` footer), so `Next: SA` writes the `ui.md`
requirements in `feature-design` step 6 part A.
