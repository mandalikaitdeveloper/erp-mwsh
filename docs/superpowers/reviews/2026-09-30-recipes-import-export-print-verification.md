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

Migration tests used the existing `.env.test`. The historical Purchase guard errors are superseded by the local CI remediation evidence below. The final recipe import pipeline has no recipe-specific migration; no new database or environment override was introduced.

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

F01 interval RED3 -> GREEN6; popup exception RED1/4 pass -> GREEN5. Pure print helper moved unchanged to feature root for feature-layer ownership; this is separate from the machine-gated FL1–FL3 schema/service/query rules. Security and quality scoped code reviews closed. No independent reviewer was dispatched under INLINE execution; do not interpret code inspection as independent/browser validation.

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
| 6 locks/concurrency/atomicity | bulk transaction;4 manual/import lock barrier tests |
| 7 retry/mode/cache/counts | import lifecycle/worker tests; Redis result summary and BullMQ returnvalue |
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

## DeepSeek recap remediation — fresh evidence2026-10-01

User supplied recap, authorized verified fixes, then instructed continue. Scope remains Recipes; FULL/INLINE, existing workspace. Initial HEAD3cc693ba gate PASS80 files/2 scopes: C1a–c were already closed in committed content, C1d stale hash path corrected. Dedicated FE evidence renamed to -frontend-security-evidence.md, exact PASS preserved. Recap evaluation and residual rationale in review-issues.md.

RED evidence: API audit/PK/completed-result3 failures27 pass; compression1 failure7 pass; FE malformed CRUD4 failures7 pass. Typecheck then found generic Query tag inference and shared missing DTO-pair declarations; actual typed generic query and required shared DTO exports corrected, no casts/suppression.

| CWD | Command | Fresh result |
| --- | --- | --- |
| apps/api | bun test --serial src/test/forecast/recipe/ src/test/forecast/rm/rm-forecast.bom.shared.test.ts | 93 pass278 assertions9 files; logs recipes-deepseek-scoped-confirm.log |
| apps/api | bun run gate | PASS; conventions/21 architecture tests/typecheck; recipes-deepseek-api-confirm.log |
| packages/shared | bun run gate | PASS333 tests878 assertions26 files; recipes-deepseek-final-shared.log |
| apps/web | bun run gate | PASS766 logic tests112 files,9 architecture tests,typecheck; one approved F005 UI-state warning |
| apps/web | bun run test:ui | PASS667 tests99 files |
| apps/web | bun run build | PASS; final combined web log recipes-deepseek-web-confirm.log |
| apps/web | focused5 files polling/service/print/dialog/row | PASS37 tests; recipes-deepseek-fe-green.log |
| apps/web | recipe.service.test.ts after ISO date assertion | PASS11 tests |
| apps/api | bun run postman:validate | PASS231.6KB JSON |
| root | check:workflow /check:parity /git diff --check | PASS |

Raw logs under /private/tmp. API/shared gate logs and web/scoped confirmation refer to current production bytes; one test-only date assertion and retained-cache regression added after earlier frontend/shared runs, then rerun their relevant scoped suites. API full suite/Purchase migration not rerun in this Recipes-only batch: previously reported failures remain outside user-authorized remediation scope. No all-branch-green claim.

Security/backend/frontend quality re-reviewed INLINE. S3 mitigated via gzip-base64, full snapshot still stored; no global session quota. Old raw snapshots remain readable; API/worker must roll out together because old workers cannot decode new encoding. No deployment performed. N3 ordinal keys are safe for duplicate stateless detail rows; N4 approved namespaced URL-only schema is retained. No browser UIT, DB provisioning/env override, Purchase edit or user spec overwrite. Security gate is repeated after committing so renamed evidence is evaluated through main..HEAD.

## DeepSeek committed gate closure

