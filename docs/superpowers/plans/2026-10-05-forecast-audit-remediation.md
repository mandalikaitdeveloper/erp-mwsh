# Forecast FG and Settings Audit Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` or `subagent-driven-development` to implement this plan task-by-task. Steps use checkbox syntax. Repository database/shared prerequisites and selected execution mode govern all workers.

**Goal:** Resolve all twelve findings from the October 5 audit, correct current documentation, and prove that fixes preserve authorization, transactional integrity, idempotency, and bounded database access.

**Architecture:** Keep shared validation in `@erp/shared`, database access/business logic in backend services, HTTP adaptation in controllers/routes, and frontend transport/state/presentation in their existing layers. Fix roots independently with RED/GREEN evidence; preserve approved MODEL/PERCENTAGE allocation, FINALIZED guards, field permissions, and concurrent-save policies. Serialize database/shared changes before independent consumer tracks.

**Tech Stack:** Bun, Hono, Prisma 7/PostgreSQL, BullMQ/Redis, Zod, TanStack Start/Query/Router, React 19, Vitest.

## Execution Context

- Execution mode: `FULL EXECUTION` — user selected `1` at 21:03 WIB, 2026-10-05.
- Executor: `Codex /root`, parallel consumer workers after shared prerequisite.
- Branch: `feature/forecast-percentages`; baseline HEAD `a301d043`.
- Requirements/root-cause evidence: `docs/superpowers/reviews/2026-10-05-forecast-fg-settings-audit.md`.
- User authorized all reported fixes on 2026-10-05, including layer skills, security, N+1, and idempotency review. Mode choice remains required by the explicitly invoked dev-flow skills.
- Preserve the seven existing modified print/test/documentation files. Do not reset, stash, or overwrite unrelated work.
- Existing baseline: shared 441, API Forecast 681, web logic 835, web UI 788 tests passed; API/web checks, typechecks, and production builds passed. Initial web architecture timeout passed on rerun.
- Browser verification: user explicitly declined for this scope; retain that choice. No browser success claim. No Postman cloud writes, deployment, merge, or automatic push.
- Database prerequisite: inspect existing models/indexes; expected no migration for the twelve bugs. `ForecastPercentage Decimal(7,2)`, unique year/month, and history models are sufficient. Do not change business precision by widening the column.
- Shared-contract handoff: `4154324a` (after initial `087f2ffc`). Shared conventions/typecheck and 468 tests pass; independent spec review then quality/security review pass. Precision RED/GREEN corrected the epsilon edge case before any consumer implementation. Normal commit hooks passed. No migration.
- Independent backend/frontend consumers may run in parallel after the handoff, with disjoint file ownership. Root owns plans, docs, integration, and verification; only one writer per file.

## Global constraints and SOP Compliance

| Backend rule | Applies / implementation |
| --- | --- |
| Shared schema only; four base pairs (CS1/R005) | Yes. Modify shared Growth validation and add shared period-validation helper; BE re-exports unchanged. Keep base Request schemas pickable. Do not export new derived RequestCreate/RequestUpdate pairs. |
| Strict types, no coercion (R009/F007) | Yes. JSON numbers remain strict; Indonesian errors. Reuse URL boundary helpers. |
| Activity logging (R002) | Yes. Preserve mutating controller/worker logging; no GET logging or duplicate transport retry log. |
| Multiple writes transactional (R003) | Yes. Growth read/write/history and Others forecast/safety writes remain atomic. |
| Single mutation error mapping (R007) | Yes. Preserve existing P2025/P2002 mapping and business 409 conflicts. |
| Response/controller/status (R004/R006) | Yes. Keep sendSuccess, default route exports, synchronous CSV 200, async run 202, Zod invalid input 422, business errors 400, conflict 409. |
| DB isolation/layer direction/naming (D1/L1–L3/N1/N2/B1/C1/C2/S1) | Yes. DB stays in services/internal business helpers; utility code imports no application modules. No repository layer/cycles/cross-feature service imports. |
| Index design | Existing indexed keys only; no new where/orderBy columns planned. Examine group ordering EXPLAIN before proposing an index; no speculative migration. |
| Raw SQL | Parameterized Prisma tagged templates; explicit row types, static identifiers, batched arrays. Transaction-scoped advisory locks only; bounded query count. |
| Type safety (R001/R008) | Concrete DTOs, typed transaction clients, narrow errors; no any, unchecked double casts, or lazy unknown returns. |
| Unit/route tests | RED/GREEN for services, shared contracts, transport/state logic; permissions, rollback, race, retry, and boundary cases. |
| Import pipeline | N/A: no import modification. Forecast CSV is a display report without import endpoint; document that distinction rather than inventing round-trip import. |
| CSV | BOM + CRLF, RFC 4180, text/csv, existing column IDs/header spelling, numeric types, 50,000-row cap retained. Neutralize untrusted textual formulas. |

