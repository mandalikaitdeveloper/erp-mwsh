# Security review: be track of the QC special test (T10–T16)

Date: 2026-12-22
Branch: feature/qc-special-test-be
Plan: docs/plans/2026-12-21-qc-special-test.md (T17)
Position: BE (Orca worker, task `task_5d317db45f89`; this run is the `self-review BE`)
Diff: `git diff ef0f48778..21bdc5f73 -- apps/api` (T10 `83833f211`, T11 `2aef3fb48`, T12 `8ca4c68ae`, T13 `4d0743801`, T14 `4ddc7112e`,
T15 `a6f995d0f`, T16 `21bdc5f73`); the contract `3283bd065` (ARC) is read as input only

Scope: apps/api (qc/incoming the special tests of a quality check, the photo limits per test, the destructive Goods Issue, the correction and the decision view; qc/internal goods-issue `specialTestHold`, sampling plan purpose, the mark reads; qc/sampling-standard `POST /:slug/set-special-default` and the archive guard; qc/issue the reversal guard of BR23 and the list and detail fields; purchase/internal reject-followup and purchase/po/reject-followup the REJECT lines and the photo link of AB11; apps/api/src/test/migration/qc-special-test.migration.test.ts the AB12 triggers)
Skill: backend-security-review
Findings: 5 found, 0 open. Severity count: High 0, Medium 0, Low 5. BE-SEC-01 (low, A10, S05, H02): accepted risk, follow-up for ARC. BE-SEC-02 (low, S22, H02): accepted risk, follow-up for ARC. BE-SEC-03 (low, D13, T11): accepted, fixed. BE-SEC-04 (low, T07): accepted, fixed. BE-SEC-05 (low, T07, D14): rejected.
Disposition: orchestrator, continuation after T17 (Orca task `task_48e3829c43f6`).
Remediation:
- BE-SEC-03, commit `f093e6fb9`: `qc-special-test.migration.test.ts:526-538` adds two AB12 rows, rule `balance`. A special-test Goods Issue set to
  REVERSED without the lowered balance, and a reversed one set back to POSTED without the raised balance (reversal fields cleared, so
  `qc_issues_reversal_check` passes). Each is refused at the commit by `qc_lots_special_sample_balance`. Each RED case commits in the RED
  schema with only that rule emptied.
- BE-SEC-04, commit `3b8c8b1ef`: `incoming.special-test.race.test.ts:104` pins `STALE_VERSION`, no decision, no special-test Goods Issue, and
  the lot and HOLD stock at 10 (issued 20). The new case `:124` reads the lot after the manual Goods Issue. It is refused with
  `QC_SPECIAL_SAMPLE_ABOVE_LOT` (BR21) under the lot lock, with the same stock state.
- Coding guidelines 6, commit `9d532b3a5`: `readDefaultSamplingStandard` removed from `qc/internal/sampling-standard.shared.ts`. Its three test
  reads use `prisma.qCSamplingStandard.findFirst({ where: { is_default: true } })`; the matrix read keeps `samplingStandardInclude`.
- BE-SEC-01, BE-SEC-02: no change. `packages/shared` is not edited on this branch (contract `3283bd065`, ARC).
- BE-SEC-05: no change; see the rejection below.
Re-review:
- BE-SEC-03: closed. The two new rows pass on the main schema. Their RED cases commit with the balance rule emptied, so each row sees
  that one rule (`bun test --serial src/test/migration/qc-special-test.migration.test.ts`: 36 pass, 0 fail).
- BE-SEC-04: closed, with RED by a broken guard (patch applied, file run, restored with `git apply -R`; never committed).
  Case `:104` with both version guards off (`incoming-lock.shared.ts:60,81`) answers `QC_SPECIAL_SAMPLE_ABOVE_LOT`, not `STALE_VERSION`: RED.
  With one of them off, the other still answers `STALE_VERSION`: the two guards back each other up.
  Case `:124` with `assertSpecialSamplesFit` off answers `STOCK_INSUFFICIENT` (the HOLD balance), not `QC_SPECIAL_SAMPLE_ABOVE_LOT`: RED.
- Track checks on `9d532b3a5`: API gate exit 0 (conventions 0 error, 0 warn; arch 74 pass; tsc exit 0).
  `bun run --cwd apps/api test src/test/qc/`: 1509 pass, 0 fail. `bun run --cwd apps/api test src/test/purchase/po`: 1204 pass, 0 fail.
  `bun run --cwd apps/api test:migration`: 711 pass, 3 skip, 1 fail. The fail is `shipment-arrival.migration.test.ts:264`, pre-existing (L358).
  `bun run check:parity`: 0 error, 0 warn.
