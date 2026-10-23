# FG Builder continuation verification — 2026-10-03

Content under verification: `feature/master-fg-full`, `e4d43f70` plus the
continuation diff fixing Next's native click behavior and its regression test.
Execution mode: FULL EXECUTION; executor: Inline. User authorized verification
and plan reconciliation, then explicitly allowed the existing seeder account.
User later requested the updated committed seeder dataset; the guarded dev
seed completed successfully on `erp_v1`. That reply supplied the dataset;
the subsequent `continue` authorized the remaining acceptance work in an
owned isolated environment, documented below.
Required skills: webapp-testing, frontend-testing, backend-testing,
module-documentation, verification-before-completion.

## Prepared live browser matrix

Environment: temporary ERP web `http://localhost:3101` and API `:3100`, dev database
`erp_v1`. Actor: existing Developer seeder account, with its real permissions.
The initial browser run did not seed/reset dev data. The later user-requested
latest seed refreshed managed data and accounts. Authentication may create a
normal session. All application requests are read-only; block any application
mutation. Product values are unsaved form fixtures `UIT-UNSAVED-20261003` and
`Unsaved browser verification`; use only existing size/unit/group options.
No credentials, tokens, cookies or response bodies enter evidence.

| Case | Actions and assertions | Viewports / state | Status |
| --- | --- | --- | --- |
| AUTH | Login via frontend; login HTTP 200, redirect, authenticated `/me` HTTP 200 | Desktop | PASS |
| LIST | Visit `/inventory/fg`; FG API HTTP 200 and create action visible | Desktop | PASS |
| PRODUCT | Direct builder URL; empty Next stays on Product with validation messages; fill unsaved product and existing size | Desktop/mobile, light/dark | PASS |
| GROUP | Real group request; choose seeded group, Mirror/source → Independent clears source; Review and Back preserve assignment | Desktop/mobile, light/dark | PASS after updated dev seed; initial empty-state run is separate evidence |
| REVIEW | Advance without saving; Save visible; navigate back | Desktop/mobile, light/dark | PASS |
| PAIR | Enable paired RM; existing UOM; Recipe quantity defaults to 1 and accepts 2 | Desktop/mobile, light/dark | PASS |
| GEOMETRY | No document overflow; footer inside viewport at bottom; touch controls fit | 1440x1000 / 390x844, light/dark | PASS |
| SANITY | Capture screenshots, URL, page/console errors and API method/path/status; no application mutation | One browser/server lifecycle per prepared run | PASS — final seeded run: 34 API responses; 0 console/page errors; 0 application mutation attempts |

Readiness uses visible headings, controls and active-step indicators with
bounded 20-second waits. Stop on failure, save screenshot/URL/errors/status,
diagnose before rerunning affected cases. Close only this automation's browser;
retain evidence screenshots outside Git. Close only the temporary ERP servers
started for this run; other servers already running remain running.
Ports 3000/3001 were in use by another local process and are excluded.
Temporary process settings use API_URL/VITE_API_URL port 3100 and CORS port
3101; stored env files remain unchanged. The initial wrong-server run is
discarded and is not ERP verification evidence.
Final consolidated toolbar additional UIT remains skipped per the prior user
decision; LIST proves authenticated access, not toolbar visual acceptance.

## Separate acceptance work

### Prepared mutation matrix — continuation authorized

The user's subsequent `continue` authorizes the remaining Save/persistence and
issuance acceptance. Use a new owned database `erp_fg_e2e_20261003_1917`, seeded
by the unchanged latest repository seeder, and a dedicated ephemeral Redis
server on port 6387. Never point this run at dev or the destructive test preload.
Developer actor uses the seeder login; restricted actor uses the seeded purchasing
account with `is_system=false` and no FG-write permission. New records use
`UIT-LIVE-20261003-*`; all writes and cleanup stay inside this environment.

