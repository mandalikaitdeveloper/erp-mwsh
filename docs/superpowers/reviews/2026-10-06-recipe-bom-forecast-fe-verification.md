# Recipes BOM Forecast — frontend execution

Date: 2026-10-06. Branch: `feature/recipe-bom-forecast`. Approved execution:
FULL EXECUTION, Inline, existing checkout. User resumed frontend scopes only;
backend/shared implementation, migrations, API tests, Postman and database writes
are excluded from this executor's work. Existing staged backend changes and
unrelated `bun.lock` changes are preserved. No commit or push made by this FE run.

## Prerequisites and ownership

- Approved design: `docs/superpowers/specs/2026-10-06-recipe-bom-forecast-design.md`.
- Approved plan: `docs/superpowers/plans/2026-10-06-recipe-bom-forecast.md`.
- Tested shared contract source: commit `711da8f9`. Fresh canonical schema tests:
  30 passed, 0 failed (`bun test` in `packages/shared`, recipe/material schemas).
- Database no-change for FE scope: consumer-only reads; existing `FGRecipeItem`
  Decimal quantity and `RMStock` period/location fields inspected. FE introduces
  no Prisma model, index, migration or generation. Runtime/index evidence for BE
  remains outside this FE handoff; no DB/Redis resource slot acquired.
- Active Bun: 1.3.10; declared plan runtime: 1.3.14. No install or lockfile change.
- Missing optional design/reference files use existing Recipes implementation and
  semantic style tokens as approved fallback. CodeGraph unavailable (`unknown command`);
  source search used `rg`.

## Task tracking and loaded skills

| Task / layer | Skills read and applied | Output / evidence | Status |
| --- | --- | --- | --- |
| 7 — shared DTO consumption | frontend-schema-dto, frontend-type-safety | Direct shared imports; no wire mirror | Implemented |
| 7 — transport/search | frontend-service, frontend-query-hooks, frontend-testing | Encoded slug, parsed responses, URL period forwarding, distinct complete-period keys, absent-slug skipToken | Implemented |
| 7/9 — route entry | frontend-dev-flow, rbac-permissions | Concrete period redirect before loader, shared query factory; recipe-read guard; generated route tree | Implemented |
| 8 — list/expand | frontend-ui-design, frontend-type-safety | History/monthly/Safety columns; line-index matching; valid RM links; formatting only | Implemented |
| 9 — material detail | frontend-ui-design, frontend-testing, rbac-permissions | BE totals, incomplete status, zero demand, commercial discriminator, error/retry/back | Implemented |
| 10 — refresh/navigation | frontend-query-hooks, frontend-testing | Recipe/Forecast/Others/FG/RM stock invalidation; terminal imports once per ID; Forecast horizon handoff | Implemented |
| 11 — FE docs | module-documentation, verification-before-completion | Changelog and UIT matrix updated; no API/Postman edits | Implemented for FE scope |
| 12 — security | frontend-security-review | No FE security findings; BE integration prerequisite pending | Approved by user 2026-10-06 11:20 WIB |
| 12 — final quality/review | frontend-testing, frontend-code-review | All FE quality commands passed; import completion-effect finding fixed | User approved 11:47 WIB; scoped regression passed |

## Verification evidence

- Baseline: Recipes 13 files / 74 tests passed before changes.
- RED: period preservation test failed because adapter discarded BOM fields.
  New material transport/query and cache suites failed before modules existed.
- GREEN: transport/search/material factory 4 files / 18 tests passed.
- Incremental Forecast/Others/import/material decisions: 4 files / 38 tests passed.
- Horizon/sidebar/year rollover: 2 files / 10 tests passed.
- Affected FE scope: 26 files / 137 tests passed, covering Recipes, Forecast/Others,
  sidebar, FG/RM stock adjustment and import terminal failures.
- Final incremental Recipes hook regression: 1 file / 14 tests passed, including
  URL period forwarding and list/material cache invalidation after save/delete.
- Final `bun run check:conventions`: exit 0, 0 error, 0 warning.
- Final `bun run check:arch --maxWorkers=1`: exit 0, 4 files / 9 tests passed.
  Heavy gates are serialized; full logic/UI runners use at most two workers.
- Final `bun run test:logic --maxWorkers=2`: exit 0, 129 files / 877 tests passed.
- Final `bun run test:ui --maxWorkers=2`: exit 0, 111 files / 817 tests passed.
  No failed cases. Duration 878 seconds; runner exited before final build.
- Root test-partition regression not rerun locally: partition configuration is
  unchanged; mandatory logic/UI/architecture partitions each ran completely.
  User requested no unnecessary additional checks on 2026-10-06 11:32 WIB.
- Final `bun run build`: exit 0; client/SSR/Nitro outputs built successfully and
  material route generated through the normal Vite plugin. No hand edits to route tree.
- Initial typecheck found one required `search` prop on error return Link. Fixed
  to preserve typed state. Fresh `bun run typecheck`: exit 0, no errors.
- `git diff --check`: exit 0 after implementation and documentation updates.
- Browser verification: skipped — user explicitly answered no for this scope.
- TestSprite: skipped — not requested.
- API serialized-response integration, remote CI and business sign-off: unverified.