- Scan on `f5cd97aa7` (the fixes and this file): `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`
  (base `ed062d6ff`, no fetch) → `security-quality: PASS (84 changed files, 1 security scope(s))`, exit 0.
- CODE review be r1, dispatch B (B5 `2be0ce83a`, B7 `d25004a9a`, B8 `dfd081348`, B9 `977cca691`): tests and
  `src/test/fixtures/statements.ts` only; no production source changed. The backend-security-review checklist ran again on the touched files.
  No secret or live S3 call is added: `putObject` and `deleteObject` stay spied as external IO. No internal QC function is spied (T04).
  The tests now isolate the PO category check (S01, S05, AB4), the refused parse without an upload (S19, AB5), and the strict object of
  AC26 (S10, AB1). They also prove the rollback of the destructive post (D12). No new finding.
- RED by a temporary mutation per finding (patch applied, file run, restored with `git apply -R`; never committed):
  B5 two QCG allocations (`incoming-decision-posting.shared.ts`) and the post after `createDefects` (`incoming.decision.service.ts`).
  B7 both category checks off (`incoming.decision.service.ts`, `incoming-lock.shared.ts`) and the lot filter of the earlier photos off
  (`incoming-decision-photos.shared.ts`). B8 `QC_DECISION_MAX_SPECIAL_TESTS` 4 and a non-strict special test (`packages/shared`). B9 is labels only.
- Track checks on `977cca691`: API gate exit 0 (conventions 0 error, 0 warn; arch 74 pass; tsc exit 0).
  `bun run --cwd apps/api test src/test/qc/`: 1514 pass, 0 fail. `bun run --cwd apps/api test src/test/purchase/po`: 1204 pass, 0 fail.
  `bun run --cwd apps/api test:migration`: 711 pass, 3 skip, 1 fail. The fail is `shipment-arrival.migration.test.ts:264`, pre-existing (L358).
  `bun run check:parity`: 0 error, 0 warn.
- Scan on `d2fc07a8d` (the test fixes and this file): `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`
  (base `ed062d6ff`, no fetch) → `security-quality: PASS (85 changed files, 1 security scope(s))`, exit 0.
Status: PASS

Status rule: PASS means no high or medium finding is open, and every low finding has a disposition.

## Routes reviewed

36 routes of the touched modules:

- `qc/sampling-standard`: 11. New: `POST /:slug/set-special-default` with `requirePerm(qc:sampling-standard:publish)` first, then the
  body limit, `validate("param")`, and `validate("json")`. The other 10 keep their key first (BSEC001).
- `qc/incoming`: 15 (10 in `incoming.route.ts`, 5 in `incoming.decision.route.ts`). Changed in behavior: `POST /:slug/decisions`
  (special tests, photo limits per test, destructive Goods Issue), `GET /:slug/sampling-plans` (query `purpose`, a `z.enum`), the detail
  (special plan, blockers, stored special tests), the correction (BR19), and Keputusan Akhir (the destroyed units are not samples).
- `qc/issue`: 8. Changed: the reversal (BR23 guard, `special` balance), the list (lot code, special test name), the detail
  (`reversal_blocked`). Keys unchanged; `POST /` still takes `qc:issue:write`.
- `purchase/po/reject-followup`: 2. Changed: the lines of the follow-up and the photo link (`GET /:slug/reject-followups/photos/:photoSlug`)
  show only the lines that make up REJECT (AB11). The PO detail reads the same `loadRejectFollowups`.

No route lost its gate. No `me/` route and no global lookup list is in scope.

## Items the T17 row names

- **The internal `specialTestHold` option** (`qc/internal/goods-issue.shared.ts:154-175,258`). It is a TypeScript field of the posting
  context, not a request field. Its only caller is `postSpecialTestIssues` (`incoming-decision-posting.shared.ts:162-169`), which posts
  the destroyed units of the check that the same transaction saves. `postGoodsIssue` (the Goods Issue service) has a context type
  without it, and `issue.service.ts:406-417` builds the document and the context field by field. It skips only
  `assertNoFinalDecisionWaits` and lets a DIRECT lot in Gudang QC give HOLD; the lot version, the receive correction, the count, the
  HOLD balance, and the warehouse guards stay. Tests: `issue.service.test.ts:569-600` (the route refuses a body with `specialTestHold`
  through the strict object, and the service ignores the field: 400 `QC_ISSUE_CONDITION_INVALID`); `incoming.special-test-issue.test.ts:133`
  (AC39: a manual HOLD issue of the DIRECT lot stays refused after a destructive check). Not found.
