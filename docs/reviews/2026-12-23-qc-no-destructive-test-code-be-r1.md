# Review — qc no destructive test, CODE be r1

- Reviewed SHA: f5f0cde7d (`apps/api` from c1f2f05ea) and the contract commit d268f70d5 (`packages/shared`)
- Reviewer: AGY 1.6.2, model gemini-4-neon-high, `cli` read-only (`--mode plan --sandbox`), detached worktree `loach-review`
- Builder: claude-opus-5-5 (workers); orchestrator: claude-opus-5-6
- Verdict: REVISE (2 medium, 3 low)

## Dispositions (claude-opus-5-6)

- F1: rejected. `apps/api/src/test/qc/issue/issue.lot-place.test.ts:130` proves it: the return of a full loan empties `quality_status`, and
  `reverseReturn` gives RELEASE back. The mutation `>` to `>=` in `applyLotChanges` fails this test. The diff does not hold the file.
- F2: accepted. The worker adds the statement count test of the list.
- F3: rejected. `issue.lot-place.test.ts:66` refuses a HOLD Goods Issue of a DIRECT lot in `QC_WAREHOUSE` with `QC_ISSUE_CONDITION_INVALID`, and
  the balances stay. `seedLotInQc` (line 17) sets both values.
- F4: accepted. Plan N5 now names the two test files for T16.
- F5: accepted. The worker fixes the API comment. T16 fixes the shared comment.

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] The production code of contract commit `d268f70d5` and `be` commit `f5f0cde7d` is sound: `applyLotChanges` and `statusOf` arithmetic is right for every balance path, the removed `LOT_DECIDED` checks in `issue.service.ts` applied only to special-test Goods Issues, "Cek ulang" and "Sortir 100%" count every special-test line once, and old stored replay payloads still parse. However, test cleanup deleted two required backend regression tests — the `applyLotChanges` loan-return/reversal `RELEASE` restoration test required by plan T8 Verification and N3 (F1) and the only D09 constant-statement test for `issueService.list` (F2) — plus a `DIRECT`-lot manual `HOLD` Goods Issue refusal test (F3).

Findings:
- id: F1
  severity: medium
  rule: T01
  path: apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:105-124
  evidence: Plan T8 Verification (`docs/plans/2026-12-22-qc-no-destructive-test.md:46`) requires "a loan return and its reversal restore RELEASE through `applyLotChanges`", and plan note N3 (`:69-70`) states that raw SQL cannot be proven by typecheck so tests must run each path. The diff rewrote the raw SQL `CASE` in `applyLotChanges` (`goods-issue.shared.ts:111-118`, dropping `lot.special_sample_qty + change.special`) and deleted the `B2` test in `apps/api/src/test/qc/incoming/incoming.special-test-followup.test.ts` (pre-diff test `"B2: a COUNT lot of 1.000 ... the full loan return leaves no status, and its reversal gives RELEASE back"`). [Certain] No test in `apps/api/src/test/qc/issue/issue.service.test.ts` or `incoming.special-test-followup.test.ts` asserts `quality_status` transitions across `recordReturns` and `reverseReturn` (`lotState` in `qc-flow.fixture.ts` does not return `quality_status`).
  fix: Add a test in `apps/api/src/test/qc/issue/issue.service.test.ts` on an older/COUNT lot decided as `RELEASE` (e.g., 999 GOOD, 1 REJECT): loan the full GOOD quantity, return it to HOLD (assert `quality_status` is `null`), then call `issueService.reverseReturn` and assert `quality_status` returns to `"RELEASE"` via `applyLotChanges`.

- id: F2
  severity: medium
  rule: D09, T09
  path: apps/api/src/modules/application/qc/issue/issue.service.ts:111-166
  evidence: T8 modified `issueListSelect` and `mapIssueListRow` (`issue.service.ts:111-166`) to drop `special_test` while retaining `lot_code` projected from `items.lot.lot_code`. In the same commit, the diff deleted the only D09 constant-statement test for `issueService.list` in `apps/api/src/test/qc/incoming/incoming.special-test-followup.test.ts` (pre-diff test `"the list gives lot_code and special_test per row with a statement count that does not grow with the page"`). [Certain] `apps/api/src/test/qc/issue/issue.service.test.ts:725-736` asserts a constant statement count only for `issueService.detail`, leaving `issueService.list` without a D09 regression guard.
  fix: Add a D09 test in `apps/api/src/test/qc/issue/issue.service.test.ts` comparing `statementsOf(() => issueService.list(...))` for 1 issue vs 3 issues and asserting `qc_decision_special_tests` is not read while `lot_code` stays populated per row.