| Case | Preconditions, actions and assertions | Viewport/state | Cleanup |
| --- | --- | --- | --- |
| SAVE-GROUP | Existing seeded size/group; create plain FG with Independent membership, explicit Save yields 201 and index redirect; reload/search renders FG; API detail preserves group | Desktop/light | Owned DB only |
| SAVE-PAIR-NEW | Create FG + paired RM, quantity 1, inline local supplier; explicit Save 201; response gives paired/supplier slugs; persisted recipe/barcode/unit/preferred supplier checked | Mobile/dark | Owned DB only |
| SAVE-PAIR-EXISTING | Create paired FG with quantity 2 and existing seeded supplier; Save 201, reload renders FG, DB confirms quantity | Desktop/dark | Owned DB only |
| SAVE-MIRROR | Seeded group/source; plain FG Mirror membership; Save 201, API/DB preserve source | Mobile/light | Owned DB only |
| DUPLICATE | Reuse first FG code; Save returns 400, jumps to Product with field error; no redirect, DB count stays one | Desktop/light | Owned DB only |
| ISSUANCE-FORECAST | Each new paired FG gets January 2026 issuance 50 via authenticated PUT with seeded channel; targeted February forecast POST 202, worker completes; GET history has January 50/100 and persisted February forecast exists | API + DB; actual frontend-origin session | Owned DB/Redis only |
| RESTRICTED | Seeded purchasing user; builder access denied/no Save; direct builder POST 403 | Desktop | Owned DB only |

Script records sanitized method/path/status, screenshots, URL and page/console
errors; tokens remain memory-only. Expected duplicate 400 and denied 403 are
separate from unexpected errors. Bounded waits: UI 20s, worker 60s. Stop and
capture failure state before diagnosis; reuse healthy servers/browser. Check
document overflow and footer bounds on all successful Save cases. Stop only
owned ERP/Redis processes, then drop only the owned DB after evidence capture.

Fixture prerequisites confirmed during the run: forecast requires a preferred
supplier with a positive lead time. The first inline supplier omitted it, so
the worker correctly rejected that forecast. Only the owned PAIR1 fixture is
completed with lead time 30; PAIR2 supplies 30 through the wizard. One actual
month yields the existing engine's cold-start forecast 0. To verify a nonzero
persisted forecast, also write December 2025 issuance 50 before the January
2026 issuance 50, then run February. This does not alter production formulas
or claim that a single January issuance alone forecasts 50.

Final ordered rerun uses the same seeded environment and fresh
`UIT-LIVE2-20261003-*` records, with lead time 30 supplied through the wizard
for both supplier cases and December/January issuance preconditions explicit.
Partial runs remain separate evidence; final matrix must complete in one run.
Existing supplier selector matches its accessible label including the required
asterisk. No production change was needed for these fixture/script corrections.

### Discovered navigation defect

**REQUIRED SKILL:** systematic-debugging, frontend-testing,
frontend-type-safety, frontend-code-review, frontend-security-review,
verification-before-completion.

**Verification:** the prepared live browser matrix blocks and counts every
application mutation. RED: advancing Forecast → Review attempted one
`POST /api/app/inventory/fg/builder` per viewport/theme without clicking Save.
The request guard blocked all four attempts; no product was persisted.
The navigation button changes from Next (`type=button`) to Save
(`type=submit`) while React processes the same click. Cancel Next's native
default synchronously before awaiting field validation so this navigation
cannot submit the form. GREEN requires the full matrix with zero application
mutation attempts, plus existing frontend suites/check/build and focused review.
Owner: Inline; files: `apps/web/src/features/inventory/fg/builder/components/index.tsx`
and `apps/web/src/test/inventory/fg/builder/builder-wizard.test.tsx`.
Durable regression RED: temporarily reverting only the fix produced
`1 failed / 2 passed` with `expected true to be false`; restoring it produced
`3 passed`, exit 0. Browser GREEN: all four viewport/theme runs passed the
available read-only cases with zero mutation attempts/errors. The initial group
selection was blocked by empty dev groups; the later user-requested seed
supplied 27 groups and the selection/Mirror/source/Independent/Review/Back
cases passed at all four viewport/theme combinations. This remains read-only
authenticated verification, not full creation/persistence or issuance-to-forecast acceptance.

Authenticated create/persistence, duplicate submission, new inline supplier,
restricted-user UI and issuance 50 → RM forecast are covered by the later
isolated live run below, separately from the read-only matrix and backend tests.

### Final isolated live results

Latest repository seed completed unchanged on `erp_fg_e2e_20261003_1917`.
Final ordered core run: exit 0, 85 sanitized API responses, zero unexpected
console/page errors. Four explicit Save requests returned 201; each redirected
to the FG index and remained visible after reload/search. Independent and
Mirror membership returned from the live API; direct DB evidence confirmed
the Mirror source, grouping and paired RM invariants. Inline supplier creation
and existing supplier selection both persisted, including preferred supplier
and lead time 30. Duplicate returned 400, routed to Product with a field error;
DB count stayed one. Unauthorized builder POST returned 403 and persisted no FG.