- **The strict item** (contract `incoming-decision.schema.ts:46,83-101,105-125,213`). The decision item, the special test, its lines,
  and the photo references are strict objects; `QCSpecialTestDefectInputSchema` extends a strict object and stays strict. The destroyed
  quantity is `planned[index].plan.sample_size` from the server plan (`incoming.decision.service.ts:172`); no request field reaches it
  (S10, AB1). Test: `incoming.special-test.routes.test.ts:84-107` (a destroyed quantity and a Goods Issue line answer 422, nothing saved).
  Not found. Two field bounds are BE-SEC-01 and BE-SEC-02.
- **The photo count before upload** (`incoming.decision.service.ts:229-230`; `incoming-decision-photos.shared.ts:379-392`).
  `checkDecisionPhotos` checks sizes and references first (no byte read). After the first replay lookup, `exceedsPhotoLimits` (5 in the
  visual test, 5 in each special test) stores no file. The refusal then comes from `assertDecisionPhotoRules` under the locks after the
  second replay lookup, with the same `photoLimitIssues`, so the stored list is never empty for a request that passes (no
  `stored[...]` read of a missing file). Four or more special tests are refused by the parse before the service. Tests:
  `incoming.special-test.test.ts:330` (AC23, AB5: `put` never called, saved state equal), the N4 test after it, and
  `incoming.special-test.routes.test.ts:176` (AC22 5 + 5 photos stored, AC23 422 with no stored file). Not found.
- **The triggers of AB12** (contract migration `20261221152205_qc_special_test`, lines 370-608; test
  `qc-special-test.migration.test.ts:460-541`). The match trigger (insert of a test, of a special-test Goods Issue, and insert, update,
  or delete of its item) and the balance trigger (insert of a lot with a balance, update of `special_sample_qty`, status change of a
  special-test Goods Issue, item changes) are deferred constraint triggers. Each takes a transaction advisory lock on its key and refuses
  another isolation level. The test runs every AB12 attack of the README row at the commit, with a RED case per row that commits with
  only that rule off: a Goods Issue linked to a non-destructive test, a changed item condition, a second item, a lot inserted with
  `special_sample_qty` 13 as REJECT 987, a special-test Goods Issue without the raised balance, and a raised balance without a Goods
  Issue (also beside a plain sampling Goods Issue). Found: BE-SEC-03 (a status forge has no row).
- **The photo access of AB11** (`purchase/internal/reject-followup.shared.ts:51-55,66-81,115-118`; `reject-followup.service.ts:126-139`).
  `isFollowupPhoto` reads the lines through `defectsOf`, which keeps only `rejectDefects` lines (special-test BR13), so a photo of a
  destructive line is not a follow-up photo. The category check runs before the lookup; a refused photo is 404 before any presign.
  Tests: `po.reject-followup.test.ts:542` (AC44: only the 3 visual lines and their photos) and `:556` (AB11: the destructive photo
  404 on the same PO; the visual, non-destructive, and sorting photos 200). Not found.

## Open items from earlier reports, judged

- **T14: the AB9 "manual first" race order passes with any single guard removed.** Judged: no security gap, a test-strength gap. The
  check is refused by redundant guards under the lot lock: the stale `expected_lot_version` (`incoming-lock.shared.ts:60`), the plan key,
  BR21 (26 > 10), and the `hold_qty >= 0` CHECK of `qc_lots` (`20261019090000_qc_incoming/migration.sql:878`) [Likely]. The invariant
  "hold_qty never below 0" holds with any one removed. The test asserts only `not "decided"`, so it cannot show which guard refused.
  Recorded as BE-SEC-04.
- **T12: `readDefaultSamplingStandard` has no production caller** (`qc/internal/sampling-standard.shared.ts:61`). Judged: no security
  impact. The function reads one row by a fixed condition and no route reaches it. The production callers left in T12 (`8ca4c68ae`); its
  remaining users are `sampling-standard.service.test.ts:508,548` and `sampling-standard.publish.test.ts:267`. This branch made it
  unused, so AGENTS.md Coding guidelines 6 asks to remove it (switch the three test reads to `prisma.qCSamplingStandard.findFirst`) or to
  keep it with a reason. Passed to the CODE review; not a security finding. Removed in `9d532b3a5` (see Remediation).

