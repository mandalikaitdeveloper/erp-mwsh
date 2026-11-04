# Security evidence — forecast-buffer (backend)

Skill: backend-security-review
Scope: apps/api (modules/application/forecast/rm/buffer, forecast/rm/rm-forecast.route.ts), packages/shared (forecast/rm/buffer.schema.ts, read only)
Tier: Full (track be, tasks T3 and T4), diff `fb2aaf3e..HEAD` (commits `ccace235`, `28c469e0`).
Reviewer: claude:sonnet (builder). The code review gate is a separate model family (flow §7).

Routes reviewed: 5
- `GET /api/app/forecast/rm/buffers` → `requireAnyPerm("forecast:read", "forecast:rm:read")`, `validate("query")`.
- `GET /api/app/forecast/rm/buffers/active` → same permission, no input.
- `POST /api/app/forecast/rm/buffers` → `requirePerm("forecast:rm:buffer")`, `validate("json")`, `logActivity` CREATE.
- `PATCH /api/app/forecast/rm/buffers/:id` → same key, `validate("param")`, `validate("json")`, `logActivity` UPDATE.
- `DELETE /api/app/forecast/rm/buffers/:id` → same key, `validate("param")`, `logActivity` DELETE.

Findings:
- F1 (low, correctness, D03/T07): no test proves that a PATCH `{ is_active: true }` on an unknown id keeps the current active buffer.
  The service runs `updateMany` first, then `update`. P2025 aborts the transaction, so the rollback restores the old active row. The behavior is correct by construction but unproven.
  Proposed fix: add a route or service test: active "Normal", PATCH `{ is_active: true }` on id 999999 → 404, "Normal" stays active.
  Disposition: accepted (fixed in 2795906b). Service and route tests prove 404 and the old buffer stays active.
- F2 (low, error mapping, E03): `conflictFor` maps every P2002 that is not on `name_key` to "Buffer aktif berubah, muat ulang".
  Today the table has only two unique indexes (`name_key`, `rm_forecast_buffers_one_active`) and the primary key, so the mapping is exact. A future unique index would get the wrong message.
  Proposed fix: test `isPrismaUniqueErrorOn(error, "is_active")` explicitly and rethrow other P2002 errors. Only needed when a unique index is added.
  Disposition: accepted (fixed in 52c1de82, tests in 2795906b). `conflictFor` maps `name_key` and `is_active` explicitly and returns any other P2002 unchanged.
  Prisma 7.9.1 with adapter-pg reports the partial index as `meta.target` containing `is_active` (test reads the real database error). Guard removal: without the `is_active` mapping the AC5 and F6 tests fail with the raw Prisma error.
- F3 (low, logging, S26): `logActivity` descriptions put the buffer name (user text, max 100 characters) into the message string.
  The same pattern exists in `anchor-group.controller.ts`. The text goes to the activity log table, not to a header or a redirect. Impact: log readers see user text.
  Proposed fix: none needed while the activity log is a table read through the UI. Record for the later logger change.
  Disposition: rejected (`anchor-group.controller.ts` uses the same `logActivity` text pattern; the log is a table, not a header or redirect).
- F4 (low, resource limits, S15/S22): the list uses `contains` with `mode: "insensitive"` on `name` without a trigram index, and the routes have no `rateLimiter`.
  The table holds at most 100 rows (BR6, advisory lock + count), `take` ≤ 100, and `search` ≤ 100 characters, so each query is bounded. No other forecast route has a limiter.
  Proposed fix: none needed at 100 rows.
  Disposition: rejected (no forecast route has a `rateLimiter`; the table is capped at 100 rows).
- F5 (info, integrity, D13): the cap of 100 is a service check under `pg_advisory_xact_lock`; no database constraint holds it. A direct SQL insert can pass 100.
  Proposed fix: none; the cap is a soft business limit. The held-lock test proves the lock (guard removed once: the test fails).
  Disposition: no change.
- F6 (info, integrity, D12): the parallel activation test starts with no active buffer. A parallel activation of two buffers while a third is active is not tested.
  There, both `updateMany` calls may lock the same old row and both transactions may succeed in turn, so the last one wins and no 409 occurs. This is expected, not observed.
  The partial unique index still guarantees at most one active row. With no active buffer, exactly one wins and the loser gets 409 (AC5 test, index removed once: the loser no longer gets 409).
  Proposed fix: none; README AB3 asks only for one active row.
  Disposition: accepted as a test (fixed in 2795906b). Observed with a held-lock race and C active: exactly one of A and B wins, the loser gets 409 "Buffer aktif berubah, muat ulang", C is inactive, one row is active. README AB3 is unchanged.
- F7 (info, integrity): delete has no reference check because no record refers to a buffer yet (README SOP D11). The later forecast change that reads the active buffer must revisit this.
  Disposition: no change.
