# Bulk FG status backend code review, round 1

Reviewed commit `9fe0dd2a6ea25ac00a3640634f6fff45d2ada59b`

Reviewer Claude Code 2.1.310, Opus, high effort.

Verdict: APPROVED
Summary: T1–T3 meet the approved scope: only the checked FG slugs, 1–500 entries, one status in one transaction, the whole batch rejected on any missing, trashed, or Prodev-protected change, and bounded blocker details. The FG rows are locked in ID order before the Prodev check, which matches Prodev's `lockFgs`. Unchanged rows keep their status and metadata, and the auth, body limit, and audit work as planned. There are no high or medium findings, only two low ones about test strength and duplicated code.

Findings:
- id: F1
  severity: low
  rule: T07, D14
  path: apps/api/src/test/inventory/fg/fg.service.test.ts:491
  evidence: [Certain] The test is named "serializes overlapping status assignments regardless of input order", but swapping the slug order does not change the SQL lock order. Both calls run `WHERE slug IN (...) ... ORDER BY id FOR UPDATE` (`fg.service.ts:474-478`). Without `ORDER BY id`, both transactions would still lock rows in the same scan order, so the test cannot fail when the ordering is removed. That ordering exists to avoid deadlocks with Prodev's `lockFgs` (`prodev.lock.shared.ts:48-53`, which locks by slug or ID in ID order). The only Prodev race test (`prodev-guard.test.ts:199-227`) uses a single FG, so no test protects the multi-row lock order. Today's outcome is correct: the result is `[0, 2]` and both rows end up PENDING.
  fix: Rename the test to describe what it actually proves, for example "the second overlapping batch sees the committed status and changes nothing". You may also add a held-lock test: transaction A locks the higher-ID FG, then a bulk call for both FG starts. Assert that the lower-ID row is locked while the bulk call waits, by checking that a `SELECT ... FOR UPDATE NOWAIT` on it fails. Recording this as a known gap in the plan ledger is also acceptable.
- id: F2
  severity: low
  rule: - (AGENTS.md Coding guidelines 3, "Reuse before you write")
  path: apps/api/src/modules/application/inventory/fg/fg.service.ts:474
  evidence: [Certain] `changeBulkStatus` (`fg.service.ts:474-478`) repeats the live-FG lock query from `setForecastEligibility` (`fg.service.ts:447-451`): `SELECT … FROM "finish_goods" WHERE slug IN (${Prisma.join(slugs)}) AND deleted_at IS NULL ORDER BY id FOR UPDATE`. AGENTS.md moves a pattern to one shared place the second time it appears. If someone later changes one copy (lock clause, deleted filter, order), the two FG bulk writers drift apart on the BR19 lock protocol.
  fix: Extract a local helper in `fg.service.ts`, for example `lockLiveFgsBySlug(tx, slugs)`, that returns `id, slug, code, status, is_others` in ID order. Call it from both functions. Do not move it to `src/lib/` (A08).

Coverage:
- Files checked: the complete diff `/tmp/erp-fg-status-code.Z1Eerl6g/backend-r1.diff` (7 files, 532 lines); `fg.route.ts:1-150`; `fg.controller.ts:55-89`; `fg.service.ts:439-524`; `fg.schema.ts` (backend, `export *` from `@erp/shared`); `inventory/shared/prodev-member.shared.ts`; `prodev/internal/prodev.lock.shared.ts`; `lib/errors.ts` (`ConflictError` details, `PayloadTooLargeError`); `middleware/request.logger.ts`; `fg/sheet/sheet.utils.ts`; `prisma/schema.prisma` FinishGood (`code` VarChar(100), `slug` VarChar(150) globally unique, `@updatedAt`); route, service, and Prodev guard test files (cleanup hooks, race tests at `prodev-guard.test.ts:199-227`).
- Docs checked: plan `docs/plans/2026-11-10-fg-bulk-status.md` (T1–T3, N1–N3, ledger); `docs/modules/inventory/fg/README.md` (B1–B5, AC, AB1–AB6, SOP decisions); `api.md`; `docs/reviews/2026-11-11-fg-bulk-status-be-security.md`; `.agents/prompt-review.md`; `backend-code-review` high-miss table; `rules/owasp.md`; `rules/security.md` (S02, S06, S10, S22, S26).
- Auth [Certain]: the route checks `requirePerm(PERMISSIONS.inventory.fgWrite)` first (`fg.route.ts:101`). The actor comes from the token (`fg.controller.ts:72`). The strict schema rejects `updated_by` with 422. Tests cover 401 and 403 with `is_system: false` and a reader permission.
- Route matching [Certain]: `/bulk/status` does not collide with `/status/:slug` (`fg.route.ts:92`) or `/:slug` (registered later at `:138`).
- Lock order [Certain]: rows are locked in ID order with `FOR UPDATE` before `findOpenProdevMemberFgIds`. This matches Prodev's global order (Projection → ForecastGroup → FG) and takes no new lock type. Under READ COMMITTED, the membership read after the lock sees a Prodev membership that has committed.
- Deletion and adoption races [Likely]: if a soft delete commits while the bulk call waits, the locked SELECT re-checks the row, drops it from the result as trashed, and reports UNAVAILABLE. A Prodev ADOPT create racing a bulk call is tested over 4 rounds: exactly one succeeds, and an OPEN projection never ends with an ACTIVE member.
- Unchanged rows [Certain]: the Prodev check and `updateMany` apply only to `changingIds`. A protected FG that already has the target status passes (`prodev-guard.test.ts`). Rows with the same status keep `updated_by` and `updated_at` (service test `toEqual(same)`). Replay returns 0.
- Expected errors and no-op [Certain]: any blocker returns 409 `FG_BULK_STATUS_BLOCKED` with `{ blocked }`, one entry per requested slug in the order sent, after duplicates are removed. The schema accepts these details, and the slug and code limits match the database. When nothing changes, the response is 200 with `changed_count: 0`, plus one activity entry.
- Body limit [Certain]: the 512 KiB limit runs after `requirePerm` and before `validate`, and the test checks for 413 `PAYLOAD_TOO_LARGE`, not 422. The largest valid body (500 × 150 characters, 6 bytes each when JSON-escaped) stays under 512 KiB. `requestLogger` never re-reads a 413 body.
- Contract and code parity [Certain]: the backend imports the shared schemas through `export *`. The response `changed_count` limit (0–500) matches the request limit. The details union requires `code: null` for UNAVAILABLE and a string code for PRODEV_OPEN_MEMBER, and the service builds entries the same way.
- S10 [Likely] not a finding: the target status is the user's chosen lifecycle value for FG master data. The existing single-row endpoint already accepts it from the client. It is not a server-computed workflow status, and the service still enforces Prodev BR12.
- Sheet sync and integration [Certain]: the sheet mirror has no status column (`sheet.utils.ts:15-25`), so no enqueue is needed, which matches `changeStatus`. Prisma's `@updatedAt` advances only on changed rows, so the integration catalog's incremental sync sees exactly those rows.
- Audit log [Certain]: the longest description is about 213 characters, under the 255 limit. It contains only the enum status, a count, and a slug read from the database.