## 🟢 Low

1. **BE-SEC-01 — `packages/shared/src/qc/incoming/incoming-decision.schema.ts:97` (`QCSpecialTestFieldsSchema.sampling_standard_slug`) —
   a NUL character in a chosen version slug reaches Postgres (A10, S05, H02)**
   Evidence: the field is `StockSlugSchema.optional()` without `refuseNulCharacter`. `planDecision` sends it in
   `slug: { in: chosenSlugs }` (`incoming-decision-rules.shared.ts:207`). Postgres text refuses `0x00`, so the save answers 500
   instead of 422 [Likely; not run in this launch]. The item `sampling_standard_slug` (`:117`) has the same shape since
   sampling-standard-simplify (pre-existing); the special test copies it. The refusal deletes the stored photos (existing catch).
   Risk: no data leak and no write; an error log and a 500 for a crafted body by a user with `qc:incoming:sampling-choose`.
   Fix (owner ARC, the contract is locked): wrap both slugs in `refuseNulCharacter`, with a shared schema case and a route case
   (422 at `decision_items.0.special_tests.0.sampling_standard_slug`), test first.
   Disposition: accepted risk, follow-up for ARC. The fix needs a locked-contract change. The item slug has had the same shape since
   before this branch.

2. **BE-SEC-02 — `incoming-decision.schema.ts:78-81` (`SpecialTestTotalIssueSchema`) — no upper bound in the shared schema (S22, H02)**
   Evidence: `z.number().int().min(0)`. Zod 4 `.int()` keeps it a safe integer. The service refuses a value above n unit in
   `assertCheckRules` (`incoming-decision-rules.shared.ts`, `specialTestIssues`) before any write [Certain]; AC9 tests it.
   Risk: none beyond a 422; the rule "every number has a range in the shared schema" is not met.
   Fix (owner ARC): add `.max(QC_SAMPLING_PLAN_MAX_LOT_QTY)`, or reject the finding with the evidence above.
   Disposition: accepted risk, follow-up for ARC. The fix needs a locked-contract change; the service bound refuses the value today.

3. **BE-SEC-03 — `apps/api/src/test/migration/qc-special-test.migration.test.ts:462-519` — no AB12 row forges the status of a
   special-test Goods Issue (D13, T11)**
   Evidence: the trigger `qc_issues_special_sample_balance` (AFTER UPDATE OF status, migration line 519) refuses a Goods Issue set to
   `REVERSED` without lowering `special_sample_qty`, or set back to `POSTED` without raising it. No AB12 case and no RED case runs this
   path; AC32 runs only the valid reversal, and AC41 shows a refusal by the status CHECK, not by this trigger.
   Risk: a later change to that trigger (its WHEN clause) passes the suite; a direct status write could then give destroyed units back to
   the lot balance and reach REJECT with a false sum.
   Fix (owner BE): add the row "a special-test Goods Issue set to REVERSED without the lowered balance" with its RED case, rule `balance`.
   Disposition: accepted, fixed in `f093e6fb9` (both directions: REVERSED and back to POSTED). See Remediation.

4. **BE-SEC-04 — `apps/api/src/test/qc/incoming/incoming.special-test.race.test.ts:98-114` — the AB9 "manual first" case does not pin
   its refusal (T07)**
   Evidence: see the judged T14 item. The test asserts `decided !== "decided"`, so it stays green when the guard that refuses changes.
   Risk: no exploit today; the race test loses its value as a regression proof of the lot lock.
   Fix (owner BE): assert the exact code of the refused check (the lot version guard answers `STALE_VERSION` first [Likely]) and the
   stock state. Add a second case where the check reads the lot after the manual Goods Issue (a fresh version), so BR21 and the HOLD
   balance refuse it under the lock (`QC_SPECIAL_SAMPLE_ABOVE_LOT`).
   Disposition: accepted, fixed in `3b8c8b1ef`. See Remediation and Re-review (RED per case).