| Frontend rule | Applies / implementation |
| --- | --- |
| F001/F006 strict types/returns | Yes. Specific shared DTOs; errors narrowed through existing client helpers. |
| F002/F004 mutation hooks | Yes. Export handling belongs in useAction* with explicit response/error/variables generics if implemented as mutation. |
| F003 component length | Existing targeted components inspected; extract meaningful state helpers where warranted, no broad legacy splitting. |
| F005/F007 shared schemas/no coercion | Direct imports; convert form strings before transport; no local wire mirrors. |
| FS1/FL1–FL3/FN1 | Keep service → query → hook → component direction, existing leaf names; shared generic URL-state helper imports no feature service. |
| UI/security/testing | Existing design system, explicit error/retry/dismissal, dirty-state protection, escaped print data, permissions unchanged. Behavior tests where risk warrants them; browser remains declined. |

## Task 1 — Database/shared prerequisite and regression contract

**Owner:** root, sequential before consumers.

**Files:**
- Inspect: `apps/api/prisma/schema.prisma`, relevant forecast migrations.
- Modify: `packages/shared/src/forecast/settings/percentage.schema.ts`.
- Create/Test: `packages/shared/src/forecast/settings/percentage.schema.test.ts`.
- Create: `packages/shared/src/forecast/forecast-period.ts`.
- Create/Test: `packages/shared/src/forecast/forecast-period.test.ts`.
- Inspect/Test: `packages/shared/src/forecast/forecast.schema.test.ts`.

