# Security review — activity log bounded list count (be track)

Date: 2026-11-25 · Track: `be` · Branch: `feature/activity-log-bounded-count-be`
Diff reviewed: `git diff 9082afb6d..HEAD` (commit `839974ef9`) · Module: `activity-log`
Evidence for `bun run check:security` (branch finish runs the scan; O7 runs it in the orchestrator).

Scope: apps/api (activity-log service, its service and route tests, the index-plan test)
Skill: backend-security-review
Findings: none (no high, medium, or low finding open)
Remediation: none needed
Re-review: `bun run --cwd apps/api gate` exit 0, the T7 tests exit 0, the index-plan test exit 0,
  `bun run check:parity` exit 0; the walk below covers every route of the module and the new
  bounded read.
Status: PASS

## Change under review

| File | Change |
|---|---|
| `apps/api/src/modules/application/activity-log/activity-log.service.ts` | `orderBy` gains the unique `id` tie-breaker; the count passes `take: MAX_LIST_WINDOW + 1`; the result adds `total_capped` and caps `total` at `MAX_LIST_WINDOW` |
| `apps/api/src/test/activity-log/service.test.ts` | AC12–AC19 and AC26 (search, email, date range) as one case each |
| `apps/api/src/test/activity-log/route.test.ts` | the 200 body must carry a boolean `total_capped` and parse with `ResponseActivityLogListSchema`; AC23 401/403 stay |
| `apps/api/src/test/migration/activity-log-index-plans.test.ts` | the AST slice receives `MAX_LIST_WINDOW` as a binding; both assertions (trigram index used, no Seq Scan) are unchanged |

No schema change, no migration, no new dependency, no new environment variable, no new route, and
no change to `packages/`.

## Routes of the module (all reviewed, none changed)

| Route | Permission | Tests | Verdict |
|---|---|---|---|
| `GET /api/app/activity-logs` | `activity_log:read` | 401, 403, 200 + envelope, 422 | ok (S01) |
| `POST /api/app/activity-logs/clean` | `activity_log:clean` | 401, 403, 202, 422 ×3, 409 | ok (S01, S14) |
| `GET /api/app/activity-logs/clean/:jobId` | `activity_log:clean` | 401, 403, 404, 200 | ok (S01) |

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## ✅ Checked, no issue

- **Authorization (S01, S05).** The three route registrations are unchanged and each starts with
  `requirePerm`: read on `GET /`, clean on `POST /clean` and `GET /clean/:jobId`
  (`activity-log.route.ts:17-36`). No new route, no route without a key, no key read from the
  request. 401 and 403 tests stay in `route.test.ts:44-49`. The list has no owner scope by design
  (module README → Actors: all rows, one read key).
- **Injection (D04, D05, A05).** The change adds no raw SQL; `contains` values stay Prisma-bound
  parameters. Both orders are code constants, so no user-supplied sort column exists (D05 n/a).
  The index-plan test proves both statements still use the GIN trigram index: it explains the
  rendered SQL, `LIMIT $2` with `10001` inside the count subquery, and asserts no Seq Scan on
  `logging_activities`.
- **Resource consumption (S22, D10, API4).** The change lowers the read cost: the count stops at
  10,001 rows (BR8) instead of reading every match, and the `take` maximum (500) and the list
  window (`page × take` ≤ 10,000, `withListWindow`) are untouched. `MAX_LIST_WINDOW` comes from
  `@erp/shared/lib/boundary`, so no second copy of 10,000 exists to drift. The list read stays
  bounded by the window; no unbounded query is added. Known repo gap, unchanged: the database has
  no `statement_timeout`.
- **Data exposure (H04, E04, S03).** The response adds one boolean derived from a count
  (`total_capped`) and keeps `total` at 10,000 or less. No row, email, or description is exposed
  that the list did not expose. No new log line; the list writes no activity row.
- **Integrity (S10, S11, S13, S17).** Read-only change: no state, no money, no stock, no
  idempotency key is due. The activity log stays append-only (S17): this diff adds no update or
  delete path; the retention job is untouched.
- **Consistency (BR12).** Both statements take the same `where` object, so every filter applies to
  the rows and to the count. The two statements still run in one `Promise.all` (D09, no N+1, no
  query in a loop). A concurrent append between them can make `total` and the rows disagree by
  one; that read skew predates this change, is read-only, and cannot hide a row from the window.
- **Tests (T05, T11).** No assertion is skipped, weakened, or deleted. The one test-file change
  outside the AC cases passes the module constant into the AST-slice harness; the two plan
  assertions stay byte-identical in meaning. AC23 401/403 stay. AB5 (count flood) is proven by
  AC20 in the benchmark task T14 (docs track, outside this branch); AB6 (deep page) keeps its
  shared window test.