- id: F3
  severity: low
  rule: T01
  path: apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:164-167
  evidence: T8 changed the `DIRECT`-lot `HOLD` Goods Issue guard in `goods-issue.shared.ts:165` from `!holdAllowed(lot, context)` back to `isDirect(lot)`, retaining the non-target error branch `Lot ${lot.lot_code} hanya dikeluarkan dari stok GOOD`. Both tests in the touched files that exercised a `DIRECT` lot in `QC_WAREHOUSE` refusing a manual `HOLD` Goods Issue were deleted (pre-diff `incoming.special-test-issue.test.ts` AC39 test and `issue.service.test.ts:573-613` N3 describe block). [Likely] `issue.service.test.ts` (read in full) has no remaining test for a `DIRECT` lot in `QC_WAREHOUSE` refusing `source_condition: "HOLD"`.
  fix: Add one test in `apps/api/src/test/qc/issue/issue.service.test.ts` confirming that a manual `HOLD` Goods Issue on a `DIRECT` lot with `stock_place: "QC_WAREHOUSE"` is refused with `400 QC_ISSUE_CONDITION_INVALID` and leaves balances unchanged (unless already covered in an untouched test file).

- id: F4
  severity: low
  rule: -
  path: apps/api/src/test/qc/incoming/incoming.full-inspection.routes.test.ts:306-316,331-332,389
  evidence: `incoming.full-inspection.routes.test.ts` sends `reason` on `POST /full-inspection` expecting `201` (`:309`), asserts `[["reason"]]` validation errors (`:331-332`), and uses `{ reason: "Alasan lain" }` to trigger `IDEMPOTENCY_CONFLICT` (`:389`); similarly `apps/api/src/test/qc/incoming/incoming.special-test-issue.test.ts:90-95` sends `destructive: true` expecting `201`. When T16 drops `reason` and `destructive` from the strict request schemas, these assertions will fail with `422` (`Unrecognized key`), while plan note N5 (`docs/plans/2026-12-22-qc-no-destructive-test.md:74-78`) does not list `incoming.full-inspection.routes.test.ts` or `incoming.special-test-issue.test.ts` among the extra files ARC updates in T16.
  fix: Remove `{ reason: "Alasan lain" }` from the conflict list at `incoming.full-inspection.routes.test.ts:389` (other fields already cover `IDEMPOTENCY_CONFLICT`) and note `incoming.full-inspection.routes.test.ts:306-332` and `incoming.special-test-issue.test.ts:90-95` in T16's hand-off so ARC updates them alongside AC58/AB13.

- id: F5
  severity: low
  rule: G07
  path: packages/shared/src/qc/incoming/decision-calculation.ts:174
  evidence: Stale JSDoc references to removed rule `special-test BR13` remain in `packages/shared/src/qc/incoming/decision-calculation.ts:174` (`(special-test BR13)`) and `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-rules.shared.ts:53` (`(special-test N10, BR13)`).
  fix: Update both comment references from `BR13` to `BR26`.