5. **BE-SEC-05 — `apps/api/src/modules/application/qc/issue/issue.service.ts:549-555` — no deterministic race test of the BR23 reversal
   against the final decision or "Tolak seluruh lot" (T07, D14)**
   Evidence: the reversal checks `decidedLotOf` under the lot locks (`lockIssueWithLots` → `lockLotsWithIncomings`), and the final
   decision and the rejection take the same Incoming and lot locks in the same order [Likely]. AB10 tests run in sequence only.
   Risk: a later change to the lock order could let a reversal commit beside a final decision and give units back to a decided lot; the
   `qc_lots` status CHECK refuses the REJECT case; a database guard for the RELEASE case was not found [Guessing].
   Fix (owner BE): add a held-lock race test (`holdLock` on the lot): the final decision queued first wins and the reversal answers 409
   `QC_SPECIAL_SAMPLE_LOT_DECIDED`; the reversal queued first wins and the final decision reads 1.000 undecided.
   Disposition: rejected. `apps/api/src/test/qc/incoming/incoming.special-test-followup.test.ts:360` (T15) already has these held-lock races.
   A reversal runs against the final decision and against "Tolak seluruh lot", in both orders (`:391`, `:411`). This review missed them.

## Coverage (owasp.md)

- Idempotency: not found. The decision hash adds `special_tests` only when present (`incoming.decision.service.ts:189`), so an
  older retry keeps its hash. The Goods Issues of the destroyed units share the decision key and store no key of their own; replay and
  conflict tests AB2 (`incoming.special-test-issue.test.ts:288-316`), ten parallel sends (`incoming.special-test.race.test.ts:64`).
  `setSpecialDefault` runs in `standardWrite` (advisory lock of the key, replay read, then the table lock); tests
  `sampling-standard.idempotency.test.ts:559,623`. The reversal keeps its existing S11 flow. Per L222, every mutating endpoint of the
  changed services keeps its key.
- Race conditions: BE-SEC-04 (low, test strength, fixed) and BE-SEC-05 (rejected: `special-test-followup.test.ts:360`). The destructive Goods Issue posts under the Incoming and lot locks of
  the decision, in its transaction; the deferred triggers check the match and the balance at the commit with advisory locks. The mark
  move locks the target and the current holder FOR UPDATE in id order under `SHARE ROW EXCLUSIVE`; `planDecision` reads both marks under
  `SHARE` mode, so a move between open and save gives `SAMPLING_PLAN_CHANGED` (AB7, `incoming.special-test.test.ts:285`).
- N+1: not found. Special tests are one `createMany`; the destroyed units one number allocation and one batch posting (D09);
  `readLineTests` and `readSpecialTestVersions` are one statement each and none without a special test; the sampling standard detail
  reads at most two versions in one statement; the issue list adds a relation select per page, not per row; `decidedLotOf` runs only on
  the detail and the reversal.
- A01 Access control / API1 / API5 / API7: not found. No new key. A named version on any special test needs
  `qc:incoming:sampling-choose` before any read (AB3); the PO category grant is checked as for the decision (AB4); the mark needs
  `qc:sampling-standard:publish` (AC12); the reversal keeps `qc:issue:reverse`. The REJECT follow-up photo link refuses a destructive line
  (AB11). API7: no outbound URL from user input.
- A02 Misconfiguration / API8: not found. The new route takes the existing `samplingStandardBodyLimit`; no CORS, header, or env change.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a. The plan key is a SHA-256 of server values, compared as a token of freshness, not as a secret.
- A05 Injection: not found. New raw SQL: `lockVersions` with `markCondition` (fixed `Prisma.sql` fragments, no input) and the
  `special` column in `applyLotChanges` (bound values). No `$queryRawUnsafe`.
- A06 Insecure design / API6: not found. The destructive rules (BR12 before BR21), the n unit bound (BR4), and the photo limits run on
  the server under the locks; the form checks are UX only. "Tolak seluruh lot" and the status use `accepted - special_sample_qty`, backed
  by the status CHECK and the balance trigger.
- A07 Authentication / API2: n/a, no change to tokens, sessions, or identity per route group.
- A08 Data integrity: BE-SEC-03 (low, test gap, fixed). The destroyed quantity, the plans, the recommendations, and the BA held quantity are
  server values (S10). Special tests are frozen (S13 guard, migration test `:571`); a correction keeps their Goods Issue (BR19, AB8);
  a late reversal is refused (BR23, AB10).
- A09 Logging and alerting: not found. `setSpecialDefaultHandler` logs a fixed text with the server slug and version number; a replay
  logs nothing (S02). The decision POST keeps its log line. No user value enters a new log message (L139).