- **Configuration and supply chain (S04, S07, S08).** No new secret, env var, CORS value, or
  dependency; `bun run check:audit` is not due.
- **Identity and outbound calls (S20, S21, API7).** `/api/app/*` still accepts only a PASETO
  access token; no identity or role is read from a path, header, or body. No outbound call is
  added.

## Coverage (owasp.md)

- Idempotency: n/a — read-only list; the change posts no stock, money, or document.
- Race conditions: not found: two reads in one `Promise.all`, no state transition; read skew is
  possible between the two statements and is unchanged by this diff.
- N+1: not found: no query in a loop; the list and the count are the only two statements. T09 gap
  (no statement-count helper) recorded for the code review.
- A01 Access control / API1 / API5 / API7: not found: 3 routes, each with `requirePerm`, 401/403
  tests kept; no object id or URL in the request; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: not found: no route, CORS, header, or body-limit change; no debug
  route added.
- A03 Supply chain: n/a — no dependency or lockfile change.
- A04 Cryptography: n/a — no secret, token, or password path touched.
- A05 Injection: not found: Prisma-bound `contains`, constant `orderBy`, no raw SQL (BSEC003).
- A06 Insecure design / API6: not found: no flow a script can abuse beyond the list read, whose
  cost this change bounds; abuse-case walk below.
- A07 Authentication / API2: n/a — no login, refresh, or token change.
- A08 Data integrity: not found: no mutation, no posted record, no history write; the log stays
  append-only.
- A09 Logging and alerting: not found: no new log line; the list writes no activity row; no secret
  can enter this response.
- A10 Exceptional conditions: not found: no new error path; `AppError` and `errorHandler` are
  untouched; the service still throws nothing.
- API3 Object properties: not found: the same row DTO, plus one server-derived boolean; no request
  field sets it (S10).
- API4 Resource consumption: not found: the count is bounded at 10,001 rows; `take` max 500 and
  the list window stay; no new unbounded read. Known gap: no database `statement_timeout`.
- API9 Inventory: not found: no route or integration route added; the public surface is unchanged.
- API10 Third-party APIs: n/a — this diff calls no third-party API.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /api/app/activity-logs | ok: only `page`/`take`/filters, all validated; `total_capped` is server-derived (S10) | ok: read, no effect | ok: 403 (AC23) | n/a: all rows by design, no scope | ok: `take` ≤ 500, `page × take` ≤ 10,000 (S22) | n/a | n/a |
| POST /api/app/activity-logs/clean | ok: `mode`/`days` validated; actor from the token (S10) | ok: the Redis lock makes the second call 409, one effect (S11 n/a: not stock/money) | ok: 403 | n/a: all rows by design | ok: `days` 365–36500 (S12 n/a) | n/a: no posted record | n/a |
| GET /api/app/activity-logs/clean/:jobId | ok: `jobId` validated | ok: read | ok: 403 | n/a | n/a | n/a | n/a |

No finding converts to a new abuse-case row: the change adds no request field and no mutation.

## Re-review — CODE review be r1 F1 (S22 / API4 request-string bound)

Re-review: F1 is closed in `fix(activity-log): bound the search and email filter length`.
  `QueryActivityLogSchema.search` and `.email` carry `.max(100, ...)` after `.trim()`;
  the contract test checks 100 pass and 101 refused with the message at path `[field]`, and the route
  test checks `GET /api/app/activity-logs?search=<101>` → 422 `VALIDATION_ERROR`.
  `bun test packages/shared/src/activity-log` exit 0; `bun run --cwd packages/shared gate` exit 0;
  `bun run --cwd apps/api test src/test/activity-log/` exit 0; `bun run --cwd apps/api gate` exit 0;
  `bun run check:parity` exit 0. No new finding of any severity; Status: PASS.

## Re-review — T14 decision N5 (count plan for a text filter)

Re-review: N5 is closed in `perf(activity-log): keep the trigram count for text filters`.
  `listActivityLogs` passes `take: MAX_LIST_WINDOW + 1` only when neither `search` nor `email` is set,
  so the filtered count keeps the trigram index; `total` and `total_capped` keep their formula.
  The filtered count is unbounded, as BR8 decides; this is not a new unbounded read class.
  `env DATABASE_URL=..._test REDIS_DB=10 bun run --cwd apps/api test src/test/activity-log/` exit 0
  (AC27 as a guard); `bun test --serial src/test/migration/activity-log-index-plans.test.ts` exit 0;
  `bun run --cwd apps/api gate` exit 0; `bun run check:parity` exit 0. No new finding; Status: PASS.