**REQUIRED skills:** `backend-database`, `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `module-documentation`.

**Decision:** Reject Growth precision beyond two decimals with an Indonesian error rather than silently rounding. Permit valid representable values, zero, null, -100, and 999.99. Use a decimal-safe existing pattern after inspection; avoid a naive floating-point equality such as `value * 100 === Math.round(value * 100)`.

Shared period helper validates the final generated month:

```ts
export function isForecastPeriodRangeValid(year: number, month: number, horizon: number): boolean {
  const finalPeriod = year * 12 + month - 1 + horizon - 1;
  return year >= 2000 && month >= 1 && month <= 12 && horizon >= 1 &&
    horizon <= 12 && finalPeriod <= 2100 * 12 + 11;
}
```

Strict integer/range schemas continue to validate the arguments. Export one shared refinement callback/message for derived run/query schemas, applied after `.pick()`/`.required()`. Do not add cross-field checks to base `RequestForecastSchema` that break current `.pick()` consumers. Others twelve-month propagation uses the same helper at its service boundary; General single-month manual edits remain valid in December 2100.

- [x] Add RED tests: Growth `1.234` rejected, `1.23`/`0.29`/zero/null/extrema accepted, duplicate months Indonesian error; period December 2100 + 1 valid, + 2 invalid; January 2100 + 12 valid, February 2100 + 12 invalid; representative 2026 year rollover valid.
- [x] Run shared tests and preserve actual RED output.
- [x] Implement strict Growth precision/refinement helper, keeping canonical base contracts and exported types compatible.
- [x] Run shared checks/typecheck/tests; inspect every `.pick()`/`.partial()` consumer for compatibility.
- [x] Record no-migration decision and verified shared commit. Commit only intended prerequisite files plus needed contract documentation, with normal hooks.

**Verification:** from `packages/shared`, `bun run check`, `bun run typecheck`, `bun test src/forecast/`; zero errors and boundary tests pass. Shared full suite repeated at final integration.

## Task 2 — Growth history precision, concurrency, and idempotency

**Owner:** backend worker; consumer prerequisite Task 1.

**Files:** `apps/api/src/modules/application/forecast/settings/settings.service.ts`; tests `apps/api/src/test/forecast/settings/settings.service.test.ts`, `apps/api/src/test/forecast/settings/settings.service.contract.test.ts`, `apps/api/src/test/forecast/settings/settings.routes.test.ts`.

**REQUIRED skills:** `backend-service`, `backend-type-safety`, `backend-testing`, `backend-controller-routes` for changed HTTP validation, `rbac-permissions` for auth regressions.

Existing contract: concurrent first upserts may both succeed; competing updates of existing values can conflict with 409 and roll back all periods/history. Preserve both tests. Do not blindly lock before every initial read and thereby convert approved conflicting-update behavior into last-writer wins.

Implementation strategy:

```text
Strictly parse request using canonical shared schema.
Inside one transaction, read initial requested-period values in one batch.
Acquire one transaction-scoped advisory lock for Growth/year, parameterized,
with a documented namespace; never acquire one lock/query per input month.
Refresh originally absent periods in one batch after acquiring the lock.
For originally present periods retain their initial compare-and-swap baseline.
For originally absent periods use the refreshed persisted value as before.
Compute changed rows from validated two-decimal values.
Keep guarded batch DELETE/UPDATE and batch INSERT/upsert, then batch history.
Same persisted value => no row/history write.
Any guarded conflict => rollback entire transaction.
```

All Growth writers through this service use the same lock ordering. Parameterized locking and batched refresh cover missing-row races without a migration or N+1. Verify the design against existing transaction tests before accepting it; do not relax a baseline expectation to make it pass.

- [x] Add RED test that compares each history.after with persisted precision; invalid precision never writes/history.
- [x] Add deterministic concurrent-first-save test with coordinated reads: history chain null→first→second and one final row; no two null before snapshots for changed values.
- [x] Add same-value repeated and concurrent first-save tests: one material change/history, no duplication; zero/null deletion no-ops retained.
- [x] Preserve existing conflicting multi-period update rollback regression.
- [x] Add query-count assertion over 1 versus 12 submitted periods: batch count stays bounded, not one DB call per month. Keep instrumentation test-only.
- [x] Implement and prove GREEN; confirm failure/rollback releases transaction lock and subsequent save succeeds.

**Verification:** from `apps/api`, `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/settings/` via host service access, guarded isolated test DB/Redis and backup. Add route 422/401/403 assertions where contract errors change; no permission broadening.

## Task 3 — Queue ownership and preflight cleanup

**Owner:** backend worker, after Task 2 or another disjoint worker.

**Files:** `apps/api/src/modules/application/forecast/run/run.service.ts`; inspect `run/queue/run.queue.ts`; test `apps/api/src/test/forecast/forecast.run.service.test.ts`.

**REQUIRED skills:** `backend-service`, `backend-type-safety`, `backend-testing`, `systematic-debugging`.

```text
Acquire global token only for a global run.
Guard all getJob/getState/remove/enqueue operations after token acquisition.
On unsuccessful enqueue release only the acquired token with existing
atomic compare-and-delete helper. On successful enqueue transfer ownership
to worker cleanup; never release a live job's lock merely because HTTP ends.
Targeted run has no global lock. Preserve actor-owned status lookup.
```

- [x] RED tests inject rejection at getJob, getState, remove, and enqueue; assert own lock absent and subsequent enqueue permitted.
- [x] Test replacement foreign token survives cleanup; existing active job remains guarded; success retains lock for worker.
- [x] Test duplicate global requests cannot enqueue two active global jobs; cleanup retry is harmless.
- [x] Implement minimal guarded scope and verify GREEN, restoring mocks/queues/connections in test cleanup.

**Verification:** `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/forecast.run.service.test.ts`; worker/route tests rerun in final Forecast suite.

## Task 4 — Generated-period bounds at HTTP and service boundaries

**Owner:** backend worker, after shared handoff; serialize with Task 6 because both touch mutation file.

**Files:** `apps/api/src/modules/application/forecast/forecast.route.ts`, `run/run.route.ts`, `run/run.service.ts`, `internal/forecast.run.shared.ts`, `internal/forecast.mutation.shared.ts`; applicable forecast contract/route/service tests under `apps/api/src/test/forecast/`.

**REQUIRED skills:** `backend-controller-routes`, `backend-service`, `backend-type-safety`, `backend-testing`, `backend-schema-dto`.

- [x] RED tests: run Dec 2100/horizon 2 rejects before queue/job/lock/write; horizon 1 passes range check. Direct service cannot bypass range check.
- [x] Others Feb 2100 manual edit rejects before any of twelve writes; Jan 2100 propagates through Dec; General Dec 2100 single edit remains permitted.
- [x] List/detail/export supplied start+horizon validates full range with canonical helper; omitted/default periods resolved once, then validated.
- [x] Apply shared validation after existing derivative schema construction, with one Indonesian message and existing 422 Zod validation mapping; direct service/domain bounds use 400 business error. Never truncate horizon silently.
- [x] GREEN tests include unchanged FINALIZED and status/permission guards.

**Verification:** `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/`; inspect consumer form schemas for compatible validation during Task 8.

## Task 5 — CSV formula safety without numeric/header drift

**Owner:** backend worker.

**Files:** `apps/api/src/modules/application/forecast/forecast.service.ts`; create generic utility only if a current safe utility cannot be reused; existing export tests under `apps/api/src/test/forecast/` plus route MIME/cap regressions.

**REQUIRED skills:** `backend-export-csv`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`.

