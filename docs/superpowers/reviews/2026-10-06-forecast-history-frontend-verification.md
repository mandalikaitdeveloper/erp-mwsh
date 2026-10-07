# Forecast History — Frontend Execution Evidence

## Scope and prerequisites

- User authorized FULL EXECUTION, frontend only. Backend and shared contracts remain owned by OpenCode.
- Branch: `feature/rm-recommendation`.
- Prerequisite commit: `18a30a1c22b9b048381eafab95b2da4e7907621f`.
- Backend ledger records Prisma validation/generation, 8 passing migration tests, 520 passing shared tests and API/web typecheck. These are backend handoff evidence, not fresh frontend implementation verification.
- Browser verification excluded by user. Source/fixture review and automated gates do not establish rendered browser behavior.
- Existing allocation/sidebar changes remain preserved. No deployment, database mutation or commit performed by the frontend track.

## Task ownership

| Task | Owner | File boundary | Status |
| --- | --- | --- | --- |
| T8 archive transport/context | `history_t8` | new history services, queries, hooks, context and scoped tests | implemented; scoped tests and spec review passed |
| T8/T9 finalize integration | `history_finalize` | existing forecast/RM services, query/mutation hooks, three finalize dialogs and scoped tests | implemented; notification finding fixed and tested |
| T9 archived views/navigation | `history_t9` | archive components/route, existing page readers, print, sidebar and scoped regressions | implemented; spec findings corrected and tested |
| Integration and fixed review gates | root | frontend evidence, serialized quality gates and review coordination | pending |

## Verification

### Incremental evidence

- T8 archive services/context: RED missing modules before implementation; GREEN `bun run test:logic src/test/forecast/history/` — 3 files, 16 tests passed. Tests mock transport/hooks; they do not prove live SSR cookie forwarding or endpoint behavior.
- Finalize integration: RED missing archive invalidation and malformed metadata acceptance; GREEN five focused files, 59 tests. Central cache correction: 40 hook tests passed. RM zero-engine-row COMPLETE notification regression: RED incorrect empty-period message; GREEN 9 RM hook tests.
- T9 frozen table/report regressions: five files, 83 tests passed. Existing stale Master RM tests were corrected to exercise the intended planning column factory; an explicit Master absence regression preserves the approved removal of planning columns.
- Sidebar permission filtering: 33 tests passed. Added archive access regression for either read permission while FG mode hides Master RM; corrected the test's third argument to the actual boolean API before integration typecheck.
- `bun run check:conventions`: exit 0, 0 error and 0 warning.
- `bun run check:arch`: exit 0, 4 files / 9 tests passed.
- Final `bun run build`: exit 0; client and server output generated, including the history route.
- `bun run check:workflow`: exit 0, 0 error. `git diff --check`: exit 0.
- Initial build failed on duplicate `history` variable in RM report; corrected by the owning implementer.
- Initial typecheck failed on optional anchor values, array-filter contextual typing and route navigation source. Corrections applied; fresh integration typecheck pending.
- Spec review of T8 found no mismatch. Finalize review found the zero-engine-row notification issue, now fixed and tested. T9 spec review pending.
- T9 spec review found ungrouped FG_BOM PDF choosing engine values and original URLs retaining an incompatible horizon. Both corrected before the fixed security gate. Report regression RED reproduced empty monthly values and wrong Safety; GREEN report suite 13 tests plus URL helper tests for complete/live/legacy contexts.
- Integration typecheck passed after initial corrections. Final `bun run typecheck` following URL/report corrections also exited 0 (session 44980).

### Applied skills and source verification

- Loaded `feature-context-load`, `frontend-dev-flow`, `executing-plans` and `subagent-driven-development`; inherited the approved FULL mode, FE-only scope and committed prerequisite.
- Data workers loaded `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety` and `frontend-testing`; shared contracts imported directly, no wire mirrors.
- UI worker loaded `frontend-ui-design`, `rbac-permissions` and relevant refactoring context. Existing Card/DataTable/Dialog primitives, semantic colors and full-width layouts reused.
- Archived pages use dedicated COMPLETE/LEGACY views; live mutation dialogs are not mounted in those views. Historical PO/WO details show captured state only. Source/fixture inspection is recorded separately from browser verification, which was not run.
- Security/code review, broad FE gates and BE-backed integration remain pending. `po_months` is sent using the canonical history capture DTO; backend finalize validation must accept it rather than strip it through the generic RM request schema.
- Backend handoff additionally requires CSV to use captured FG_BOM planning values/columns even when archive row filters omit a group. Frontend PDF already uses captured source semantics. History routes are not implemented at this check; live API authorization and runtime archive reads remain unverified.

## Fixed security gate — approval pending

- Read-only `frontend-security-review` found one P2 issue: history cache keys are independent of session/permissions; login/logout currently removes personal/auth caches but not history. A mixed archive index cached by a FG+RM reader can remain visible after switching to a FG-only account in the same SPA. ArchiveView blocks unauthorized RM rows/PDF, but index metadata is still exposed from cache.
- Evidence: `history/history.queries.ts` keys and archive freshness, `history/components/index.tsx` any-of index permission, existing `auth/use.auth.ts` login/logout cache removal.
- Proposed remediation: clear history caches on session transitions or namespace by effective session/permissions, with permission filtering of index entries and a regression for account switching. No review fix applied yet.
- Other client security checks found no new token persistence, public secret, open redirect or raw unescaped print content. This is source review; browser/live API behavior remains unverified.
- Per the explicit fixed-gate instruction in `frontend-dev-flow`, execution pauses for user approval before applying this review fix or advancing to remaining test/code-review gates. Full FE suites and code review remain pending; feature is not marked complete.

## Approved FE review corrections — 2026-10-06

- User approved FE corrections; backend findings remain OpenCode-owned.
- Added browser-router session subscription: protected history queries are removed on account, role, system-bypass or permission changes, including session clear from failed authentication. Existing public cache remains intact. Index additionally checks each row's scope permission. SSR does not register a persistent store subscription.
- General FG archive table and PDF now share captured `fg_forecast_active`; unknown mode uses conservative audit view. FG Others retains its existing mode.
- Updated Finalize regression to assert frozen scope/horizon and next-anchor editability.
- Focused history/dialog suite: 5 files / 38 tests passed. Session eviction regression: 3 tests passed. Typecheck passed. Conventions passed (0 errors/warnings).
- First architecture retry timed out at 30 seconds during concurrent local load; no architectural violation reported. Fresh serial architecture/build and expanded tests pending. Browser remains excluded.

### Fresh post-fix gates

- Expanded Forecast/sidebar suite: 88 files / 779 tests passed.
- Final captured-mode/session regressions: 2 files / 9 tests passed.
- Serial `bun run check`: exit 0; conventions 0 errors/warnings, architecture 4 files / 9 tests passed, typecheck 0 errors. This supersedes the earlier architecture timeout.
- Follow-up source security/code review: the three approved FE findings are addressed; no additional blocking finding in these corrections. Backend fixes and live API/browser proof remain outside this FE completion evidence.

- Fresh `bun run build`: exit 0, client/server artifacts generated. Final `git diff --check`: exit 0. No commit/push performed.