For each paired FG, December 2025 and January 2026 issuance are 50 per month.
Quantity 1 produces January RM history/BOM demand 50; quantity 2 produces 100.
Targeted February jobs returned 202 and completed using the production RM
forecast worker. API history and database records agree: February
`base_forecast` / `final_forecast` are 50/50 and 100/100. Both RMs are eligible.
This proves issuance-derived demand and forecast participation with the stated
two-month history; single-month cold-start behavior remains 0 as explained above.

The core restricted-user screenshot was taken during hydration, so it alone
does not prove the final UI. A focused follow-up waited for the seeded
non-system purchasing actor's builder URL to redirect to `/`, then asserted
the rendered Dashboard and absence of Builder/Save. Exit 0, six API responses,
zero errors; authenticated builder POST again returned 403. No fixture writes
were needed for that follow-up. Conditional FG-writer UI permutations and
additional recipe combinations remain covered by automated tests, not this
specific browser matrix.

Partial script runs stopped on response-shape/accessible-label assumptions
and the fixture prerequisites described above; they are not counted as a full
pass. Final core evidence: `/private/tmp/fg-e2e-evidence-final-20261003/`;
restricted rendered-result evidence:
`/private/tmp/fg-e2e-restricted-final-20261003/`. Database evidence is
`db-result.json`; request metadata contains no token/cookie/password values.
Only owned ERP API/web/forecast-worker/Redis processes were stopped; the owned
DB was dropped and temporary environment credentials removed. No application
data in dev was changed by this mutation verification.

### Remote CI before authorized delivery