```text
For a string cell, detect dangerous initial formula/control prefixes,
including whitespace/control followed by a formula prefix; prefix apostrophe.
For numeric cells, retain numeric representation, including negative values.
Then perform RFC 4180 quoting. Do not sanitize headers/identifiers by renaming.
Use same serializer for default and selected-column exports.
```

- [x] RED export tests for FG names beginning `=`, `+`, `-`, `@`, tab/CR/LF and whitespace-prefixed formulas; quotes/comma/newline escaped correctly.
- [x] Assert numeric negatives and decimals unchanged, UTF-8 BOM, CRLF, text/csv; default and selected-column headers unchanged.
- [x] Assert row cap executes before rendering; over-cap export returns 400 and no unbounded fetch.
- [x] Implement only textual neutralization; verify safe existing names and report totals unaffected.
- [x] Document report-only export and apostrophe transformation; do not claim import round-trip or Excel manual verification that was not run.

**Verification:** scoped export tests then full Forecast suite. Review both serializer call paths. No new import endpoint/library required.

## Task 6 — Others mutation N+1 and integrity regression

**Owner:** backend worker, serialized with Task 4.

**Files:** `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts`, related period/issuance/stock helpers only if required; existing Others mutation tests under `apps/api/src/test/forecast/`.

**REQUIRED skills:** `backend-service`, `backend-type-safety`, `backend-testing`, `systematic-debugging`.

- [x] Instrument query counts for one versus twelve non-finalized periods in isolated tests. Establish existing repeated queries and exact quantity provenance before changing formulas.
- [x] RED bounded-read test: singleton settings once, historical issuance batch covering union of configured windows, stock batch covering requested snapshots, forecast rows locked in deterministic year/month order.
- [x] Replace per-period settings/issuance/stock reads with batched reads and pure map calculations. Retain zero-month history, selected period stock, actionability, and reserve/need separation.
- [x] Batch guarded forecast writes and safety upserts, or bounded chunks, in same transaction. Recheck FINALIZED under row locks; do not use stale pre-lock final_forecast values.
- [x] Test finalize-vs-safety-update race, rollback, repeated identical percentage quantities, empty periods, zero issuance, historical stock selection, and unchanged finalized rows.
- [x] GREEN results must match pre-change business quantities; record query counts. Do not introduce a broad engine refactor.

**Verification:** Others focused tests and full Forecast suite using isolated services; no query inside a per-period calculation loop.

## Task 7 — URL/debounce synchronization shared behavior

**Owner:** frontend worker; shared prerequisite complete, independent of BE consumer implementation.