Coverage:
- **Docs and rules read:** `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/modules/qc/special-test/{README,data,flow,api,ui}.md` (Change 2026-12-22 sections and SOP decisions table), `docs/plans/2026-12-22-qc-no-destructive-test.md` (T4, T7–T9, N1–N11), `docs/reviews/2026-12-23-qc-no-destructive-test-plan-{r1,r2}.md`, `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `docs/conventions/testing-policy.md`, `.agents/skills/backend-{code-review,security-review,auth}/SKILL.md`, and `apps/api/prisma/migrations/20261221152205_qc_special_test/migration.sql`.
- **Full diff read:** `/private/tmp/claude-501/s/443015880968/scratchpad/review/code/be-f5f0cde7d.diff` (all 3,879 lines, all 41 files).
- **Production files read in full:**
  - `packages/shared/src/qc/incoming/{decision-calculation.ts,final-decision-calculation.ts,incoming.schema.ts,incoming-decision.schema.ts}`, `packages/shared/src/qc/issue/issue.schema.ts`
  - `apps/api/src/modules/application/qc/incoming/{incoming.decision.service.ts,incoming.full-inspection.service.ts,incoming.service.ts,incoming.count.service.ts,incoming.final-decision.service.ts,incoming.route.ts,incoming.decision.route.ts,incoming.controller.ts,incoming.decision.controller.ts}`
  - `apps/api/src/modules/application/qc/incoming/internal/{incoming-count-posting.shared.ts,incoming-decision-correction.shared.ts,incoming-decision-posting.shared.ts,incoming-decision-rules.shared.ts,incoming-decision-view.shared.ts,incoming-read.shared.ts,incoming-lock.shared.ts,incoming-stored-result.shared.ts,incoming-decision-photos.shared.ts}`
  - `apps/api/src/modules/application/qc/internal/{goods-issue.shared.ts,recheck-issue.shared.ts,qc.shared.ts,decision-defect.shared.ts}`
  - `apps/api/src/modules/application/qc/issue/{issue.service.ts,issue.route.ts,issue.controller.ts}`
  - `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`
  - `apps/api/src/modules/application/purchase/po/reject-followup/{reject-followup.service.ts,reject-followup.route.ts,reject-followup.controller.ts}`
- **Test and fixture files read:** all 23 changed test/fixture files in `packages/shared/src/qc/incoming/`, `apps/api/src/test/qc/`, and `apps/api/src/test/purchase/po/`, plus untouched `incoming.{decision,decision-hold,recheck-issues-stock,service}.test.ts` and `qc-flow.fixture.ts`.
- **Requirements checked:** BR16, BR18, BR20, BR21, BR25–BR31, AC47–AC50, AC52–AC53, AC55–AC57, AB14, `LOT_SORTED` (full-inspection A5), and plan notes N1–N11.
  - Balance arithmetic (`applyLotChanges` and `statusOf`): verified `[Certain]` against `qc_lots_quality_status_check` and all issue, loan return, settlement, reversal, correction, and `REJECT_LOT` paths.
  - `LOT_DECIDED` guard removal: verified `[Certain]` both removed branches in `issue.service.ts` were gated on `special_test !== null` / `special_test_id !== null`; ordinary Goods Issue guards (`LOT_SORTED`, active returns/settlements, `REVERSED`, `STALE_VERSION`, archived warehouse) remain unchanged.
  - "Cek ulang" and "Sortir 100%" line counts: verified `[Certain]` `rejectDefects`, `takenByRecheck`, `recheckIssues`, `startDecisionQuantities`, `needsDeviationReason`, `loadDecisionHistory`, `recheck-issue.shared.ts`, and `reject-followup.shared.ts` count each special-test line once without double counting.
  - Replay parsing: verified `[Certain]` `ResponseQCIncomingSchema`, `ResponseQCDecisionSpecialTestSchema` (`destructive`/`issue` optional), and `ResponseQCIssueSchema` strip unknown keys and parse both pre-special-test and destructive-era stored payloads.

### Coverage (owasp.md)
- Idempotency: not found — checked `incoming.decision.service.ts`, `incoming.full-inspection.service.ts`, and `issue.service.ts`: every stock/document POST requires `idempotency_key`, persists scope + key + `request_hash` inside the effect transaction (`QCAuditEvent`), replays stored responses via `parseStoredResult`, returns `409 IDEMPOTENCY_CONFLICT` on payload mismatch, and is covered by replay, conflict, cross-actor, and parallel tests (`incoming.special-test-issue.test.ts`, `incoming.special-test.race.test.ts`, `incoming.full-inspection.routes.test.ts`, `issue.service.test.ts`).
- Race conditions: not found — checked locking order and transactions in `incoming.decision.service.ts`, `incoming.full-inspection.service.ts`, `incoming-decision-correction.shared.ts`, `goods-issue.shared.ts`, and `issue.service.ts`: all mutations lock `qc_incomings` / `qc_lots` / `qc_issues` with `FOR UPDATE` in one transaction, enforce `expected_version`/`expected_lot_version`, back balance invariants with DB constraints (`qc_lots_quality_status_check`), and keep held-lock race tests (`incoming.special-test.race.test.ts`, `incoming.full-inspection.race.test.ts`, `incoming.full-inspection.routes.test.ts`, `issue.service.test.ts`).
- N+1: found — see F2 (lost D09 statement-count regression test for `issueService.list`); hand review of `issueService.list`, `issueService.detail`, `loadDecisionHistory` (`readLineTests`), `loadRejectFollowups`, `loadSamplingPlans`, and `applyLotChanges` found no query inside a row loop.
- A01 Access control / API1 / API5 / API7: not found — checked `incoming.route.ts`, `incoming.decision.route.ts`, `issue.route.ts`, and `reject-followup.route.ts`: every route keeps `requirePerm` / `requireAnyPerm`, PO category scope checks remain enforced in services before writes and before replay returns, and no user-supplied URL fetch was added. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found — checked touched routes and controllers: `bodyLimit` on JSON/multipart routes unchanged, no debug/docs route or CORS/header change in diff.
- A03 Supply chain: n/a — no dependency or lockfile changes in this diff.
- A04 Cryptography: n/a — no secrets, PASETO, password hashing, or key handling touched.
- A05 Injection: not found — checked raw SQL in `goods-issue.shared.ts:105-124` (`applyLotChanges`) and `issue.service.ts` (locked reads): tagged-template `Prisma.sql` / `$executeRaw` / `$queryRaw` with parameterized bindings only (no `$queryRawUnsafe`); checked log sanitization test `BE-SEC-01` in `incoming.full-inspection.routes.test.ts:346-364`.
- A06 Insecure design / API6: not found — checked `incoming.decision.service.ts`, `incoming.full-inspection.service.ts`, `incoming-decision-posting.shared.ts`, and `issue.service.ts`: quantities, `held_qty`, `quality_status`, `destructive: false`, `reason: null`, and actor identity are server-computed; `decision-calculation.ts` enforces sample/defect invariants; `LOT_SORTED` guard remains on `issue.service.ts`; client cannot inject `destructive` side effects or `reason` on full-inspection moves.
- A07 Authentication / API2: n/a — no auth/login/refresh/token code changed; 401 route tests remain in `issue.routes.test.ts` and `incoming.special-test.routes.test.ts`.
- A08 Data integrity: not found — checked `incoming.controller.ts`, `incoming.decision.controller.ts`, `issue.controller.ts`, and `reject-followup.controller.ts`: mutations log via `logActivity`, `qc_decision_special_tests` and posted decisions/issues stay append-only/immutable with correction records, and `incoming-decision-correction.shared.ts` checks all posted Goods Issues. Outbox: n/a (J02; no BullMQ job added).
- A09 Logging and alerting: not found — checked controllers and `BE-SEC-01` log-injection test; no sensitive fields logged; alerting has no repo rule.
- A10 Exceptional conditions: not found — checked `incoming.decision.service.ts`, `incoming.full-inspection.service.ts`, `goods-issue.shared.ts`, and `issue.service.ts`: all errors use `AppError` subclasses (`BadRequestError`, `ConflictError`, `NotFoundError`, `ForbiddenError`, `UnprocessableEntityError`) with domain error codes and no swallowed promises.
- API3 Object properties: not found — checked `incoming.schema.ts`, `incoming-decision.schema.ts`, `issue.schema.ts`, `incoming-decision-view.shared.ts`, and `issue.service.ts`: requests use `z.strictObject` via `validate(...)` (and `destructive`/`reason` are ignored server-side until T16 drops them); responses use explicit DTO mappers (`mapIssueListRow`, `mapIssue`, `toSpecialTestView`) omitting `special_test`, `destructive`, and `issue`.
- API4 Resource consumption: not found — checked list/query caps (`withListWindow`, `QueryQCIssueSchema`), `bodyLimit`, array/string caps in `incoming.schema.ts` and `incoming-decision.schema.ts`, and single-statement `applyLotChanges`. DB `statement_timeout` / pool timeout gap remains per `owasp.md` (S22).
- API9 Inventory: n/a — no public or integration route added or removed; Postman update is scheduled in T17.
- API10 Third-party APIs: n/a — no external HTTP/BI/Sheets integration touched in this diff.

Limitations:
- Read-only run without shell or MCP access: tests, typechecks, and gates were not executed here; verification results rely on the author's supplied run output.
- No directory-listing or repo-wide grep tool was available, so untouched test files outside the diff could not be exhaustively searched for a duplicate `DIRECT`-lot manual `HOLD` Goods Issue test (noted as `[Likely]` in F3).
- The parallel BE security evidence file (`docs/reviews/2026-12-23-qc-no-destructive-test-be-security.md`) was in progress and not reviewed (per scope).
- DB column drops, final shared schema removals, and module doc folding belong to T16/T17 and were intentionally excluded from this commit.