Remediation and current shared-contract commit: `44c68d11aab2244e1c2b04a04cd6d62f02268b63`. Commit hooks passed strict parity, affected-package checks/builds and Conventional Commit. Post-commit root workflow/parity/security/diff checks all exit0; security-quality PASS85 changed files/2 scopes includes renamed frontend evidence. Only preexisting user spec modifications remain unstaged. This evidence follow-up changes no tested source bytes.

## Full local CI remediation — 2026-10-01

User expanded scope after PR58 failed CI with30 Purchase HTTP tests. Earlier Purchase failures and migration guard limitations are historical and superseded by this section. Tests ran outside the sandbox with the existing `apps/api/.env.test`; no database provisioned or connection variables overridden. Test-only changes freeze September fixture dates before minting tokens, restore time after the suite, select the precise amendment audit, and permit the exact existing local test database in isolated-schema Purchase migration tests. Production PO validation is unchanged.

| CWD | Fresh CI command | Exit / result |
| --- | --- | --- |
| root | `bun install --frozen-lockfile` | 0; no dependency changes |
| apps/api | `bun run test:setup` | 0; Prisma generated,71 migrations found,none pending on flamboyan_test |
| apps/api | `bun test --serial src/test/purchase/po/po.routes.test.ts` | 0;59 pass,158 assertions |
| apps/api | `bun run test` | 0;2344 pass,0 fail,5200 assertions,176 files |
| apps/api | `bun run test:migration` | 0;79 pass,3 existing skips,0 fail,229 assertions,6 files |
| root | `bunx turbo run gate --force` | 0;4 successful tasks,0 cached; API21 architecture tests,shared333 tests/878 assertions,web9 architecture tests and766 logic tests; conventions/typechecks pass |
| apps/web | `bun run test:ui` | 0;667 pass,99 files |
| root | `bun run check:workflow` | 0;0 errors |
| root | `bun run test:scripts` | 0;75 pass,96 assertions |
| root | `bun run typecheck:scripts` | 0 |
| root | `bun scripts/check-parity.ts --strict` | 0;0 errors,0 warnings |
| root | `bun run check:security` | 0;PASS,87 changed files,2 scopes |
| root | `git diff --check` | 0 |

Raw logs: `/tmp/erp-po-routes.log`, `/tmp/erp-ci-backend.log`, `/tmp/erp-ci-migration.log`, `/tmp/erp-ci-setup.log`, `/tmp/erp-ci-install.log`, `/tmp/erp-ci-gate-fresh.log`, `/tmp/erp-ci-ui.log`, `/tmp/erp-ci-security.log`. Root tooling output inspected directly. Migration cleanup verified the isolated query-plan schema was absent after rollback. Three pre-existing skipped tests cover retired open-lines/open-by-rm queries; they were not newly skipped to obtain a pass. Browser UIT remains deferred; remote CI is tracked separately from these local results.

### Remote-run follow-up: concurrency test rejection handling

Commit `7c7093c9` passed local CI and GitHub SOP/security/UI/migration jobs. GitHub run `36835471209` exposed one remaining timing-sensitive Forecast test failure (2343 pass/1 fail); all30 Purchase failures were resolved. The Forecast lock helper attached only `finally` before awaiting COMMIT, leaving its rejected promise temporarily unhandled when the blocked operation rejected before the holder query completed. Both lock helpers now observe success/rejection immediately, then rethrow the captured error after releasing the lock so the original `.rejects` assertion remains intact. No production logic changed.

Fresh follow-up verification: `bun test --serial src/test/forecast/forecast.service.test.ts`119 pass/420 assertions; `bun run test`2344 pass/0 fail/5200 assertions; `bunx turbo run gate --force`4 successful/0 cached. All exit0, outside sandbox. Logs: `/tmp/erp-ci-forecast.log`, `/tmp/erp-ci-backend-final.log`, `/tmp/erp-ci-gate-final.log`; remote failure log `/tmp/erp-ci-remote-backend.log`. GitHub rerun must be checked after pushing this follow-up.