**Files:** `apps/web/src/features/forecast/settings/use.settings.ts`, `others/use.others.ts`, `use.forecast.ts`; generic helper in `apps/web/src/shared/hooks.ts` if existing equivalent absent. Tests `apps/web/src/test/forecast/settings/use.settings.test.tsx`, `others/use.others.test.tsx`, existing General hook tests.

**REQUIRED skills:** `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`.

Use the working General URL algorithm (observed URL, own navigation, external synchronization) as the behavioral reference. Since Groups, History, Others, and General share this pattern, use one generic helper where it reduces duplication; it accepts values/callbacks and imports no feature services.

- [x] RED tests: initial page 3 stays 3; refresh-equivalent rerender does not navigate; user search change resets page once after debounce; actor/history filters unchanged.
- [x] RED tests: back/forward A→B syncs input and query, does not echo A; clearing URL, rapid typing, external navigation during debounce, user typing after external navigation.
- [x] Implement synchronization using refs/effects with explicit own-versus-external navigation; preserve page/take/other filters and existing Router typing.
- [x] GREEN existing General regressions; no loop or duplicate navigation/query storm. Cleanup timers via existing debounce behavior.

**Verification:** `bun run test:logic -- src/test/forecast/` plus applicable JSX hook tests through their configured suite; use exact Vitest config partition and confirm selected tests actually executed.

## Task 8 — Group draft baseline and global dirty settings

**Owner:** frontend worker.

**Files:** `apps/web/src/features/forecast/settings/components/group-workspace.tsx`, `global-settings-panel.tsx`; tests matching those components in `apps/web/src/test/forecast/settings/components/`.

**REQUIRED skills:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`.

```text
Group: capture draftVersion with draft members/name on initial selection.
Refetch never updates draftVersion alone. Own successful save or explicit
reload resets the complete baseline. 409 preserves draft and shows conflict.
Global: server refresh may reset pristine form; dirty form remains intact.
Track initial server baseline and pending refreshed data. Explicit reload
replaces draft. Engine selection/derived metric callbacks reflect current
draft, not silently refreshed server state. Own save resets to response.
```

- [x] Restore/adapt audit RED group repro into permanent regression: v1 draft, refetch v2, save submits v1; 409 retains edits.
- [x] Test own save v2 followed by next edit sends v2; switching groups resets all baseline fields.
- [x] RED global tests: dirty fields survive refetch, pristine fields accept updated server settings, failed save preserves edits, explicit reload resets, own save clears dirty correctly.
- [x] Implement root state fixes; preserve field permissions and engine-dependent form behavior.
- [x] GREEN existing Settings UI tests; no stale ref overwrite or accidental engine toggle.

**Verification:** from `apps/web`, `bun run test:ui -- src/test/forecast/settings/components/`; meaningful behavior justifies component integration tests. Browser remains declined.

## Task 9 — Run polling error recovery without duplicate job submission

**Owner:** frontend worker, serialize shared run form edits with Task 8.

**Files:** `apps/web/src/features/forecast/components/run-dialog.tsx`, `use.forecast.ts` only if hook change needed; tests `apps/web/src/test/forecast/components/run-dialog.test.tsx` and applicable hook tests.

**REQUIRED skills:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`.

- [x] Restore audit RED rejection repro. Add active cached status plus failed refetch, retry then completion, dismissal after error.
- [x] Treat status transport error separately from worker state. Show Indonesian message, GET-status retry, and dismissal. Retry never calls POST run; no duplicate job.
- [x] Consume shared generated-period validation in the run form after `.pick()`/`.required()`; backend and frontend use the same Indonesian error.
- [x] Keep resubmission blocked while outcome unknown. Explain closing does not cancel job; retain job identity through recovery where possible.
- [x] GREEN queued/active/completed/failed/skip-detail tests, reopening behavior, no auto-close timer leak.

**Verification:** `bun run test:ui -- src/test/forecast/components/run-dialog.test.tsx`; existing run hook tests verify retry method and unchanged invalidation.

## Task 10 — Complete Others PDF horizon

**Owner:** frontend worker; root coordinates existing print changes.

**Files:** `apps/web/src/features/forecast/components/forecast-print.ts`; test `apps/web/src/test/forecast/components/forecast-print.test.ts`.

