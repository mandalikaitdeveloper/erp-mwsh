# Recipes import/export/print verification evidence

Date: 2026-10-01. Implementation branch `feature/recipes-import-export`, base `main`. Shared contract commit `f73ca66`; frontend transport `b1674f2`; independent state/layout `d307225`; two tables `cbb63c7`; wizard `aa4e1b0`; export/print `aa259f6`.

## Fresh evidence

| Scope | Command / evidence | Result |
| --- | --- | --- |
| Task11 state/hooks/query | focused Vitest three files | 21 pass |
| Task11/13 generated route tree | `bun run build` (web) | PASS |
| Task12 UI suite | `bun run test:ui` | 99 files/667 pass |
| Task13 logic suite | `bun run test:logic` | 110 files/751 pass (includes nine new import tests) |
| Task13 UI suite | `bun run test:ui` | 99 files/667 pass |
| Task14 print/action/list | focused Vitest three files | 9 pass |
| Task14 web check | `bun run check` | PASS, one F005 warning for planned local URL wrapper |
| HTTP integration | `bun test --serial src/test/forecast/recipe/import/import.routes.test.ts` | 4 pass/24 assertions; real serialized preview/enqueue/status/report parsed |
| Postman | `bun run postman:validate` (api) | PASS, JSON valid |
| Task9 API recipe/upload suites | recorded plan evidence | 75 pass/225 assertions |
| Migration suite | Task9 recorded run `bun run test:migration` | 14 pass; two existing Purchase test URL guard errors |

Migration tests used the existing `.env.test`. The Purchase guards demand a different dedicated URL; no new DB or environment override is permitted by the user. Recipe checkpoint migration tests passed. This remains a full-suite limitation, not a recipe success claim.

## Deferred and remaining evidence

Browser U01–U22 and fixture setup: **BLOCKED — explicitly deferred by user 2026-10-01**. No dev fixtures/accounts created. See [UIT](../../testing/forecast-recipe-fe-uit.md). Spreadsheet opening in Excel pending. Real visual print pagination, actual permission redirects, responsive/keyboard behavior and crash harness are not verified by unit tests.

Historical Task15 status preceded the security/quality checkpoints. Those scoped reviews and final automated gates have since completed; see final verification and the consolidated review issue ledger.

## Scope caveats for review

- Task12 Import control was connected in Task13; export/print controls in Task14.
- Plan checkboxes are implementation tracking, not proof every browser case passed; deferred checks are recorded separately.
- Current wizard state is memory-only; reload does not resume a UUID. Queue idempotency protects repeated API submissions of the same retained job.
- Review created vs appended/replaced checkpoint outcomes, retry progress, and manual-edit race evidence against the approved spec.

TestSprite: skipped — not requested.

## Task16 remediation / Task17 fresh evidence — 2026-10-01

Explicit user approval recorded. S01 lifecycle RED2 -> GREEN6; Q01 outcomes RED2 -> full recipe/RM84 pass250 assertions after worker expectation correction. Fresh owner HTTP regression4 pass26 assertions; API gate pass. Migration14 pass2 errors from existing Purchase guards, recipe migration pass. No new database or env override. Task17 quality review has zero critical and two suggestions; checkpoint approved and both suggestions closed in the subsequent remediation.

## Final verification — Tasks18–20, 2026-10-01

FULL / INLINE, existing branch/workspace. User authorized all remaining gates/remediation except browser UIT. Base main1126ad57725a872c45d90362fd19234ab45d18c6, shared contractf73ca668697013d4fa08cf2363a57670429dadfb. Reviewed whole branch change set plus current frontend fixes; exact current production hashes in security-evidence.md. Earlier pending/checkpoint statements are historical and superseded by this section.