### Coverage (owasp.md)
- Idempotency: n/a. This endpoint is not a stock, money, or document write (S11). Assigning the same status again does nothing (AB5, service replay test).
- Race conditions: low finding F1, a test-strength gap only. Checked: the check-then-act runs in one transaction behind ID-ordered `FOR UPDATE`; there are overlap and Prodev ADOPT race tests; `updateMany` touches only the rows locked in that transaction.
- N+1: not found. Checked by hand: one lock query, at most one membership query, one `updateMany`; the blocker loop runs in memory.
- A01 Access control / API1 / API5 / API7: not found. `requirePerm(fgWrite)` with 401 and 403 tests; FG master data has a global scope with no owner, so there is no IDOR; no outbound URL; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: not found. 512 KiB body limit, strict schema; CORS and secure headers unchanged.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. Uses the existing PASETO auth; no new secret.
- A05 Injection: not found. `Prisma.sql` and `Prisma.join` tagged templates; NUL and blank slugs rejected; the log text holds only an enum, a count, and a slug from the database.
- A06 Insecure design / API6: not found. Walked AB1–AB6; the batch rejects as a whole; the Prodev BR12 guard runs under lock. The endpoint has no rate limit, which is acceptable for an authenticated master-data write with a bounded batch.
- A07 Authentication / API2: not found. Uses the existing app-router authentication; the 401 test exists.
- A08 Data integrity: not found. Activity log after success; the transaction rolls back on any blocker; no posted or history record touched.
- A09 Logging and alerting: not found. One `logActivity` entry with status, count, and first slug; no secrets. Alerting has no rule (out of scope).
- A10 Exceptional conditions: not found. `ConflictError` goes through `errorHandler`; other failures use the standard envelope. A Prisma transaction timeout (P2028) would return a generic error, which is the existing behavior.
- API3 Object properties: not found. The strict request rejects extra or forged fields; the response is `{ changed_count }`; details contain only requested slugs, product codes, and reasons.
- API4 Resource consumption: not found. Body ≤ 512 KiB, ≤ 500 slugs, ≤ 150 characters each, a 15 s transaction timeout, three queries in total.
- API9 Inventory: n/a for this round. The Postman entry belongs to T7, which is pending by design.
- API10 Third-party APIs: n/a. No outbound call.

Limitations: As instructed, I ran no tests, typecheck, conventions, arch, or `check:security`. The pass/fail claims rely on the author's evidence. The track typecheck was still running at handoff, so I do not count it as passed. I did not verify the `docs/lessons/` review lessons or the full Prodev create and finish code paths beyond the lock helper and the race test. T4–T7 (frontend, final docs, Postman) are out of scope for this round.

## Author notes

The post-change API gate finished with exit 0, including 23 architecture tests and the API typecheck.
The route also inherits the application's global rate limiter.

## Proposed dispositions

| Finding | Decision |
|---|---|
| F1 | Rename the overlap test to describe its observed committed-status behavior. |
| F2 | Share the live FG row lock query within the FG service. Keep the same lock order and callers' results. |