**REQUIRED skills:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`.

- [x] Restore audit RED first-empty-row regression. Add unsorted/disjoint periods, duplicate month across years, all-empty result, and missing per-row cells.
- [x] Derive ordered unique year/month keys from all report rows (or selected horizon supplied explicitly), never first item only. Map each cell by the same key.
- [x] GREEN header/cell alignment and totals; preserve HTML escaping and the authorized General KPI removal/user signature changes. Do not silently change RM PDF.

**Verification:** `bun run test:logic -- src/test/forecast/components/forecast-print.test.ts` (confirm logic partition includes the file); no browser claim.

## Task 11 — General export error and pending handling

**Owner:** frontend worker.

**Files:** `apps/web/src/features/forecast/components/index.tsx`, `use.forecast.ts` if action hook used; tests `apps/web/src/test/forecast/components/index.test.tsx` and General hook tests.

**REQUIRED skills:** `frontend-service` (verify unchanged transport), `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`.

- [x] RED rejection test shows existing error notification, no download and no unhandled promise; repeated clicks while pending trigger one request.
- [x] Use existing action/errorAtom pattern; transport service remains SSR-safe and returns Blob with explicit type. Handle every export promise and prevent duplicate pending work.
- [x] GREEN success downloads requested columns with correct filename, pending clears after error, later retry succeeds; permissions unchanged.

**Verification:** relevant hook/component tests and typecheck. Preserve preparedBy wiring and existing print tests.

## Task 12 — Documentation synchronization and formula explanation

**Owner:** root for documentation, frontend worker for operational-settings-section formula wording; after quantities/contracts verified.

**Files:** `apps/api/docs/application/forecast/README.md` (create), `frontend-integration.md` (create), `settings/README.md` (create), `settings/frontend-integration.md` (create), `percentage/README.md`, `others/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `apps/web/src/features/forecast/settings/components/operational-settings-section.tsx`, `CHANGELOG.md`, audit report, relevant historical FG specs/plans.

**REQUIRED skills:** `module-documentation`, `frontend-ui-design`, `frontend-type-safety`, `backend-export-csv`, Postman `api-documentation`/`api-testing` for local contract artifacts.

- [x] Document persisted gross versus projected net, exact M1 allocation, Others reserve versus need, MODE/active switches, growth precision, generated year bounds, field permissions, concurrency/history, run polling/lock behavior, CSV formula safety and report-only headers.
- [x] MODEL UI explanation: `Z × MAE × sqrt(lead_time_days / 30)` when lead time applies. PERCENTAGE explanation: average projected net × FG safety% / 100, no lead-time factor. Preserve current formulas; wording follows implementation.
- [x] Add exact existing endpoint method/auth/body/response/error matrix and canonical shared-schema links. No new endpoint claimed.
- [x] Fix current Postman descriptions/examples; local JSON validation only until executable tooling available. No cloud writes.
- [x] Label superseded historical contract sections with current-document links; preserve original approvals/history.
- [x] Update CHANGELOG Fixed/Security and audit TODO resolution with actual evidence, not optimistic checkmarks. ARCHITECTURE/README env updates N/A unless implementation introduces new architecture/env/script.

**Verification:** `bun run postman:validate` in `apps/api`; `git diff --check`; compare each current formula/contract example against tested source. Keep browser skipped explicit.

## Task 13 — Security, quality, integration, and fresh completion gates

**Owner:** root plus independent read-only reviewers after implementations; no same-file parallel writes.

**REQUIRED skills:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `backend-testing`, `frontend-testing`, `verification-before-completion`, `systematic-debugging` for failures.

