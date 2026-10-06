# RM Recommendation — frontend execution

User authorized FE execution 2026-10-06 15:45 WIB. Mode: FULL EXECUTION.
Shared contract: `b5c751d5`; database: `67782d58`. OpenCode owns API,
Prisma, shared contract and PostgreSQL/Redis. Codex owns frontend. Continue in
the shared checkout with disjoint ownership; no branch switches or shared staging.

Baseline: `bun run test:logic src/test/forecast/rm/` from apps/web — 5 files,
35 tests passed. Installed Bun is 1.3.10 (same runtime used in BE evidence);
pinned version is 1.3.14. No dependency/lockfile changes.

Required context loaded: feature-context-load, executing-plans,
subagent-driven-development, frontend-dev-flow, frontend-schema-dto,
frontend-service, frontend-query-hooks, frontend-type-safety, frontend-testing,
using-git-worktrees. Reference-features/gotchas docs are absent; existing RM and
Recipes provide neighboring patterns. Old integration README has stale Open PO
paths; committed shared contract and current service govern consumption.

## Task annotations and verification

This execution record supplies explicit Verification labels for plan tasks
whose verification commands were originally within checkbox steps.

| Task / owner | Required skills | Verification (apps/web) | State |
| --- | --- | --- | --- |
| 8 / transport worker | frontend-service, frontend-schema-dto, frontend-query-hooks, frontend-type-safety, frontend-testing | `bun run test:logic src/test/forecast/rm/planning.service.test.ts src/test/forecast/rm/rm.service.test.ts src/test/forecast/rm/rm.queries.test.ts` | passed; included in fresh full logic |
| 9 / Codex | frontend-query-hooks, frontend-type-safety, frontend-testing | `bun run test:logic src/test/forecast/rm/use.rm.test.tsx src/test/forecast/rm/use.planning.test.tsx src/test/forecast/rm/planning-state.test.ts src/test/forecast/recipe/recipe-bom-cache.test.ts` | passed; included in fresh full logic |
| 10 / UI worker | frontend-ui-design, frontend-type-safety, rbac-permissions, frontend-testing, component-refactoring | `bun run test:ui src/test/forecast/rm/components/` and visual evidence if authorized | passed; included in fresh full UI; browser declined |
| 11 / report worker | frontend-service, frontend-query-hooks, frontend-ui-design, frontend-type-safety, frontend-testing | `bun run test:logic src/test/forecast/rm/planning-report.test.ts src/test/forecast/rm/use.planning-report.test.tsx` | passed; included in fresh full logic |

No worker may run full suites/typecheck/build or commit while other workers
are active. Coordinator schedules heavy gates and owns FE staging only.
Browser explicitly declined by user; no browser run. TestSprite not requested.

## Implementation checkpoint

- [x] Task 8: typed transport and query factories; legacy CSV/Others preserved.
- [x] Task 9: URL group/visibility, selection scope, override/horizon/visibility
  mutations and source-cache invalidation.
- [x] Task 10: integrated planning controls/columns/dialogs; independent engine
  controls retained when FG inactive. Finalize copy only promises stored RM rows.
- [x] Task 11: all-filtered/selected reports with actual rendered column order,
  visibility, preparer identity and source metadata.
- [x] Spec review corrections: FG/supplier edits invalidate planning sources;
  PDF source metadata survives source-column hiding.
- [x] Security checkpoint approved by user at 15:59 WIB; proceed with full FE gates.
- [x] Matching backend route permission guards verified statically in current working tree; live authorization/integration remains OpenCode scope.
- [x] Final conventions/architecture/typecheck/full FE suites/build/code review.
- [x] User approved closing fixed code-review checkpoint and frontend commit at 16:26 WIB.
- [ ] Integration verification against completed OpenCode endpoints.

## Targeted evidence

| Scope | Result |
| --- | --- |
| Transport/query | 36 tests passed; RED observed before implementation |
| URL/state/mutations/Recipe cache | 16 tests passed; RED observed before implementation |
| Report helper/hook | 8 tests passed, including RED/GREEN mode metadata regression |
| FG/supplier source-cache regressions and existing grouping | 10 tests passed; six expected RED failures before fix |
| Existing RM UI suite including dialog/report/selection coverage | 12 files, 53 tests passed |
| FE typecheck | Passed before final source-cache/report/test corrections; final rerun pending |
| Whitespace | Scoped diff checks passed |

One interim test attempt was interrupted after an async Jotai mock circular
import stalled collection. Corrected isolated test mocks; replacement state/
mutation suite completed successfully. Interrupted output is not pass evidence.

Security review evidence:
[`rm-recommendation-fe-security-evidence`](2026-10-06-rm-recommendation-fe-security-evidence.md).
Manual acceptance checklist:
[`forecast-rm-recommendation-fe-uit`](../../testing/forecast-rm-recommendation-fe-uit.md).
No FE files staged or committed; concurrently staged OpenCode work untouched.

## Approved verification continuation

User approved continuation after security review at 15:59 WIB; after interruption,
user instructed `continue` at 16:03 WIB. Browser refusal remains in force.

- FE conventions: 0 errors / 0 warnings.
- FE architecture: 4 files / 9 tests passed.
- FE typecheck: passed before final parity corrections; final rerun required.
- Report transport correction: table report forwards `po_months`; non-table path
  retains omission. Unused report query factory removed. Scoped 21 tests passed.
- Table/PDF parity: planning Need Purch consumes server `need_produce`; PDF Safety
  matches displayed `effective_safety_stock`. Scoped report 9 and column 20 passed.
- First full logic run: 135 files, 915 passed / 6 failed (921 total), exit 1.
  Five assertions expected old cache-call counts; one import path invalidated RM
  twice after common source refresh expanded. No passing full-suite claim.
- Corrections: forecast tests verify exact events and matching namespace coverage,
  excluding run/unrelated caches. Recipe import duplicate invalidation removed;
  RED demonstrated RM matching twice, then scoped 36 tests passed.

Final full logic/UI, conventions/typecheck/build and review results follow below.

## Final stable-code gates

| Gate | Result |
| --- | --- |
| Full FE logic (`bun run test:logic --maxWorkers=2`) | 135 files / 921 tests passed, exit 0; fresh run after cache/import corrections |
| Full FE UI (`bun run test:ui --maxWorkers=2`) | 113 files / 832 tests passed, exit 0 |
| Final `bun run check` | 0 convention errors/warnings; architecture 4 files / 9 tests passed; typecheck passed, exit 0 |
| FE build (`bun run build`) | Passed, exit 0; client/server output generated |
| Workflow | 0 errors |
| Enum/module parity | 0 errors / 0 warnings |
| Changed-file frontend security scan and evidence validation | 40 files, 0 findings / 0 evidence errors |
| Final frontend code review | Independent review: 0 urgent issues, 1 nonblocking DRY advisory; user approved checkpoint at 16:26 WIB |

No browser or remote CI evidence. No live API integration claim.

Independent review:
[`rm-recommendation-fe-code-review`](2026-10-06-rm-recommendation-fe-code-review.md).
API endpoint docs/architecture and shared plan updates remain OpenCode/integration
ownership. No new env variable, dependency or script; README/env-example changes
are not required. FE CHANGELOG and UIT updated. All FE runners exited.