| CWD | Fresh command | Exit / evidence |
| --- | --- | --- |
| packages/shared | bun run gate | 0;332 tests,876 assertions |
| apps/api | bun run test | 1;2311 pass,30 fail,5118 assertions across176 files; failures in purchase/po/po.routes.test.ts |
| apps/api | bun run test:migration | 1;14 pass,2 fail/2 errors; Purchase disposable URL guards, recipe migration passed |
| apps/api | bun run gate | 0; conventions, architecture, typecheck |
| apps/api | bun test --serial src/test/forecast/recipe/ src/test/forecast/rm/rm-forecast.bom.shared.test.ts | 0;89 pass,266 assertions across9 files |
| apps/api | bun test --serial src/test/purchase/po/po.routes.test.ts --test-name-pattern 'logs CREATE' | 1; isolated Purchase create returns422 vs201, reproduced without recipe suites |
| apps/api | bun run postman:validate | 0;231.6KB JSON valid |
| apps/web | bun run gate | 0; architecture9, logic762 tests; typecheck; F005 namespaced URL-only wrapper warning |
| apps/web | bun run test:ui | 0;667 tests,99 files |
| apps/web | bun run test src/test/arch/palette.arch.test.ts | 0;2 tests |
| apps/web | bun run build | 0; fresh client/server build after helper move/popup fix |
| apps/web | focused print/action/import query3 files | 0;14 tests |
| root | bun run check:workflow / bun run check:parity | 0 /0; no errors/warnings |
| root | git diff --check | 0 |

F01 interval RED3 -> GREEN6; popup exception RED1/4 pass -> GREEN5. Pure print helper moved unchanged to feature root (FL1-FL3). Security and quality scoped code reviews closed. No independent reviewer was dispatched under INLINE execution; do not interpret code inspection as independent/browser validation.

Security checker compares committed main..HEAD paths. Initial run correctly failed missing frontend evidence; combined backend/frontend scope and exact PASS now recorded. Before rename commit it failed reading the old committed helper path, so rerun after committing is required and recorded below.

Local raw logs: /private/tmp/recipes-final-api-test.log, recipes-final-migration.log, recipes-final-api-gate.log, recipes-final-scoped-api.log, recipes-final-shared.log, recipes-purchase-isolated.log. Web final rerun command output was inspected directly (11:34–11:36); earlier web log covers pre-popup content only.

### Requirement coverage reviewed

| Spec acceptance | Code/test evidence |
| --- | --- |
| 1 partition/search/page | recipe-read.shared.ts; recipe.service.test.ts; recipe-search/query/table-state tests |
| 2 full ordered material detail | recipe service/detail shared contract; recipe-detail/table components |
| 3 replace/append/new/empty description | bulk.upsert.ts; import.bulk.test.ts |
| 4 duplicate/flag/order preservation | shared schema, parser, bulk/export tests |
| 5 grouped master validation | import.service.ts preview; import.preview.test.ts |
| 6 locks/concurrency/atomicity | bulk transaction/checkpoints;4 manual/import lock barrier tests |
| 7 retry/mode/cache/counts | import lifecycle/worker tests; checkpoint migration tests |
| 8 status/RBAC/owner | explicit routes; non-system HTTP cases; lifecycle ownership tests; route/Can inspection |
| 9 CSV lossless round-trip | recipe-export tests and parser; actual Excel opening blocked |
| 10 all-results/cap/headers | recipe-export service/route tests, typed FE transport |
| 11 print/escaping/popup | canonical helper and print/action tests; actual pagination blocked by deferred UIT |
| 12 both tables/cache | namespace/table-state/query/import hook tests; visual transitions deferred UIT |

### Branch handoff and limitations

Implementation/remediation/documentation tasks completed to available evidence. Browser U01–U22 remain BLOCKED by explicit user instruction; no dev accounts/fixtures/browser/server lifecycle started. Excel opening also BLOCKED: command -v orca returned1 and /Applications has no Excel/Orca matching app. No actual Excel screenshot or UI verification claimed.

API full-suite Purchase failures reproduce in isolation; root cause outside Recipes not repaired or proven against a separate base checkout. Purchase migration URL guards require a different disposable database and cannot run under existing .env.test. No new DB, URL override or Redis override made.

finishing-a-development-branch stops integration when full tests fail: branch retained as feature/recipes-import-export; no push/PR/merge/deploy. Implementation completion does not establish merge readiness. User-authored spec changes remain unstaged and excluded from implementation commit. TestSprite/K6 skipped—not requested.

## Committed final content / root gate closure

Implementation/remediation commit: `29f1850162052e9b743221c3ef5d33938ca0e5cd`; hooks passed (strict parity, affected package checks, Conventional Commit). Fresh root check:workflow, check:parity, check:security and git diff --check all exit0 after rename commit. Security-quality PASS:79 changed files,2 scopes. Only preexisting user spec modifications remain unstaged. This evidence-only follow-up does not change tested production code.