- [x] Before each review row announce exact skill/layer. Present findings. Apply the selected execution mode and existing explicit authorization; do not request redundant approval for the twelve already-approved fixes. New material scope findings require concrete review before permission.
- [x] Security checks: textual CSV injection, HTML escaping, token storage/SSR/auth boundaries, field permissions, actor job isolation, parameterized SQL, lock ownership, FINALIZED guards, transactional rollback, precision/bounds.
- [x] Quality checks: no per-row/period database reads, bounded batch/chunk sizes, deterministic lock ordering, concurrency/history chaining, equal-save no-op, safe queue retries, no duplicate POST from polling retry, no floating promises.
- [x] Record independent reviewers' findings, fixes and reruns. Produce committed-format security evidence only when reviewed code is ready; never mark PASS with unresolved findings.
- [x] Run gates serially where memory/service contention matters. Isolated PostgreSQL/Redis backup + guard before tests; restore and verify afterward. Development targets untouched.
- [x] Shared check/typecheck/full tests; API check/typecheck/full tests/build; web check/typecheck/logic/UI/build. Also root workflow/parity/tooling gates applicable to changed contracts and integration. Record exact command exit codes, counts, and skips.
- [x] Run `git diff --check`, focused regressions, `bun run check:security` over the actual intended change range with evidence, review full diff for secrets/unrelated changes.
- [x] Report each audit item resolved or still open with source and test proof. Browser and remote CI remain separate, unverified gates; no absolute claim that all possible bugs are absent.

**Verification commands:**

```sh
# packages/shared
bun run check
bun run typecheck
bun test
# apps/api (real isolated PostgreSQL/Redis; host path if sandbox blocks services)
bun run check
NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck
NODE_ENV=test bun run test --timeout 60000
bun run build
# apps/web
bun run check
bun run test:logic --maxWorkers=4
bun run test:ui --maxWorkers=4
bun run build
# root
bun run check:workflow
bun run check:parity
bun run test:scripts
bun run typecheck:scripts
git diff --check
```

No test timeout increase or assertion deletion solely to hide regressions. Refresh affected gates after any code change. Final commit/push/PR delivery is separate from this fix request; shared prerequisite commit is required by the workflow, and does not imply publication.

## Execution evidence — updated during work

| Track | Observed status |
| --- | --- |
| Task 1 database/shared | No migration; shared contract `4154324a`; fresh shared check/typecheck and 468 tests PASS. Independent spec/security/quality PASS after strict near-cent precision correction. |
| Task 2 Growth | RED three expected failures; final isolated Settings suite 166/0. Query count 8/8 for 1/12 input months. Independent spec/security/quality PASS. Real PostgreSQL barrier startup/teardown failure probes and existing-row conflict are deterministic. |
| Tasks 3–6 backend FG | RED 22 failures; focused FG 238/0. Others queries improved from 10/76 to 9/9. Fresh locked quantity, FINALIZED race, stock provenance, rollback and soft-delete lifecycle guarded; affected lifecycle service 143/0. Over-cap route 1/0. New instrument type errors corrected in tests only; fresh API typecheck PASS. Independent spec/security/quality PASS. |
| Tasks 7–11 frontend | Focused 182 passing cases across nine files via final affected-suite reruns. Full web logic 854/0; web check/typecheck PASS. In-flight draft/callback/navigation edge regressions included. Independent security/quality PASS. |
| Task 12 docs | Current FG/Settings entrypoints, exact service/hook snapshots, UIT, gross/net and Others formulas, Postman and historical labels synchronized. Independent source review corrections applied; changed Markdown links and local Postman JSON validation PASS. |
| Task 13 integration | Security scanner/evidence, workflow/parity, tooling 75 tests/typecheck, shared/web checks and tests, API check/typecheck and both builds PASS. Full UI 803/0. First full API run 2609/1 exposed an unrelated hardcoded Supplier Sheet fixture assumption; test-only correction independently reviewed and focused 22/0. Fresh full API rerun 2610/0 across 196 files PASS. PostgreSQL restore exit0; Redis DB 1 keys 0 and audit actor history 0 verified. |

All backend test processes serialize against guarded `flamboyan_test`/Redis DB 1. Fresh backup before this fix run: `/private/tmp/flamboyan-forecast-remediation-backup-2026-10-05/`, restricted permissions. Final restoration completed after all database tests: pg_restore exit 0, Redis DB 1 keys 0 and audit actor history 0 verified.

Invalid overlapping Settings runs and superseded aggregate frontend failures are preserved as diagnostic evidence, excluded from final passing counts. Production was unchanged by test-only Prisma instrumentation corrections. Final commit/push/PR not requested; only mandatory shared prerequisite commits were made.