- A10 Exceptional conditions: BE-SEC-01 (low, accepted risk, follow-up for ARC). The new refusals are `ValidationError` 422 or `ConflictError` 409 with fixed Indonesian
  messages (`QC_SPECIAL_TEST_NOT_ALLOWED`, `QC_SPECIAL_DEFAULT_MISSING`, `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED`,
  `QC_SPECIAL_SAMPLE_ABOVE_LOT`, `QC_SPECIAL_SAMPLE_LOT_DECIDED`, `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT`). `versionOf` throws a plain
  `Error` only for a row that the CHECK of `qc_sampling_standards` forbids.
- API3 Object properties: not found. The responses add the special plan, the blockers, the stored special tests (name, plan snapshot,
  Jumlah cacat, recommendation, Goods Issue slug and number), `special_sample_qty`, the issue `lot_code`, `special_test.name`, and
  `reversal_blocked`; no file key, storage path, or actor id. The REJECT follow-up keeps its DTO and drops the destructive lines.
- API4 Resource consumption: BE-SEC-02 (low, accepted risk, follow-up for ARC). At most 3 special tests, 50 lines per test, 5 photos per line, 30 files per request
  (10 MB each, 100 MB in all), all checked before any store; the plan reads are bounded.
- API9 Inventory: not found. One new route, documented in `docs/modules/qc/special-test/api.md`; the Postman request is a docs-track task.
- API10 Third-party APIs: n/a. S3 storage of the photos is unchanged.

## ✅ Checked, no issue

- Business rules: the AB rows each name an API or migration test: AB1 (`routes.test.ts:84`), AB2 (`special-test-issue.test.ts:288-316`,
  `race.test.ts:64`), AB3 and AB4 (`special-test.test.ts:220,232`, `routes.test.ts:123`), AB5 (`special-test.test.ts:330`), AB6
  (`special-test-issue.test.ts:230,277`), AB7 (`special-test.test.ts:285`), AB8 (`special-test-followup.test.ts:222`), AB9
  (`race.test.ts:104,124,138`), AB10 (`special-test-followup.test.ts:276-322,360`), AB11 (`po.reject-followup.test.ts:542,556`), AB12
  (`qc-special-test.migration.test.ts:465-560`).
- Authorization: 36 routes gated; the new route has its 401 and 403 tests (`sampling-standard.routes.test.ts`).
- SQL: no unsafe raw query; no dynamic `orderBy`; no new `contains` search; every new list read keeps its `take` cap.
- Input: every body and query goes through `validate`; no `z.coerce`; `purpose` is an enum; the test name refuses NUL and has a length.
- Data exposure: no secret or credential field; errors carry fixed messages.
- Configuration: no secret, env, or dependency change. Jobs: n/a (no queue). Organization scope (S09): no boundary added.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/qc/incoming/:slug/decisions` (special tests) | ok: destroyed qty and plan from the server, strict objects (AB1, S10) | ok: one decision and one Goods Issue per test, replay, conflict (AB2) | ok: 403 for a named version without the choose key (AB3) | ok: 403 without the PO category grant (AB4) | ok: n unit bound, BR21, BR12 (AB6, AC9); schema bound BE-SEC-02 | ok: tests frozen; correction keeps the Goods Issue (AB8) | ok: 5 photos per test before any store, magic bytes unchanged (AB5, S19) |
| POST `/qc/sampling-standard/:slug/set-special-default` | ok: server-computed state | ok: S11 replay, STALE_VERSION | ok: 403 without publish (AC12) | n/a: global master data | n/a | ok: a draft is refused (AC14); the archive of the marked version is refused (AC13) | n/a |
| POST `/qc/issue/:slug/reverse` (destructive Goods Issue) | ok | ok: second reversal refused (AC42) | ok: `qc:issue:reverse` unchanged | ok: category check unchanged | n/a | ok: refused after a final decision, a rejection, a Penyerahan, or an undecided quantity of 0 (AB10); held-lock races (`special-test-followup.test.ts:360`) | n/a |
| GET `/purchase/po/:slug/reject-followups/photos/:photoSlug` | n/a | n/a | ok: category read check first | ok: 404 for another PO and for a destructive line (AB11) | n/a | n/a | ok: presigned private link |
| GET `/qc/incoming/:slug/sampling-plans?purpose=SPECIAL` | n/a | n/a | ok: `qc:incoming:read` and the category read check | ok | n/a | n/a | n/a |