## Security review

No frontend security findings in the owned diff. Review evidence:

| Check | Result / source |
| --- | --- |
| Authorization UX | New material route guards with `PERMISSIONS.forecastRecipe.read`; existing Recipes sidebar has same permission. New UI is read-only; existing write controls retain Can gates. |
| Credentials | New services use existing apiFetch; no token persistence or new credentials/storage/environment variables. |
| Redirect/back safety | Fixed internal typed Recipes/material routes, encoded slug, validated search; no user-supplied destination URL. |
| XSS | Material/product names rendered through React text; no HTML injection or new unsafe href. |
| Commercial data | Shared strict discriminator rejects commercial data on restricted responses; UI reads commercial fields only inside commercial_access=true branch. |
| Auth errors | Existing apiFetch handles one 401 refresh; preserves retryable 429. Existing query client excludes retries for 401/403/429. |

External prerequisite: at this review's read-only inspection, BE material folder
contained schema/service, while `recipe.route.ts` had no `/materials` mount.
Endpoint availability, backend recipe-read enforcement and commercial-field
omission therefore remain unverified. This executor did not modify backend code
or run API/database tests. FE guards are UX, not the authorization boundary;
end-to-end security and deployment readiness are not claimed.

Fixed checkpoint: frontend-dev-flow requires explicit approval after review
findings before advancing to frontend-testing/final quality gates or review
fixes. User approved this security checkpoint at 11:20 WIB; FE quality gates
subsequently passed. Implementation remains uncommitted pending code-review fixes.

## Code Review

Review executed inline under the user's executor choice. No independent reviewer
or subagent dispatched. Reviewed owned frontend diff and new feature files using
frontend-code-review and the frontend SOP rule catalog; BE diff excluded.

Found 1 urgent issue (P2):

### 1. Completion timer can be cancelled by an unrelated render

FilePath: `apps/web/src/features/inventory/fg/stock/import/components/index.tsx` line 73
and `apps/web/src/features/inventory/rm/stock/import/components/index.tsx` line 70.

```tsx
}, [done, shown, invalidateFGStock]);
// RM equivalent includes invalidateRMStock.
```

The invalidation call now lives in a separate terminal-status effect, but the
completion effect retains its old callback dependency. Both action hooks return
a fresh inline invalidation function on every render. When completion schedules
the 600 ms transition, a render during that interval changes the dependency and
runs cleanup, cancelling the timer. `transitioned.current` is already true, so
the next effect does not schedule a replacement; the wizard can stay at 100%.
This finding is based on the effect/cleanup control flow; browser reproduction
was not run and existing passing tests do not cover this timing case.

### Suggested Fix

Remove the unused invalidation callback from each completion effect's dependency
array; retain it on the separate invalidation effect. Verify the completion/rerender
case in the existing import test files, then rerun affected checks only. Preserve
the passing full logic/UI evidence for unchanged scopes; no broad suite rerun.

No other urgent frontend findings. Shared schema imports, service/queries/hooks
direction, explicit mutation types, permission UX, amount provenance, period
preservation and responsive containment conform to the reviewed scope. Browser
layout/auth verification and real BE response integration remain unverified.

Fixed checkpoint approved by user at 11:47 WIB. Removed the unused callback
from both completion effects; terminal invalidation effects retain their callback
dependencies. Added FG/RM regressions exercising a callback identity change during
the 600 ms completion delay. RED: 2 failures, 6 passes; GREEN: 2 files, 8 tests
passed (5.23 s). Logs: `/private/tmp/bom-import-red.log` and
`/private/tmp/bom-import-green.log`. Full logic/UI evidence reused for unchanged
scopes; no broad rerun. Post-fix frontend build passed (exit 0), log
`/private/tmp/bom-fe-build-postfix.log`; `git diff --check` passed.
No commit/push performed.

## Remaining work

- [x] Implement FE plan tasks 7–10 against committed shared contract.
- [x] Update FE changelog and browser acceptance matrix.
- [x] Fresh typecheck and FE security review; conventions passed before final minor presentation edits.
- [x] Obtain fixed security checkpoint approval before next review layer (user approved 11:20 WIB).
- [x] Run mandatory stable FE architecture, logic, UI and final build gates.
- [x] Present frontend-code-review findings and obtain its fixed checkpoint approval (11:47 WIB).
- [x] Fix the import completion dependency finding; 8 affected tests passed, including both timing regressions.
- [ ] Coordinate real BE response integration and browser/business acceptance separately.
- [x] Commit after gates: user explicitly requested all uncommitted files; `20cd110a`.

## Subsequent delivery / BE handoff

User requested commit-all; commit `20cd110a` includes FE implementation, docs,
plan context and the original lockfile change. Hook checks passed; working tree
was clean after commit. Earlier statements about pending commits describe the
state at their review checkpoints. No push performed.

BE closure subsequently confirmed that the material route had landed and that
actual serialized Hono responses pass the shared schema in BE route tests. See
`2026-10-06-recipe-bom-forecast-verification.md`. This completes the BE response
contract prerequisite; live FE-origin request/browser/business acceptance remains
unverified and browser remains explicitly skipped.