## Local runtime compatibility

Installed Bun is 1.3.10; repository declares 1.3.14. The canonical API `bun run test` stopped before executing tests because this installed CLI interpreted `--path-ignore-patterns '**/migration/**'` as a file filter. No source/package script was changed to accommodate the older runtime.

Root ran the same non-migration scope via an explicit 196-file manifest, enumerating tracked test/spec filenames with `rg --files`, excluding `/migration/`, and invoking `bun test --timeout 60000` with those paths. Manifest and runner: `/private/tmp/forecast-remediation-api-test-manifest.json`, `/private/tmp/forecast-remediation-api-suite.ts`. The migration suite is separate by the existing package script, and no migration was introduced.

The initial full run found a Supplier Sheet test expecting exactly one eligible supplier. The real service correctly published shared eligible fixtures and cleared `A14:H`, rather than the hardcoded `A3:H`. The test now proves its fixture was published, exactly one clear occurs, and clearing starts immediately after all published data. Production Supplier code unchanged. Independent review PASS; focused 22 tests and fresh API typecheck PASS. Full-suite rerun completed: 2610/0 in 196 files (204.94 sec); no failure remains.

## Final verification and completion

Status: COMPLETE for the authorized remediation scope. All twelve defects, related integrity hardening and documentation synchronization resolved. Browser declined and remote CI not run; no assertion that all possible defects are absent.

| Gate | Fresh result / evidence |
| --- | --- |
| Shared check/typecheck/full tests | PASS; 468/0,30 files; `/private/tmp/forecast-remediation-shared-{check,typecheck,tests}.log` |
| API check | PASS;0 errors/warnings,21 architecture tests; `/private/tmp/forecast-remediation-api-check.log` |
| API final typecheck | PASS;0 errors; `/private/tmp/forecast-remediation-api-typecheck-final.log` |
| API full non-migration suite | PASS;2610/0,196 files; explicit equivalent manifest due Bun 1.3.10 CLI limitation; `/private/tmp/forecast-remediation-api-full-tests-final.log` |
| API build | PASS; `/private/tmp/forecast-remediation-api-build.log` |
| Web check/typecheck | PASS;0 errors/warnings,9 architecture tests; `/private/tmp/forecast-remediation-web-check.log` |
| Web logic | PASS;854/0,122 files; `/private/tmp/forecast-remediation-web-logic.log` |
| Web UI | PASS;803/0,109 files; `/private/tmp/forecast-remediation-web-ui.log` |
| Web build | PASS; `/private/tmp/forecast-remediation-web-build.log` |
| Root workflow/parity | PASS;0 errors/warnings; `/private/tmp/forecast-remediation-{workflow,parity}.log` |
| Root tooling tests/typecheck | PASS;75/0,7 files and0 type errors; `/private/tmp/forecast-remediation-scripts-{tests,typecheck}.log` |
| Actual-change security scan/evidence | PASS;0 findings/errors; includes committed + working-tree + untracked source; `/private/tmp/forecast-remediation-security-scan-final.log` |
| Postman local JSON / changed Markdown links | PASS; cloud/CLI execution unavailable, not claimed |
| Test-state restoration | PASS; guarded flamboyan_test pg_restore exit 0; Redis DB 1 keys 0/audit actor history 0; `/private/tmp/forecast-remediation-state-restored.log` |
| Browser / remote CI / migration suite | SKIPPED user declined / NOT RUN / separate suite not required; no migration added |

The API package test entrypoint itself did not pass on the installed older CLI; equivalent full non-migration test coverage passed. No runtime upgrade, package-script modification, env change or additional production Supplier change was made. Changed-source checks and git diff whitespace checks passed. No final consumer commit/push/PR requested; shared prerequisite commits remain local.

## Delivery update — 2026-10-05, 22:11 WIB

User requested committing all remaining tracked/untracked repository changes. This delivery includes Forecast fixes, preserved print changes, regression coverage, current documentation/security evidence, and test-coordination guidance. Commit uses normal hooks; no push, PR, merge or deployment authorized by this request. The separately requested memory note remains outside this Git repository. Prior local gate results remain valid for unchanged application content.
