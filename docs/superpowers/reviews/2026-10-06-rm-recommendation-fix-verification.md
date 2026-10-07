# RM Recommendation review fixes

Approved scope: CSV value parity, Open PO period parity, active effective-need sorting, and Decimal18x2 validation. User approved all four fixes on 2026-10-06. Existing FULL execution mode applies. No browser verification (previous explicit refusal).

## Test resource ownership

Owner: Codex `/root`. Target: local PostgreSQL `flamboyan_test`, Redis DB 1, validated against `apps/api/.env.test` by `assertCurrentTestEnvironment`. Process inspection found no active Bun/Vitest runners before acquisition. Each serial API run uses `/private/tmp/rm-review-test.ts` with a unique `RM_REVIEW_PHASE`, PostgreSQL custom dump and Redis serialized payload/expiry backup. Runner records test PID and restores both resources in finally before releasing its owner record. Scoped command: `bun test --serial --timeout 60000 src/test/forecast/rm/rm-planning.report.test.ts src/test/forecast/rm/rm-planning.read.test.ts` from `apps/api`.

## Regression evidence

- Shared RED: new valid large two-decimal request regression fails; 15 pass / 1 fail.
- API RED: 11 pass / 3 fail, proving CSV quantity mismatch, missing Open PO
  periods and override-blind active sorting. Test DB/Redis restored.
- Integration GREEN: RM + Recipes + Purchase candidates, 361 pass / 0 fail,
  31 files, 973 assertions. Test DB/Redis restored.
- Shared gate GREEN on corrected code (Bun 1.3.10 before runtime alignment):
  conventions/typecheck clean; 508 tests pass / 0 fail.
- Bun alignment authorized by user at 16:52 WIB. Installed official pinned
  Bun 1.3.14; version check succeeds. CI's five jobs now read root package.json.
  New runtime guard test RED: missing checker module; GREEN: 4 pass / 0 fail.
  Root tooling suite: 79 pass / 0 fail.
- First full backend run exposed one new test-fixture code-length error before
  reaching the HTTP request. Shortened suffix PLAN-DECIMAL to PLAN-DEC; this was
  a regression-test setup defect, not override validation or application failure.
- HTTP/CSV final scoped run on Bun 1.3.14: 91 pass / 0 fail, 2 files, 196
  assertions. Both new HTTP regressions pass, including exact Decimal storage
  and forwarding selected PO horizon through export service. Resources restored.
- API gate: conventions 0 errors/warnings, architecture 21 pass / 0 fail,
  typecheck exit 0. API build exit 0 (Prisma generation + TypeScript build).
- FE check: conventions clean, architecture 9 pass / 0 fail, typecheck exit 0.
  FE build exit 0, client and server bundles produced.
- Root tooling typecheck exit 0; workflow/parity clean. Changed-source security
  scanner: 0 findings; correction evidence validation: 0 errors.
- Final full API `bun run test` on Bun 1.3.14: **2,734 pass / 0 fail**, 207
  files, 8,140 assertions, exit 0. Log `/private/tmp/rm-review-full-green.log`.
  PostgreSQL/Redis restoration succeeded; owner record released/restored with
  testExit 0 (`/private/tmp/rm-review-full-green.owner.json`).
- Final full FE logic: **921 pass / 0 fail**, 135 files, exit 0.
  Final full FE UI: **832 pass / 0 fail**, 113 files, exit 0.
  Logs `/private/tmp/rm-review-web-logic.log`, `/private/tmp/rm-review-web-ui.log`.
- Final shared gate on Bun 1.3.14: **508 pass / 0 fail**, 33 files, conventions
  and typecheck clean, exit 0. Log `/private/tmp/rm-review-shared-final.log`.
- Previous failed full API attempt: 2,733 pass / 1 fixture setup failure;
  final full command above supersedes it. No production source changed between
  those full attempts; only the overlong fixture suffix was corrected.
- No new migrations, dependencies or environment variables. Migration suite
  not rerun because schema/migrations unchanged. Browser verification skipped
  per user decision. Remote CI not launched; verification completed before commit/push.

## Code review

Inline re-review of correction diff: CSV safety/stock now follows FE quantities;
  period helper moved without changing FE behavior; sparse historical buckets,
  empty rows, selected future horizon and year rollover covered. Active sort
  batches overrides before slicing and preserves zero via nullish fallback.
  Decimal precision check rejects excess precision without floating multiplication.
  Runtime checker resolves manifest relative to its own file, narrows JSON and
  validates an exact numeric pin before generating install instructions. No
  permission, transaction, SQL-interpolation or CSV escaping changes.

Parallel review agents stopped at usage limit; final correction review performed
inline. No independent post-fix review or browser verification claimed.

## Review correction checklist

- [x] CSV uses effective safety and available stock.
- [x] CSV shares historical PO union and selected future periods with FE/PDF.
- [x] Active Need Produce sort honors zero/nonzero overrides before pagination.
- [x] Valid two-decimal numeric requests avoid multiplication rounding errors.
- [x] Bun local/CI pin consistency and clear early version rejection.
- [x] Final gates and restored/released test resources.
