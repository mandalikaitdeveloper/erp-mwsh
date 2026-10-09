# Recommendation FG status review

Scope: apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts
Skills: systematic-debugging, backend-service, backend-type-safety, backend-testing, backend-security-review, backend-code-review, verification-before-completion.
Branch: bugfix/recommendation-fg-status
Execution mode: FULL EXECUTION; user requested direct execution without spec/plan.

## Requirement and implementation

Legacy `recomendation-v2.service.ts` requires an existing recipe for a non-deleted ACTIVE product in both its list and count queries. The current FG/BOM planning source already excludes other FG statuses, but the RM list did not require an eligible BOM.

The shared base CTE now requires an eligible FG recipe in FG_BOM mode, using the existing BOM_ELIGIBLE_FG_STATUSES constant. Shared materials stay visible when at least one ACTIVE FG uses them. Materials without an eligible recipe are excluded before counts, pagination, sorting and reports. Independent RM_ENGINE mode retains its existing scope.

Database/shared prerequisites: existing FGRecipeItem rm_id and fg_id indexes and FinishGood status/indexed primary key inspected; no model, migration or shared contract change required.

## Security and code review

Findings: No blocking findings in the scoped backend-security-review or backend-code-review.
Remediation: None required. Added EXISTS predicate uses parameterized Prisma.sql and Prisma.join; no unsafe SQL, user-controlled identifiers, mutations, route/auth changes or additional response fields. Existing typed query results and database pagination are retained. EXISTS avoids duplicate RM rows for shared BOMs.
Re-review: Final diff inspected; fixture changes provide eligible ACTIVE BOMs for existing pagination/override tests. Existing source tests verify excluded FG contributes no demand/history. Upload/queue/mutation checklist items are not applicable.
Status: PASS

## Verification ledger

Exclusive DB/Redis runner owner: /root; flamboyan_test on localhost, Redis DB 2; isolated targets validated by assertCurrentTestEnvironment. Backup: /private/tmp/recommendation-fg-status-test.dump. Database restored after dependent runners exited (pg_restore exit 0).

- RED: new scope regression returned total 5 instead of 1; other 12 tests passed.
- GREEN: `bun test --serial src/test/forecast/rm/rm-planning.scope.test.ts src/test/forecast/rm/rm-planning.source.test.ts src/test/forecast/rm/rm-planning.read.test.ts src/test/forecast/rm/rm-planning.report.test.ts` — 30 pass, 0 fail, 140 assertions.
- `bun run typecheck` (apps/api) — exit 0.
- `bun run check:conventions` (apps/api) — exit 0; 0 errors, 0 warnings.
- `bun run check:arch` (apps/api) — 21 pass, 0 fail.
- Security quality `scanChangedFiles` and `validateEvidence` on explicit working-tree source/evidence paths — exit 0; no findings or evidence errors. Git-range CI gate remains pending commit/PR.
- `git diff --check` — exit 0.

Observed non-failing warning: existing concurrent read test emits pg client concurrent-query deprecation. No browser verification or deployment performed; this change affects backend list scope.

## Follow-up: Recommendation groups with FG forecast disabled

User requested direct work on main, commit and push with --no-verify. The eligibility predicate previously depended only on activeMode, allowing Recommendation groups to show orphan/ineligible RM when FG forecasting was disabled. It now applies when activeMode is true OR a Recommendation group is selected. Ungrouped independent Master RM retains its previous scope.

Regression reproduced total 5 rather than 1 with group FFO and activeMode false. Final scoped run: 30 pass, 0 fail, 143 assertions; API typecheck and conventions pass. Exclusive runner owner /root, same isolated test targets; backup /private/tmp/recommendation-eligibility-test.dump restored after runner exit. Security/code re-review: no blocking findings; one condition changed, existing parameterized EXISTS and eligible-status constant reused. No schema, contract, auth or mutation changes.