- O1 (medium, integrity, T07, orchestrator finding): the AC5 test used Pattern A (`Promise.allSettled`). If transaction A commits before B starts, B's `updateMany` deactivates A and both succeed, so the "one 409" assertion depended on timing (flaky).
  Fix: Pattern B in `buffer.service.test.ts`. A test transaction holds `FOR UPDATE` on rows A and B; both `update` calls start with `.then()`; the test waits for 2 lock waiters in `pg_stat_activity`; it releases; it asserts one fulfilled, one 409, one active row.
  Disposition: accepted (fixed in 2795906b). Guard removal proof: with the `is_active` 409 mapping removed, the AC5 and F6 tests fail with the raw "Unique constraint failed on the fields: (`is_active`)" error; the mapping is restored in 52c1de82.

Remediation: F1, F2, F6, O1 fixed in 52c1de82 (service) and 2795906b (tests). F3, F4 rejected; F5, F7 no change.
Remediation: the duplicate-name 409 now carries `details` `[{ path: ["name"], message }]` (fe-security #2), so the web form maps it without a message match. The activation-race and cap 409 keep no details. Commit: 3b67a072.
Re-review: the backend-security-review checklist was run on the continuation diff `5803fdd8..HEAD` only (service `conflictFor` and test files). No new route, permission, SQL, input, or data exposure. The only service change narrows error mapping and returns the original error for unknown P2002.

Checked, no issue:
- Authorization (S01): 5 of 5 registrations carry `requirePerm` or `requireAnyPerm` first. Route tests: 401 on all five, 403 with `is_system: false` on POST, PATCH, DELETE for `forecast:read` only, `forecast:rm:read` only, and no key; 200 on both GETs for both read keys; `forecast:rm:buffer` alone cannot read.
- Scope (S05, S09): buffers belong to no owner, warehouse, or tenant (README AB4). No scope check applies and no isolation is claimed.
- Input (H02, H03): every body, param, and query goes through `validate`. The request schemas are strict, so `id`, `name_key`, `created_by`, and unknown fields give 422 (AB1 test). Percentage 0, 1000, and 10.123 give 422. PATCH with an empty body gives 422. `take` max 100. No `z.coerce.*`.
- Server-computed fields (S10): `name_key`, `created_by`, `updated_by`, and timestamps come from the service and the token. The actor is `c.get("user").email`.
- SQL (D04, D05, D09): the one raw statement is a tagged template with a constant key. Order is a fixed array. No `await` in a loop; the list runs `count` and `findMany` in `Promise.all`.
- Races (D12–D14, T07): AB2 (parallel create, same name) → one 201 and one 409 (P2002 on `name_key`; index removed once: both rows stored). AC5 (parallel activation) → one active, one 409 "Buffer aktif berubah, muat ulang". AB5 (cap) → held-lock test (advisory lock removed once: the test timed out because the create never waited). No retry on a lost race (N1).
- Transactions (D03): create with `is_active` and the activation switch each run in one `$transaction`; a failed create (duplicate name) keeps the old active buffer (tested).
- Data exposure (H04, E04): the response maps through `BUFFER_SELECT`; `name_key` is never selected. `percentage` is a number. P2002 and P2025 map to `AppError` text in Indonesian; no Prisma text reaches the client.
- Secrets and config (S04, S07): no env var, no dependency, no secret added. `bun audit` not run (no dependency change).
- Jobs and integrations (J04, C04): none added.
- Activity log (S02): one row per successful mutation (create, update, delete); a failed mutation (404, 409, 422) writes none (tested for 404).

Abuse-case walk:

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /buffers | ok (strict 422, S10) | ok (one 201, one 409) | ok (403) | n/a | ok (422 for 0, 1000, 10.123) | n/a | n/a |
| PATCH /buffers/:id | ok (strict 422) | ok (one active, 409 on a lost race) | ok (403) | n/a | ok (422) | n/a | n/a |
| DELETE /buffers/:id | n/a | ok (second call 404) | ok (403) | n/a | n/a | n/a | n/a |

Coverage (owasp.md):
- Idempotency (S11): n/a. The module posts no stock, money, or document. A repeated create gives 409 on the unique name; a repeated delete gives 404.
- Race conditions: checked. Tests for AB2, AC5, AB5 with guard removal.
- N+1: not found. The list uses two queries; the other functions use one or two queries.
- API1 BOLA, API5 function-level authorization: not found; every route has a permission and a 403 test. Objects have no owner.
- API2, API3, API4, API6–API10: not found or n/a. Strict schemas, bounded `take`, no outbound call, no new env var, no secret, the route is mounted before `/:rm_slug`, and `/active` registers before `/:id`.
- OWASP A01–A10 (2025): A01 checked (permissions); A03 checked (tagged SQL only); A04 checked (DB constraints back BR1–BR3); A05 n/a (no config change); A06 n/a (no dependency); A07 n/a (no auth change); A08 n/a; A09 checked (activity log per mutation); A02, A10 n/a.

Status: PASS