Read-only GitHub inspection confirms [PR #59](https://github.com/mandalikaitdeveloper/erp-flamboyan/pull/59)
is open/draft, base `main`, remote head `e4d43f70e380a8c7d00be38f5d614ffe57770ca9`.
At that inspection, continuation fixes/reports were uncommitted and absent
from that remote head. [SOP Gate run 37102754018](https://github.com/mandalikaitdeveloper/erp-flamboyan/actions/runs/37102754018)
failed all five jobs at dependency installation; test/security/migration gates
were skipped. The exact Bun 1.3.14 failure is
`error: lockfile had changes, but lockfile is frozen`.

Read-only comparison finds package manifests, lockfile and workflow unchanged
between `origin/main` and this remote head. Web manifest trusts `esbuild` and
`lightningcss`, while the lock records only `lightningcss`; dependency workspace
specs match. At that point the mismatch was a finding, not a reproduced root
cause. The subsequently authorized reproduction and fix below confirm it.
Local acceptance success does not establish remote CI or merge readiness.

### Confirmed frozen-install fix

Official Bun 1.3.14 was downloaded into `/private/tmp`, leaving global Bun
unchanged. A clean `git archive` snapshot without ignored env files reproduced
the CI error: `bun install --frozen-lockfile --ignore-scripts`, exit 1. Adding
only `esbuild` to the existing lock's `trustedDependencies` changed the same
command to exit 0 (1544 packages installed). The workspace then passed the full
`bun install --frozen-lockfile` with lifecycle scripts enabled, exit 0.
Only one lock line changed; package manifests and dependency versions did not.
Frozen-install enforcement remains enabled. Logs:
`fg-ci-frozen-red.log`, `fg-ci-hypothesis.log`, `fg-frozen-root-green.log` in
`/private/tmp`. This establishes the root cause and local fix; delivery CI must
still be inspected on the newly pushed commit.

## Fresh quality gates

Historical plan PASS examples are not current evidence. Backend tests use
`flamboyan_test` / Redis DB 1, separate from dev `erp_v1` / Redis DB 0.

| Check | Fresh result |
| --- | --- |
| Shared gate | 359 tests PASS; conventions/typecheck PASS |
| API conventions / architecture | 0 issues / 21 PASS in root forced gate |
| API typecheck | PASS with `NODE_OPTIONS=--max-old-space-size=4096`; default 2 GB run failed with SIGABRT/OOM |
| API build | PASS, fresh forced root build |
| API full regression | Final guarded 120s run: 2411 PASS / 0 FAIL, 5385 assertions, 181 files, exit 0. Earlier 60s run had one architecture timeout; next run had one PO activity-ordering failure; deterministic test ordering corrected |
| Web initial logic / UI | 790 PASS / 686 PASS before new regression |
| Web final gate / UI / build | PASS: conventions 0 issues; architecture 9 tests; typecheck; logic 790 tests; UI 687 tests; build exit 0 |
| Workflow / strict parity / security | Final continuation checks: 0 errors / 0 errors / PASS; `git diff --check` exit 0 |
| Postman | JSON valid; Postman CLI unavailable, no collection run claimed |

Local Bun is 1.3.10 while packageManager declares 1.3.14. The canonical API
test script fails because `--path-ignore-patterns` is interpreted as a filter
by this local version. A temporary guarded runner enumerates the same source
and script test files, excludes migration tests, and forwards the loaded test
environment explicitly. Assertion expectations and production test configuration
are unchanged; one test query gained a deterministic activity-order tie-breaker.
Logs and screenshots: `/private/tmp/fg-live-evidence-20261003/` and named
`/private/tmp/fg-*.log`; evidence contains no credential or token values.

## Environment incident

The first `bun --env-file=.env.test x prisma migrate deploy` invocation loaded
dev env again in its child despite the separate parent target check. It applied
nine existing pending migrations to `erp_v1`; this was unintended and reported
to the user. No automatic rollback/reset/seed was attempted. The subsequent
single-process runner guards the database pathname and Redis DB and passes
the exact environment to Prisma explicitly; its log confirms
`flamboyan_test`, where the same nine migrations then applied successfully.
This incident is separate from application acceptance and cannot be hidden
behind a passing test result.

## Updated dataset seed

The user requested the updated committed seeder, not fabricated groups.
The dev seed used a single-process guard for `erp_v1` / Redis DB 0 and imported
the existing `apps/api/prisma/seed.ts` unchanged. Exit 0, `Seed complete`:
27 Forecast Groups, 167 recipes / 1066 recipe items, 3051 FG stock rows,
3274 RM stock rows and 6323 FG issuance rows. Counts are seeder processed-row
counts, not claims that every row was newly inserted. It updates managed
master/account/group data and replaces BOM for the seeded FG codes; this run
was announced before execution. Stored env files were not changed.

## Remaining work

### Authorized CI fix and delivery

User explicitly requested fixing items 1 and 2: resolve frozen dependency
installation, then commit/push the continuation and inspect PR CI. Execution
mode remains FULL EXECUTION on `feature/master-fg-full`, targeting `main`.

**REQUIRED SKILLS:** systematic-debugging, verification-before-completion,
requesting-code-review, finishing-a-development-branch.

**Verification:** reproduce the exact frozen-lockfile error with official Bun
1.3.14 in a clean tracked-file snapshot without ignored env files; test one
minimal lock-metadata hypothesis; inspect any resulting lock diff; confirm
frozen installation and appropriate local gates; obtain whole-branch BE/FE
integration/security reviews; keep Git hooks enabled; commit/push only the
authorized files; inspect CI for the newly pushed SHA and diagnose failures.
Root owns lock/docs/Git. Independent reviewers inspect disjoint BE/shared and
FE scopes read-only. No schema, contract, database or product-rule change is
planned for this CI repair.

### Whole-branch review remediation

**REQUIRED SKILLS:** frontend-testing, frontend-type-safety,
frontend-code-review, frontend-security-review, verification-before-completion.

**Verification:** source review found that duplicate/empty recipe array
validation stops Next but displays no explanation. Show the canonical array
error (both RHF direct message and field-array root message) in StepRecipe;
add a focused meaningful regression for duplicate material validation and
verify RED/GREEN plus frontend gates/UI/build. Pairing-only Review also hides
manual recipe rows because it uses the UI toggle rather than actual items;
render those rows and the actual FG unit, with meaningful regression coverage.
No shared contract or backend behavior change. Frontend reviewer owns
StepRecipe, StepReview and their focused tests only; root owns documentation
and delivery. Re-review the affected diff before push.

Focused real RHF/shared-resolver RED: four failed / one passed. Minimal fixes
yielded five passed; related wizard/permission run yielded 14 passed / zero
failed. Independent frontend code/security re-review closed both P2 findings.
Independent whole-range backend review found no blocking finding. The queue
outage follow-up and review scope are recorded in
[`fg-continuation-security-evidence.md`](../superpowers/reviews/2026-10-03-fg-continuation-security-evidence.md).

**Prepared read-only browser remediation matrix:** Developer seeder actor,
dev `erp_v1` / Redis DB0; API3100/web3101 with stored env unchanged. At desktop
1440x1000/light and mobile390x844/dark, fill an unsaved paired FG using existing
size/UOM; add the same existing seeded RM twice; Next must stay on Recipe and
render duplicate-array alert. Remove the second row, set quantity3, advance
through Materials/Forecast to Review with `has_recipe=false`; actual manual
recipe row and quantity must be visible, paired label must use selected UOM.
Check overflow/footer, screenshots and zero page/console errors. Block every
application mutation; never click Save. Close only this browser/server lifecycle.

Browser GREEN: desktop/light and mobile/dark cases passed, 17 API responses,
zero page/console errors and zero application mutations. Evidence:
`/private/tmp/fg-remediation-browser-20261003/`. Partial setup runs exposed a
temporary PORT collision and uppercase unit-label versus slug assertion;
only temporary server/script settings were corrected. Stored env and app data
were unchanged. Both temporary ERP servers and the browser were closed.

Post-fix Bun 1.3.14 canonical API regression: 2411 passed / zero failed,
5385 assertions, 181 files, exit 0. The guarded runner invokes the unchanged
package test script with a 120s timeout; no old-version file-enumeration
workaround is needed. Root tooling: 75 passed, zero failed; typecheck exit 0.
An initial concurrent run timed out in frontend architecture (30s). The final
forced serial gate passed all four tasks without cache: backend/shared/web
typecheck and conventions, API architecture 21/21, frontend architecture 9/9,
shared 359/359 and frontend logic 790/790. API build and web build passed.
The candidate-card error lookup failed in both complete UI runs (691/692),
including the two-worker run, while the isolated file passed 5/5. The test
now waits for the actual query error and batched observer notification inside
React act, uses a stable per-test QueryClient, and clears it after unmount.
It also clicks retry and verifies the successful empty response and exactly
two requests. Focused 5/5 passes; final complete UI passes 692/692 in 104 files,
exit 0, with two workers (312.53s). The latest frontend typecheck also exits 0.
No lookup timeout or production behavior was changed.

### Verification-only PO test stabilization

**REQUIRED SKILL:** backend-testing, backend-type-safety,
systematic-debugging, verification-before-completion.

**Verification:** full suite RED reported the unpay activity assertion selecting
a CREATE record despite the expected activity count increasing by one. The test
uses a frozen Bun clock, but PostgreSQL supplies `created_at` via its own
`now()` default. The earlier claim that Bun freezes DB timestamps was incorrect.
Ordering only by `created_at` leaves any timestamp ties undefined; the isolated
routes suite passed 59/59,
confirming the inconsistent ordering. Add `id ASC` after `created_at ASC` in
that single test query, keeping its count, response and UPDATE-description
assertions intact. No PO production behavior changes. Rerun the full suite.
Owner: Inline; file: `apps/api/src/test/purchase/po/po.routes.test.ts`.
Final full-suite GREEN: 2411 PASS / 0 FAIL. Focused backend test review found no
blocking issue; auto-increment activity ID provides a deterministic tie-breaker.

- [x] Reconcile stale spec/backend-only execution context and misleading final PASS example.
- [x] Verify authenticated read-only Builder on desktop/mobile light/dark.
- [x] Reproduce and fix implicit submit on Next; durable RED/GREEN regression.
- [x] Finish backend full regression after deterministic activity-ordering correction; final doc/workflow/security checks.
- [x] Focused continuation FE security/code review: no blocking findings; does not certify the entire original branch.
- [x] Apply user-requested latest dev seed; verify live group selection with real seeded data.
- [x] Complete authenticated Save/grouping/persistence, duplicate and restricted-user acceptance in the authorized isolated environment; cleanup complete.
- [x] Verify issuance 50 → paired RM demand 50/100 and persisted forecast outcome with explicit history/supplier prerequisites.
- [x] Inspect current PR/CI: PR #59 draft; all remote jobs blocked by frozen-lockfile installation failure.
- [x] Resolve/reverify the base-branch frozen-install failure with Bun 1.3.14; frozen enforcement preserved.
- [x] Close whole-branch review findings with focused RED/GREEN and live read-only browser proof.
- Delivery: user authorized commit/push to the existing PR #59; current remote CI result must be read from the pushed SHA before merge sign-off.

Final toolbar additional UIT remains explicitly skipped. Migration-contract
suite, K6 and TestSprite are not run in this documentation/verification scope.

Focused review evidence:
[`fg-builder-continuation-review.md`](../superpowers/reviews/2026-10-03-fg-builder-continuation-review.md).
Temporary ERP servers were stopped after verification. Servers that were already
running were not stopped. Automation's browser profiles were closed and
cleaned by Playwright; screenshots remain available outside Git.
