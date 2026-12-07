# CODE branch review — QC sampling standard — round 1

- PR #753 · Reviewed commit `cfc484eab` · Merge base `4703c34763332eb0dc16feb7623e21702718c238`.
- Reviewer: Codex CLI, `gpt-6-luna`, medium effort. Each process used `codex exec -s read-only ... </dev/null`.
- Scope: 128 files in 66 slices. Each slice has at most two files.
- Verdict: **APPROVED after dispositions**. Two low findings remain. No high or medium finding remains open.

The slices cover every changed file under `apps/` and `packages/`.
They also cover the module docs, relevant PRD and plan records, and both security evidence files.
Historical lesson files and earlier review transcripts are supporting records outside the CODE slices.
The QA runner read each reply as its process completed. The reviewers ran no tests or gates.

## Integration checks

| Area | Evidence |
|---|---|
| Access and data scope | The API checks grants and PO category. The Standard page guard and scope watcher retire mounted readers and cached data after revocation. Slices 01, 04, 12, 25, 26, and 41. |
| Input and resource bounds | The shared schemas bound ranges and cells. The routes cap JSON before validation. Batched lookups avoid per-row queries. Slices 01, 07, 08, 12, 16, 60, and 61. |
| Integrity and replay | The decision derives the plan on the server under its transaction. Review covered version immutability, row locks, replay, and stale plan digests. Slices 01–03, 09, 10, 16, and 20. |
| Contract and data exposure | Shared schemas define plan snapshots and input keys. Standard writes omit request bodies from logs. The UI renders plan and recovery state as text. Slices 07, 28, 29, 59, and 60. |
| Security evidence | The T36 scan passed at `cfc484eab` on the recorded merge base. Both integration notes match 206 files and two scopes. Slice 58 and the QA reconciliation. |

QA used the passing integration baseline from `488e3f203`. The two commits after it update QA records and security evidence.
The `apps/` and `packages/` diff remained empty. QA reran strict parity and the security scan.
The QA report keeps visual browser checks outside this run.

## Dispositions

| Slice finding | QA disposition | Evidence |
|---|---|---|
| 13-F1 | Rejected | The pinned tree contains `apps/api/src/test/golden/sampling-plan.json`. Slice 14 reviews the fixture. The architecture gate and cases G1–G18 passed. |
| 19-F1 | Rejected | `sampling-standard.fixture.ts:31` omits the initial value from `reduce`. The first chunk is the accumulator, so the first callback index is 1. The API suite exercised the tagged SQL. |
| 19-F2 | Rejected | The PL/pgSQL integer `FOR` loop creates its own integer counter. T11.20 and T13.11 both invoke `commitLargestPageFixture`, which uses this loop. Both passed. |
| 27-F1 | Rejected | The installed TanStack Query 5.104.0 declares `QueryClient.query` in `query-core/src/queryClient.ts:563`. FD05 names that method. Web typecheck and the T40.4 test passed. |
| 31-F1 | Outside this change | The branch change scopes the Incoming detail factory. The existing list factory is unchanged. The list key, GET, and response projection match the base. T40 scopes the detail and handover consumers. This slice shows no new list exposure. |
| 37-S06 | Rejected | The approved `ui.md` range action leaves an empty `Sampai` on the first part. The operator supplies the boundary before saving. T22.2 and T22.7 assert this behavior. |
| 52-T52-01 | Rejected | The installed TanStack Query 5.104.0 implements the method. The five T19.2 query tests passed in the QA web logic run. |
| 61-S06 | Confirmed low (Q17, ARC / BE) | The DELETE query schema strips extra keys. It still requires a valid version and idempotency key. The route passes only the parsed DTO to the service. |
| 64-L01 | Confirmed low (Q16, ARC) | Plan N6 and the README's historical Ready assumptions still say the seed writes no event. T43, the data rules, and T43.2 establish two events. The earlier wording can mislead a reader. |
| 65-F65-1 | Rejected | The intake mini-plan records the initial `idea` hand-off. T28 advances the same PRD row to `qa` with `Next: QA`. The row links to the execution plan at a path that exists in the reviewed tree. |

## Slice replies

<details>
<summary>Slice 01</summary>

Targets: `apps/api/src/modules/application/qc/incoming/incoming.service.ts`.

**Verdict: APPROVED**

**Summary:** No evidenced integration regressions found in the changed service.

**Findings:** None.

**Coverage:** Reviewed the complete `01.diff` in 150-line chunks and inspected unchanged projection and decision transaction context in `incoming.service.ts`. Checked plan sourcing, decision locking and writes, replay hashing, category access, and detail query shape.

**Limitations:** Review was limited to the requested target file; cross-file contracts and helpers were not independently verified. No tests were run.

</details>

<details>
<summary>Slice 02</summary>

Targets: `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts`.

**Verdict: APPROVED**

**Summary:** I reviewed the complete saved patch. I found no evidenced defects in the target service file.

**Findings:** None.

**Coverage:** `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts` — reviewed the full 390-line patch in three chunks and inspected the unchanged target source.

**Limitations:** Access grants, PO-category scoping, and other cross-file behavior cannot be confirmed from this service file alone. I did not inspect other files, run tests, or use git or subprocesses.

</details>

<details>
<summary>Slice 03</summary>

Targets: `apps/api/prisma/migrations/20261206125745_qc_sampling_standard/migration.sql`, `apps/api/prisma/migrations/20261206174748_qc_sampling_plan_published_standard/migration.sql`.

Verdict: APPROVED

Summary: Reviewed the complete 478-line saved patch for the two target migrations. I found no evidenced high or medium defects in the schema constraints, draft and published version guards, matrix freeze behavior, plan freeze behavior, or published-standard insert guard.

Findings: None.

Coverage: Both requested migration files, including all added SQL. Focused on data integrity, atomicity and lock behavior, replay-related constraints, and limits expressed by the database schema. I did not run tests or commands beyond read-only file viewing.

Limitations: The specified workspace did not contain the target files, so I used the corresponding files in the provided ERP-FLAMBOYAN checkout for line-level inspection. The review did not cover API authorization, request validation, resolution logic, or query bounds because those implementations are outside this slice.

</details>

<details>
<summary>Slice 04</summary>

Targets: `apps/web/src/features/qc/sampling-standard/sampling-standard-scope.ts`, `apps/web/src/features/qc/sampling-standard/require-sampling-standard-read.ts`.

Verdict: APPROVED

Summary: No evidenced integration defect in the reviewed slice.

Findings: None.

Coverage: Read the complete `04.diff` in one 150-line chunk. Reviewed both target files and the referenced auth-scope and query-key definitions for permission changes and cache invalidation behavior. Did not run tests or commands.

Limitations: This slice review does not assess enforcement outside these two files.

</details>

<details>
<summary>Slice 05</summary>

Targets: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `apps/api/prisma/schema.prisma`.

Verdict: **APPROVED**

Summary: No evidenced integration regressions found in the two target files.

Findings: None.

Coverage: Read `05.diff` in 150-line chunks; reviewed the Postman collection additions and Prisma schema changes, including the standard, range, cell, decision-plan, and event models.

Limitations: Read-only review; no tests or other checks were run.

</details>

<details>
<summary>Slice 06</summary>

Targets: `apps/api/prisma/seed-data/qc-sampling-standard.ts`, `apps/api/prisma/seed.ts`.

Verdict: APPROVED

Summary: The two changed seed files are consistent with the stated deployment opt-in and no-overwrite behavior. I found no evidenced integration regression in this slice.

Findings: None.

Coverage: Read the complete `06.diff` in 150-line chunks and inspected the target `seed.ts` source context. Reviewed the changed seed header, environment gate, helper invocation, and placement in the seed flow.

Limitations: The behavior inside `publishFirstSamplingStandard` is outside this slice’s target files and was not reviewed here.

</details>

<details>
<summary>Slice 07</summary>

Targets: `apps/api/src/app.ts`, `apps/api/src/modules/application/qc/incoming/incoming.route.ts`.

Verdict: **APPROVED**

Summary: The full patch for both target files is readable. The changes add request-body log omission for QC sampling standards and a 2 MiB body limit to incoming write routes. I found no evidenced integration regression in this slice.

Findings: None.

Coverage: Reviewed all of `07.diff` in 150-line chunks and checked the corresponding source in `app.ts` and `incoming.route.ts`. Considered request-log exposure, route body limits, and middleware placement relative to permission checks and validation. No tests or subprocesses were run.

Limitations: This review covers only the two specified files; it does not verify behavior defined in other files.

</details>

<details>
<summary>Slice 08</summary>

Targets: `apps/api/src/modules/application/qc/internal/lot-unit.shared.ts`, `apps/api/src/modules/application/qc/internal/qc.shared.ts`.

**Verdict: APPROVED**

**Summary:** No evidenced defect found in this slice.

**Findings:** None.

**Coverage:** Read the full `08.diff` and inspected the unchanged [qc.shared.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/qa-qc-sampling/apps/api/src/modules/application/qc/internal/qc.shared.ts) in chunks. Reviewed the new lot-unit lookup, the sampling-plan conflict error, and the existing shared query and idempotency helpers.

**Limitations:** I did not inspect callers or schemas, so caller-side lot ID bounds and the underlying relationship constraints could not be independently confirmed. I did not run tests or other commands.

</details>

<details>
<summary>Slice 09</summary>

Targets: `apps/api/src/modules/application/qc/internal/sampling-plan.calc.utils.ts`, `apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts`.

Verdict: APPROVED

Summary: The patch implements the two target files consistently with the stated sampling-plan and seed requirements. I found no evidenced integration regression in this slice.

Findings: None.

Coverage: Read all of `09.diff` in 150-line chunks and inspected both unchanged target files. Reviewed quantity parsing, plan-key construction, range selection, full-inspection behavior, and the seed transaction’s table lock, version check, matrix insertion, publish transition, and audit events.

Limitations: This slice does not expose the service callers, database guard definitions, or shared contract definitions needed to independently confirm their access checks, transactional integration, and stored-plan behavior. I did not inspect those files or run tests.

</details>

<details>
<summary>Slice 10</summary>

Targets: `apps/api/src/modules/application/qc/internal/sampling-standard.shared.ts`, `apps/api/src/modules/application/qc/internal/sampling-template.shared.ts`.

Verdict: **APPROVED**

Summary: Reviewed the full saved patch in 150-line chunks and confirmed the corresponding integrated source. I found no evidenced defects in these two shared files.

Findings: None.

Coverage: `sampling-standard.shared.ts` and `sampling-template.shared.ts`; reviewed matrix insertion, active-version selection, stored-plan mapping, response and event serialization, and template structure.

Limitations: Access control, transaction locks, idempotency behavior, request validation, and query-cache scoping depend on callers or definitions outside this slice and were not confirmed here. No tests or other commands were run.

</details>

<details>
<summary>Slice 11</summary>

Targets: `apps/api/src/modules/application/qc/qc.route.ts`, `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.controller.ts`.

Verdict: **APPROVED**

Summary: The patch wires the sampling-standard route into the QC router and adds handlers that delegate reads and writes to the service. The handlers use validated inputs, pass the authenticated user to write operations, and skip duplicate activity logs on replay.

Findings: None.

Coverage: Read the complete 90-line patch in one chunk and inspected both target files in the source tree. Reviewed route registration, handler inputs, service calls, response codes, activity logging, and replay handling.

Limitations: Service and route definitions were outside this slice, so their permission, validation, and transaction behavior could not be independently confirmed here.

</details>

<details>
<summary>Slice 12</summary>

Targets: `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.route.ts`, `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.schema.ts`.

Verdict: APPROVED

Summary: No evidenced defects found in the patch.

Findings: None.

Coverage: Read the complete `12.diff` in 150-line chunks. Reviewed route permissions, validation middleware order, body limits, and the shared schema re-export in both target files.

Limitations: Controller behavior, permission constant definitions, and the shared schema definitions are outside the requested files, so I could not independently verify their data-scope, contract, or write semantics.

</details>

<details>
<summary>Slice 13</summary>

Targets: `apps/api/src/test/arch/golden-fixtures.arch.test.ts`, `apps/api/src/test/golden/sampling-plan.golden.test.ts`.

Verdict: **REVISE**

Summary: The patch adds a golden test and makes the architecture check require its fixture JSON, but the saved patch contains no `sampling-plan.json` addition. Both changed files depend on that fixture, so the patch cannot be reviewed as a self-contained runnable change.

Findings:

- **F1 — Medium — H06 shared contract / test integration** — [`sampling-plan.golden.test.ts`](/tmp/qcs-branch-cfc484eab/apps/api/src/test/golden/sampling-plan.golden.test.ts:5). The test imports `./sampling-plan.json`, and [`golden-fixtures.arch.test.ts`](/tmp/qcs-branch-cfc484eab/apps/api/src/test/arch/golden-fixtures.arch.test.ts:267) requires `sampling-plan.json` in the golden directory. The saved patch adds neither file. Include the fixture in the commit so the import resolves and the expected file list matches.

Coverage: Read all 192 lines of `13.diff` in 150-line chunks and inspected the existing architecture test for context. No tests or Git commands were run.

Limitations: The saved patch does not include the fixture definition, so its contents and whether it exists outside this patch could not be assessed.

</details>

<details>
<summary>Slice 14</summary>

Targets: `apps/api/src/test/golden/sampling-plan.json`, `apps/api/src/test/migration/qc-sampling-standard.migration.test.ts`.

Verdict: APPROVED

Summary: The patch adds a hand-authored sampling-plan fixture and a migration test that runs the migration in a scratch schema. I found no evidenced defects in these files.

Findings: None.

Coverage:

- `apps/api/src/test/golden/sampling-plan.json` — reviewed all 18 cases and the fixture metadata.
- `apps/api/src/test/migration/qc-sampling-standard.migration.test.ts` — reviewed the scratch-schema setup, migration execution, assertions, and cleanup.
- Read the complete saved patch in 150-line chunks. No tests or commands were run.

Limitations: I did not inspect other files or independently verify behavior outside this slice.

</details>

<details>
<summary>Slice 15</summary>

Targets: `apps/api/src/test/qc/incoming/incoming.body-limit.test.ts`, `apps/api/src/test/qc/incoming/incoming.routes.test.ts`.

Verdict: APPROVED

Summary: The patch adds coverage for Incoming body limits, plan read and decision permissions, PO category scoping, malformed plan inputs, and Jakarta effective-date selection. I found no confirmed high or medium defects.

Findings: None.

Coverage: Read the full saved patch in 150-line chunks and reviewed both target test files, including relevant existing route-test context and fixtures. No tests or other commands were run.

Limitations: This was a read-only review; runtime behavior was not independently verified.

</details>

<details>
<summary>Slice 16</summary>

Targets: `apps/api/src/test/qc/incoming/incoming.sampling-decision.race.test.ts`, `apps/api/src/test/qc/incoming/incoming.sampling-decision.test.ts`.

Verdict: **APPROVED**

Summary: The patch adds decision-write tests for stored plans, stale and omitted plan digests, idempotent replay, lock races, and query counts. I found no evidenced defect in the two files.

Findings: None.

Coverage: Read the complete patch in 150-line chunks. Reviewed both target files against the requested focus on decision atomicity and locking, replay and conflicts, and request query bounds.

Limitations: These test files do not exercise access grants, PO category scoping, auth-change cache behavior, or unsafe rendering; this review does not establish those behaviors.

</details>

<details>
<summary>Slice 17</summary>

Targets: `apps/api/src/test/qc/incoming/incoming.sampling-plan.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.sampling-plan.test.ts`.

**Verdict: APPROVED**

**Summary:** I found no evidenced defects in the two changed files. The fixtures and assertions cover the requested sampling plan detail behavior, including date-based version selection, plan keys, stored plans, response shape, and query-count bounds.

**Findings:** None.

**Coverage:** Read the complete `17.diff` in 150-line chunks and inspected the unchanged cleanup and seeding helpers used by the targets. Reviewed only `incoming.sampling-plan.fixture.ts` and `incoming.sampling-plan.test.ts`. No tests or commands were run.

**Limitations:** This slice adds fixtures and tests; I did not review the application implementation or independently verify the reported QA rerun.

</details>

<details>
<summary>Slice 18</summary>

Targets: `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/sampling-standard/sampling-plan.calc.test.ts`.

Verdict: APPROVED

Summary: No evidenced defects in this slice.

Findings: None.

Coverage: Read the full patch in 150-line chunks. Reviewed `qc.fixture.ts` and `sampling-plan.calc.test.ts`, plus the unchanged calculation utility and database guard references relevant to the changed lines. No tests or subprocesses were run.

Limitations: No cross-file confirmation was needed for the reviewed changes.

</details>

<details>
<summary>Slice 19</summary>

Targets: `apps/api/src/test/qc/sampling-standard/sampling-standard.database.test.ts`, `apps/api/src/test/qc/sampling-standard/sampling-standard.fixture.ts`.

Verdict: REVISE

Summary: The new database test fixture has two defects that prevent parts of the suite from running.

Findings:

- **F1 — High — H06 shared contract / test reliability** — `apps/api/src/test/qc/sampling-standard/sampling-standard.fixture.ts:24`
  `sql` numbers bind parameters from `$0` because the reducer uses the zero-based `index`. PostgreSQL parameters start at `$1`, so statements with interpolated values fail to parse before the intended constraints or guards are exercised. Start numbering at `index + 1`.

- **F2 — Medium — D09/T09 query execution** — `apps/api/src/test/qc/sampling-standard/sampling-standard.fixture.ts:449`
  The `DO` block loops over `series_number`, but that variable is absent from its `DECLARE` section. `commitPublishedSeries` will fail when called. Declare `series_number int` in the block.

Coverage: Read the complete saved patch in 150-line chunks. Reviewed both target files for fixture SQL construction, transaction probes, and published-series setup. No tests or subprocesses run.

Limitations: None for this slice.

</details>

<details>
<summary>Slice 20</summary>

Targets: `apps/api/src/test/qc/sampling-standard/sampling-standard.idempotency.test.ts`, `apps/api/src/test/qc/sampling-standard/sampling-standard.locks.test.ts`.

Verdict: APPROVED

Summary: The patch adds focused idempotency replay, key-scope, event-row, and database lock tests. I found no evidenced defects in the two changed files.

Findings: None.

Coverage: Read the full `20.diff` in 150-line chunks for both target files, including all 522 lines of `sampling-standard.idempotency.test.ts` and all 315 lines of `sampling-standard.locks.test.ts`. Reviewed the assertions and transaction setup against the stated S11, D03/D12–D14, and T08/T09 scope. No tests or other checks were run, as requested.

Limitations: The patch adds both files, so there is no unchanged content in those target files to inspect. I did not inspect other source files or verify cross-file behavior.

</details>

<details>
<summary>Slice 21</summary>

Targets: `apps/api/src/test/qc/sampling-standard/sampling-standard.publish.test.ts`, `apps/api/src/test/qc/sampling-standard/sampling-standard.reset.test.ts`.

Verdict: APPROVED

Summary: The patch adds publish and reset integration coverage. I found no evidenced defect in the two target files.

Findings: None.

Coverage:

- Read all of `sampling-standard.publish.test.ts` and `sampling-standard.reset.test.ts` from `21.diff` in 150-line chunks.
- Checked the directly implicated setup and fixture definitions for reset, cleanup, and committed sampling graph behavior.
- Reviewed coverage for publish validation, Jakarta effective dates, stale and published states, race handling, event snapshots, idempotency, and reset rollback/cleanup behavior.

Limitations: This review covers only the two requested test files. I did not run tests or inspect service implementations.

</details>

<details>
<summary>Slice 22</summary>

Targets: `apps/api/src/test/qc/sampling-standard/sampling-standard.routes.test.ts`, `apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts`.

Verdict: APPROVED

Summary: The patch adds broad route-level integration coverage and seed concurrency coverage. I found no evidenced defect in these two files.

Findings: None.

Coverage: Read the complete `22.diff` in 150-line chunks and inspected both target files, the shared fixture, and the service definitions relevant to replay and draft-source selection. Reviewed access checks, validation and body limits, request logging, response schemas, seed idempotency, and lock-wait scenarios.

Limitations: I did not run tests or inspect files outside the requested scope.

</details>

<details>
<summary>Slice 23</summary>

Targets: `apps/api/src/test/qc/sampling-standard/sampling-standard.service.test.ts`, `apps/api/src/test/qc/sampling-standard/sampling-template.test.ts`.

Verdict: APPROVED

Summary: No evidenced integration regressions in the two changed test files.

Findings: None.

Coverage: Read the full 948-line patch in 150-line chunks. Reviewed `sampling-standard.service.test.ts` and `sampling-template.test.ts`, including draft creation and copying, list/detail queries, save/delete behavior, active-version resolution, lock races, read/write interleavings, and template validation.

Limitations: This slice adds tests; it does not directly cover access grants, authorization-scoped caching, or posted-decision plan persistence. No production source was inspected.

</details>

<details>
<summary>Slice 24</summary>

Targets: `apps/api/src/test/setup.ts`, `apps/web/src/app/(application)/qc/incoming/$slug/index.tsx`.

Verdict: APPROVED

Summary: I found no confirmed integration regression in the patch.

Findings: None.

Coverage: Read all of `24.diff` (60 lines) and the surrounding code in both target files. Reviewed the test reset’s sampling-table cleanup and the incoming detail route’s permission check, search validation, and loader changes.

Limitations: The target files do not define the type or implementation of `context.queryClient`. The loader now calls `.query(...)`; I could not verify from the allowed files whether that method exists. I also could not independently verify the sampling-table constraints or trigger behavior described in the setup comments.

</details>

<details>
<summary>Slice 25</summary>

Targets: `apps/web/src/app/(application)/qc/sampling-standard/$slug/index.tsx`, `apps/web/src/app/(application)/qc/sampling-standard/index.tsx`.

Verdict: **APPROVED**

Summary: The complete patch adds two sampling-standard routes. Both apply the shared read guard; the list route parses and validates search parameters through the shared list-search schema.

Findings: None.

Coverage: Read the full 39-line patch and both changed route files.

Limitations: The route files delegate authorization details, data scoping, and rendering to shared guards and components; those unchanged definitions were outside the requested review scope.

</details>

<details>
<summary>Slice 26</summary>

Targets: `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/qc/components/qc-labels.ts`.

Verdict: **APPROVED**

Summary: The patch adds the sampling-standard sidebar link with the required `qc:incoming:read` gate and adds labels for sampling-plan and full-inspection reasons. I found no evidenced defect in the changed code.

Findings: None.

Coverage: Read all of `26.diff` and inspected the two target files. Reviewed access gating, label mapping exhaustiveness, and whether displayed unit text is rendered unsafely.

Limitations: This slice does not show server-side authorization, data scoping, write atomicity, replay behavior, or query bounds; those cannot be confirmed from these files.

</details>

<details>
<summary>Slice 27</summary>

Targets: `apps/web/src/features/qc/handover/use.handover.ts`, `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx`.

Verdict: REVISE

Summary: The auth-scoped handover detail change and decision recovery flow are reviewable, but the handover change calls a method that is not part of TanStack Query’s `QueryClient` API. That prevents the changed web code from compiling.

Findings:

- **F1 — Medium — D09/T09 —** [use.handover.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/qa-qc-sampling/apps/web/src/features/qc/handover/use.handover.ts:82): `queryClient` comes from `useQueryClient()`, but `QueryClient` has no `query()` method. This call will produce a type error and cannot fetch the detail as intended. Use a supported `QueryClient` method while preserving the auth-scope checks.

Coverage: Read all of `27.diff` in 150-line chunks. Reviewed both target files’ resulting source, focusing on auth-scoped detail reads, decision plan freshness, replay/recovery handling, and validation before submission. No tests or other checks were run.

Limitations: I did not inspect code outside the two target files or independently verify the reported QA rerun and prior reviews.

</details>

<details>
<summary>Slice 28</summary>

Targets: `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lots.tsx`.

Verdict: APPROVED

Summary: I found no evidenced high or medium integration regressions in the changed code.

Findings: None.

Coverage: Read the full `28.diff` in chunks of 150 lines and inspected the surrounding source for both target files. Reviewed decision recovery state, permission gates, detail visibility after access errors, and rendering of sampling plan data.

Limitations: I did not inspect definitions outside the two target files or run tests, as requested.

</details>

<details>
<summary>Slice 29</summary>

Targets: `apps/web/src/features/qc/incoming/components/incoming-sampling-plan.tsx`, `apps/web/src/features/qc/incoming/incoming-errors.ts`.

Verdict: APPROVED

Summary: No evidenced defects found in this slice.

Findings: None.

Coverage: Reviewed the complete `29.diff` (82 lines for each target file) and corresponding unchanged source. Considered access, data scope, input handling, atomicity, replay, query bounds, shared contract, and rendering concerns applicable to these files.

Limitations: These UI and error helpers do not establish server authorization, persistence atomicity, idempotency, or query bounds. Those behaviors were not verified in this slice.

</details>

<details>
<summary>Slice 30</summary>

Targets: `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/features/qc/incoming/incoming-scope.ts`.

Verdict: APPROVED

Summary: No evidenced defect found in the reviewed patch.

Findings: None.

Coverage: Reviewed the complete saved patch in 150-line chunks and the unchanged contents of `incoming-forms.ts` and `incoming-scope.ts`. No tests or commands were run.

Limitations: I did not inspect definitions outside the two target files, so I could not independently confirm the `qcIncomingKeys.details()` key layout or whether the shared decision DTO accepts `sampling_plan_key`.

</details>

<details>
<summary>Slice 31</summary>

Targets: `apps/web/src/features/qc/incoming/incoming.queries.ts`, `apps/web/src/features/qc/incoming/incoming.service.ts`.

Verdict: REVISE

Summary: The detail query cache is scoped to the current identity, but the incoming list query cache is not. After an auth or grant change, the same list key can expose cached data from the previous scope while the new request is pending.

Findings:

- **F1 — Medium — S11/T08/FS10, S05**
  [incoming.queries.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/qa-qc-sampling/apps/web/src/features/qc/incoming/incoming.queries.ts:20): `list` keys contain only the query parameters, whereas `detail` keys include a scope and its query function checks that scope before and after fetching. Reusing the list key across auth changes can serve previous-scope cached results. Include the auth/grant scope in list keys and guard the list query against scope changes.

Coverage: Read the full saved patch and both unchanged target files. Reviewed query cache scoping, request cancellation/current-scope checks, and decision replay handling.

Limitations: I did not inspect files outside the two requested targets, so I could not confirm the `apiFetch` option definitions or update/verify call sites affected by the new `decide` parameter. No tests or commands beyond read-only file viewing were run.

</details>

<details>
<summary>Slice 32</summary>

Targets: `apps/web/src/features/qc/incoming/use.incoming.ts`, `apps/web/src/features/qc/sampling-standard/components/sampling-standard-actions.tsx`.

Verdict: **APPROVED**

Summary: The patch adds auth-scoped incoming detail reads, guarded decision outcomes, cache invalidation, and permission-gated sampling-standard actions. I found no evidenced defect in the two changed files.

Findings: None.

Coverage:

- Read the full `32.diff` in 150-line chunks.
- Inspected both target files in the unchanged source tree for context.
- Reviewed access gating, session and replay handling, cache invalidation, and action-dialog behavior.

Limitations: I did not inspect definitions outside the two target files, so I could not independently confirm the behavior of the auth-scope, query-key, command-outcome, or permission helpers.

</details>

<details>
<summary>Slice 33</summary>

Targets: `apps/web/src/features/qc/sampling-standard/components/sampling-standard-create.tsx`, `apps/web/src/features/qc/sampling-standard/components/sampling-standard-edit-form.tsx`.

Verdict: APPROVED

Summary: I found no evidenced high or medium severity integration defects in the two target files.

Findings: None.

Coverage: Read all 137 lines of `33.diff` in chunks of 150 lines and inspected both corresponding source files. Reviewed permission-gated create controls, uncertain-outcome recovery, edit form locking and stale-state handling, validation limits, and discard guards against the stated scope.

Limitations: This slice does not show the implementations of `Can`, the mutation handlers, or shared form components, so their authorization and replay behavior could not be independently confirmed here.

</details>

<details>
<summary>Slice 34</summary>

Targets: `apps/web/src/features/qc/sampling-standard/components/sampling-standard-info.tsx`, `apps/web/src/features/qc/sampling-standard/components/sampling-standard-list-page.tsx`.

Verdict: APPROVED

Summary: No evidenced integration regression in the reviewed patch.

Findings: None.

Coverage: Read all 154 lines of `34.diff` in chunks. Reviewed both target files for access gating, input handling, rendering, and list/create behavior.

Limitations: The patch adds both files. Cross-file behavior in the hooks, route guard, and API contract—such as query bounds, data scope, replay semantics, and atomicity—was outside the requested file scope and could not be confirmed here.

</details>

<details>
<summary>Slice 35</summary>

Targets: `apps/web/src/features/qc/sampling-standard/components/sampling-standard-list-table.tsx`, `apps/web/src/features/qc/sampling-standard/components/sampling-standard-matrix-edit.tsx`.

Verdict: APPROVED

Summary: Reviewed the complete saved patch for both target files. I found no evidenced defects within this slice.

Findings: None.

Coverage: Read `35.diff` in 150-line chunks, covering `sampling-standard-list-table.tsx` and `sampling-standard-matrix-edit.tsx`. Reviewed rendering, form input constraints, locked-state controls, and range actions against the stated scope.

Limitations: Did not inspect unchanged source or cross-file definitions; no cross-file confirmation was needed for this review.

</details>

<details>
<summary>Slice 36</summary>

Targets: `apps/web/src/features/qc/sampling-standard/components/sampling-standard-matrix.tsx`, `apps/web/src/features/qc/sampling-standard/components/sampling-standard-page.tsx`.

**Verdict: APPROVED**

**Summary:** I found no evidenced defects in the two changed files.

**Findings:** None.

**Coverage:** Read all of `36.diff` in 150-line chunks. Inspected the corresponding matrix and page source files in the reference workspace. Reviewed permission gating, scope reset behavior, mutation replay and error handling, route state, and matrix rendering.

**Limitations:** This slice does not expose the definitions of the detail and mutation hooks or the shared DTO, so I could not independently verify their cache scoping, query bounds, or contract guarantees. I did not run tests or commands beyond read-only file viewing.

</details>

<details>
<summary>Slice 37</summary>

Targets: `apps/web/src/features/qc/sampling-standard/sampling-standard-form.ts`, `apps/web/src/features/qc/sampling-standard/sampling-standard.labels.ts`.

Verdict: REVISE

Summary: `splitRange` creates a range list whose bounds are invalid immediately after a split.

Findings:

- **S06 — Medium — `sampling-standard-form.ts:13`**: `splitRange` sets the selected row’s `lot_max` to `null` and inserts a clone after it. The next row’s start is derived from the previous row’s `lot_max`, so it becomes `null`; splitting the final open range also leaves both rows open. Preserve a finite boundary on the first row and ensure only the final row is open, or make the split operation accept and apply an explicit boundary.

Coverage: Read the complete saved patch in chunks of 150 lines. Reviewed both target files; no unchanged target-file source was needed.

Limitations: Review is limited to this slice and the two specified files. No tests or Git commands were run.

</details>

<details>
<summary>Slice 38</summary>

Targets: `apps/web/src/features/qc/sampling-standard/sampling-standard.queries.ts`, `apps/web/src/features/qc/sampling-standard/sampling-standard.schema.ts`.

Verdict: **APPROVED**

Summary: No evidenced high or medium defect in the patch for this slice.

Findings: None.

Coverage: Read the complete `38.diff` in 150-line chunks and inspected both changed target files in the unchanged source. Reviewed query keys, pagination defaults, form input shape, range validation, and request construction against the stated requirements.

Limitations: The query keys are static and contain no auth scope. I could not verify from these two files whether auth changes clear or otherwise scope the shared query cache; that behavior requires checking the query client’s auth lifecycle.

</details>

<details>
<summary>Slice 39</summary>

Targets: `apps/web/src/features/qc/sampling-standard/sampling-standard.service.ts`, `apps/web/src/features/qc/sampling-standard/use.sampling-standard.ts`.

Verdict: APPROVED

Summary: I found no evidenced defect in the two changed target files.

Findings: None.

Coverage: Reviewed the full 200-line patch in chunks of 150 lines and read both target files in the specified workspace. Considered access handling, write replay and outcome handling, cache invalidation, request construction, and response validation.

Limitations: The patch adds these files, and their unchanged shared definitions and server-side enforcement are outside the permitted review scope. I could not independently confirm permission checks, input validation, query bounds, or atomicity and locking across the API.

</details>

<details>
<summary>Slice 40</summary>

Targets: `apps/web/src/features/qc/use.qc-session.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`.

Verdict: APPROVED

Summary: The patch adds an auth-scoped QC session hook and a permission scope for QC sampling standards. I found no evidenced defect in these changes.

Findings: None.

Coverage: Read the complete saved patch in 150-line chunks and inspected both target files. The new permission scope matches the `qc:sampling-standard:` prefix; the session hook derives its scope from the current user and act-as state.

Limitations: This slice does not include the consuming query or permission-enforcement definitions, so I could not independently verify their cache invalidation or authorization behavior. No tests were run.

</details>

<details>
<summary>Slice 41</summary>

Targets: `apps/web/src/routeTree.gen.ts`, `apps/web/src/router.tsx`.

Verdict: APPROVED

Summary: The route tree adds the sampling-standard list and detail routes consistently across its route types and child map. The router registers the incoming and sampling-standard scope watchers in the browser and adds typed history state for the sampling-standard flow. I found no evidenced integration regression in these changes.

Findings: None.

Coverage: Read the full saved patch, `41.diff`, in 150-line chunks. Inspected the current versions of `apps/web/src/routeTree.gen.ts` and `apps/web/src/router.tsx`. No tests or other commands were run.

Limitations: This slice only covers route registration and router setup; it does not verify authorization, query scoping behavior, or the sampling-standard route implementations.

</details>

<details>
<summary>Slice 42</summary>

Targets: `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/qc/handover/use.handover-lot-versions.test.tsx`.

Verdict: APPROVED

Summary: The two test changes match the QC sampling access and auth-scoped cache behavior in the inspected source. I found no evidenced defect in this slice.

Findings: None.

Coverage: Reviewed the complete `42.diff` in 150-line chunks, including both changed test files. Inspected the corresponding sidebar configuration, handover hook, auth-scope helper, and incoming query definitions.

Limitations: This slice changes tests only. It does not independently verify server-side authorization, write atomicity, replay handling, or other requirements outside these target files.

</details>

<details>
<summary>Slice 43</summary>

Targets: `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-detail-decision.test.tsx`.

Verdict: **APPROVED**

Summary: I read the complete saved patch in 150-line chunks and checked the unchanged dialog and detail components. I found no evidenced integration regression in these tests.

Findings: None.

Coverage:

- `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx` — plan-change review and blocking, changed lot membership and HOLD, partial decision conflicts, replay after uncertain writes, and validation errors.
- `apps/web/src/test/qc/incoming/incoming-detail-decision.test.tsx` — refresh failures, permission gates, terminal access errors, auth-scope changes, and preservation or clearing of private recovery state.
- Inspected the corresponding unchanged dialog, hook, detail page, and incoming-scope definitions.

Limitations: The target test files were not present at the workspace-relative paths; review was based on the complete commit-bound patch. I did not run tests or other checks, as instructed.

</details>

<details>
<summary>Slice 44</summary>

Targets: `apps/web/src/test/qc/incoming/incoming-detail.test.tsx`, `apps/web/src/test/qc/incoming/incoming-forms.test.ts`.

Verdict: **APPROVED**

Summary: The patch adds a history display test for stored versus absent decision snapshots and updates decision form tests to cover sending a supplied sampling plan key. I found no evidenced integration defect in these changes.

Findings: None.

Coverage: Read all of `44.diff` in two chunks and inspected the surrounding code in both target test files. Reviewed snapshot display and decision payload assertions against the stated scope.

Limitations: This slice changes tests only; it does not itself verify server-side digest validation, atomicity, access control, or request bounds.

</details>

<details>
<summary>Slice 45</summary>

Targets: `apps/web/src/test/qc/incoming/incoming-lots.test.tsx`, `apps/web/src/test/qc/incoming/incoming-sampling-plan.test.tsx`.

Verdict: APPROVED

Summary: No evidenced medium or high defect in the slice. The added tests align with the inspected rendering behavior and exercise the stated plan display, explanation, navigation, read-grant, and 403 refresh cases.

Findings: None.

Coverage: Read all 244 lines of `45.diff` in 150-line chunks. Reviewed the changed assertions against `incoming-lots.tsx` and `incoming-sampling-plan.tsx` in the specified workspace. Did not run tests or other commands beyond read-only file viewing.

Limitations: The diff contains test files only; server-side authorization, atomicity, replay, and query-bound behavior are outside this slice. No tests were run, as requested.

</details>

<details>
<summary>Slice 46</summary>

Targets: `apps/web/src/test/qc/incoming/incoming-scope.test.ts`, `apps/web/src/test/qc/incoming/incoming.queries.test.ts`.

Verdict: **APPROVED**

Summary: The patch adds focused coverage for incoming detail cache scoping, invalidation, cancellation, and stale-response handling. I found no evidenced integration defect in these two test files.

Findings: None.

Coverage:

- [incoming-scope.test.ts](/tmp/qcs-branch-cfc484eab/apps/web/src/test/qc/incoming/incoming-scope.test.ts): reviewed all 117 added lines.
- [incoming.queries.test.ts](/tmp/qcs-branch-cfc484eab/apps/web/src/test/qc/incoming/incoming.queries.test.ts): reviewed all changed lines.
- Read the complete saved patch in 150-line chunks and checked the corresponding files in the supplied source workspace. No tests or commands were run.

Limitations: This slice changes only tests, so it provides no direct evidence about server-side grants, atomic writes, input validation, or query bounds. I did not inspect other files or repeat the broader QA rerun stated in the review brief.

</details>

<details>
<summary>Slice 47</summary>

Targets: `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `apps/web/src/test/qc/incoming/use.incoming.test.tsx`.

Verdict: **APPROVED**

Summary: The patch adds coverage for auth-scoped incoming detail data, loader and hook cache sharing, decision replay behavior, and sampling-plan-change handling. I found no evidenced defects in the changed tests.

Findings: None.

Coverage: Read the full saved patch in three chunks (lines 1–150, 151–300, 301–450) and inspected both target test files in the reference workspace. No tests or other commands were run.

Limitations: This review covers only the two specified test files. It does not independently validate the implementation or the reported QA rerun and security-scan results.

</details>

<details>
<summary>Slice 48</summary>

Targets: `apps/web/src/test/qc/issue/issue-dialog.test.tsx`, `apps/web/src/test/qc/qc-dialog-session.test.tsx`.

Verdict: **APPROVED**

Summary: The patch updates the two tests to seed auth state and use auth-scoped incoming detail cache keys. I found no evidenced integration regression.

Findings: None.

Coverage: Read the full saved patch in 150-line chunks and reviewed both target files, plus the query test helper, auth-scope helper, and shared test-user helper.

Limitations: Did not run tests or other commands, as instructed.

</details>

<details>
<summary>Slice 49</summary>

Targets: `apps/web/src/test/qc/sampling-standard/sampling-standard-access.test.tsx`, `apps/web/src/test/qc/sampling-standard/sampling-standard-edit.test.tsx`.

Verdict: APPROVED

Summary: The full 549-line patch adds access and edit-flow tests. I found no evidenced defect in the changed files.

Findings: None.

Coverage: Read the complete patch in four chunks and reviewed both changed files against the requested access, scope, input, replay, query, contract, and exposure rules.

Limitations: This was a read-only review; I did not run tests or inspect implementation outside the supplied patch.

</details>

<details>
<summary>Slice 50</summary>

Targets: `apps/web/src/test/qc/sampling-standard/sampling-standard-form.test.ts`, `apps/web/src/test/qc/sampling-standard/sampling-standard-list-page.test.tsx`.

Verdict: APPROVED

Summary: Reviewed the complete saved patch for both target test files. No evidenced defects found.

Findings: None.

Coverage:

- `sampling-standard-form.test.ts`: range editing, request conversion, shared schema validation.
- `sampling-standard-list-page.test.tsx`: response rendering, filtering and pagination, permission-gated creation, uncertain-write recovery, replay, and conflict handling.

Limitations: This slice changes only tests. I did not inspect production implementation, so this review does not independently verify that the tested behaviors are implemented correctly.

</details>

<details>
<summary>Slice 51</summary>

Targets: `apps/web/src/test/qc/sampling-standard/sampling-standard-page.test.tsx`, `apps/web/src/test/qc/sampling-standard/sampling-standard-shell.test.tsx`.

Verdict: APPROVED

Summary: I found no evidenced integration regressions in the patch.

Findings: None.

Coverage: Read all of `51.diff` in 150-line chunks, covering both target test files. Inspected the corresponding page, list page, query hooks, info card, matrix, and formatting helpers for context. No tests or other commands were run.

Limitations: This review covers only the two specified test files and their directly relevant source context. I did not independently verify the broader branch or rerun the reported QA checks.

</details>

<details>
<summary>Slice 52</summary>

Targets: `apps/web/src/test/qc/sampling-standard/sampling-standard-version.route.test.ts`, `apps/web/src/test/qc/sampling-standard/sampling-standard.queries.test.ts`.

Verdict: REVISE

Summary: The new query tests call a method that the imported TanStack `QueryClient` does not provide, so the tests will fail when they reach their first query. I did not run tests, per your instructions.

Findings:

- **T52-01 — Medium — D09/T09/FD06 —** [sampling-standard.queries.test.ts](/tmp/qcs-branch-cfc484eab/apps/web/src/test/qc/sampling-standard/sampling-standard.queries.test.ts:18): The test calls `client.query(first)`; the same call pattern appears throughout this file. TanStack QueryClient exposes methods such as `fetchQuery`, not `query`. Use the supported method so these assertions can execute.

Coverage: Read all of `52.diff` in 150-line chunks. Reviewed both changed test files and the corresponding route guard and query definitions.

Limitations: No git commands, tests, or subprocesses were run. I did not inspect other files or verify the reported QA rerun.

</details>

<details>
<summary>Slice 53</summary>

Targets: `apps/web/src/test/qc/sampling-standard/sampling-standard.route.test.ts`, `apps/web/src/test/qc/sampling-standard/sampling-standard.service.test.ts`.

**Verdict: APPROVED**

**Summary:** The full patch adds focused route and service tests. I found no evidenced integration defect in these changes.

**Findings:** None.

**Coverage:** Read the complete `53.diff` (100 lines) and inspected the relevant route guard, list-search parser, and service implementation in the specified workspace. Reviewed access checks, query parsing, URL encoding, write options, and response parsing.

**Limitations:** I did not run tests or inspect files outside the requested scope.

</details>

<details>
<summary>Slice 54</summary>

Targets: `apps/web/src/test/qc/sampling-standard/use.sampling-standard.test.tsx`, `apps/web/src/test/rbac/permission-scopes.test.ts`.

Verdict: **APPROVED**

Summary: The patch adds focused coverage for sampling-standard command replay and cache invalidation, and verifies that the new QC permission is grouped under its own scope. I found no evidenced defect in the changed tests.

Findings: None.

Coverage:

- Read the full saved patch in chunks and inspected the sampling-standard write hook and permission-scope classifier.
- Reviewed both requested files: [use.sampling-standard.test.tsx](/tmp/qcs-branch-cfc484eab/apps/web/src/test/qc/sampling-standard/use.sampling-standard.test.tsx) and [permission-scopes.test.ts](/tmp/qcs-branch-cfc484eab/apps/web/src/test/rbac/permission-scopes.test.ts).

Limitations: This slice changes tests only. I did not run tests or inspect server behavior; requirements involving authorization enforcement, atomicity, input validation, and request bounds are outside what these two changed files establish.

</details>

<details>
<summary>Slice 55</summary>

Targets: `docs/modules/qc/sampling-standard/README.md`, `docs/modules/qc/sampling-standard/api.md`.

**Verdict: APPROVED**

**Summary:** The reviewed docs are consistent with the stated requirements for access, PO category scoping, server-derived plans, stale-plan checks, frozen published versions, and bounded list queries. No evidenced high or medium defects found.

**Findings:** None.

**Coverage:** Reviewed the complete `55.diff` in 150-line chunks, covering [README.md](</Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/qa-qc-sampling/docs/modules/qc/sampling-standard/README.md>) and [api.md](</Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/qa-qc-sampling/docs/modules/qc/sampling-standard/api.md>). Checked the relevant documented rules and API claims. No tests or commands beyond read-only file viewing were run.

**Limitations:** This review evaluates the documentation in the saved patch; it does not verify the implementation claims or run the cited QA checks.

</details>

<details>
<summary>Slice 56</summary>

Targets: `docs/modules/qc/sampling-standard/data.md`, `docs/modules/qc/sampling-standard/flow.md`.

Verdict: **APPROVED**

Summary: Reviewed the complete saved patch in 150-line chunks. I found no evidenced integration regression in the two changed documentation files.

Findings: None.

Coverage: `docs/modules/qc/sampling-standard/data.md` and `docs/modules/qc/sampling-standard/flow.md`; checked the patch against the stated lifecycle, versioning, sampling-plan, atomicity, locking, and replay requirements.

Limitations: I did not inspect implementation files or verify the documentation’s claims against runtime behavior.

</details>

<details>
<summary>Slice 57</summary>

Targets: `docs/modules/qc/sampling-standard/ui.md`, `docs/product-context.md`.

Verdict: APPROVED

Summary: The full patch was readable. I found no evidenced high or medium defects in these two documentation changes against the stated QC requirements.

Findings: None.

Coverage: Read all 299 lines of `57.diff` in two consecutive chunks and inspected the changed target files. Reviewed documented permissions, PO-category scope, plan and decision behavior, idempotency, session changes, input handling, and pagination bounds.

Limitations: This was a documentation-only review. I did not inspect implementation files or independently verify the documented behavior.

</details>

<details>
<summary>Slice 58</summary>

Targets: `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md`, `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md`.

**Verdict: APPROVED**

**Summary:** No confirmed integration regressions in the two review records. Their integration re-reviews address the earlier frontend permission-cache and backend request-size findings.

**Findings:** None.

**Coverage:** Read the full `58.diff` in 150-line chunks, covering both target files. Confirmed the Incoming routes apply a 2 MiB body limit before JSON validation, and the frontend scope watcher removes cached standard reads on session or grant changes; mounted-page guards enforce read access.

**Limitations:** Read-only review; no tests or scans run. The integration test and scan results are reported in the review files, not independently rerun.

</details>

<details>
<summary>Slice 59</summary>

Targets: `packages/shared/src/enums.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`.

**Verdict: APPROVED**

**Summary:** The complete patch for both target files adds QC sampling standard enums, Zod schemas, and DTO types, plus contract tests for decision inputs and sampling plan shapes. I found no evidenced integration regression in this slice.

**Findings:** None.

**Coverage:** Read all of `59.diff` in 150-line chunks. Reviewed changes to `packages/shared/src/enums.ts` and `packages/shared/src/qc/incoming/incoming.schema.test.ts`, including their added enum declarations, schema exports, optional digest input, and live/stored plan contract cases.

**Limitations:** This slice does not establish server-side authorization, atomicity, replay behavior, or enforcement of the supplied plan digest; those require review of implementation files outside the requested scope.

</details>

<details>
<summary>Slice 60</summary>

Targets: `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.test.ts`.

Verdict: APPROVED

Summary: The complete saved patch was readable. I found no evidenced defect in the two target files.

Findings: None.

Coverage: Read all of `60.diff` in 150-line chunks and inspected the changed incoming schema in 150-line chunks. Reviewed the sampling-standard schema tests in the patch for range, cell, input, idempotency, and response-shape coverage. No tests run, as instructed.

Limitations: This slice does not include the server implementation, so I could not independently verify authorization, digest comparison, atomic writes, locking, replay behavior, or query bounds.

</details>

<details>
<summary>Slice 61</summary>

Targets: `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts`, `packages/shared/src/rbac/permission-dependencies.ts`.

Verdict: **APPROVED**

Summary: The patch’s schema bounds and cross-field checks align with the stated sampling rules. The permission prerequisite makes `qc:sampling-standard:manage` depend on `qc:incoming:read`.

Findings:

- **S06 — Low —** [sampling-standard.schema.ts](/tmp/qcs-branch-cfc484eab/packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts:129): The delete query uses `z.object`, which accepts and strips unknown keys. A delete request with an unsupported query field can therefore pass validation. Use `z.strictObject` to reject unsupported write inputs.

Coverage: Read the full saved patch in 150-line chunks and inspected both target files in the reference workspace. Reviewed schema bounds, range and cell validation, query shapes, response fields, and the permission prerequisite.

Limitations: This slice does not include route or service definitions, so I could not verify how these schemas are applied at runtime.

</details>

<details>
<summary>Slice 62</summary>

Targets: `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permissions.test.ts`.

Verdict: **APPROVED**

Summary: The permission level and its test match the stated sampling-standard access requirement. No evidenced defect in this slice.

Findings: None.

Coverage: Read the full saved patch and the surrounding sections of both target files. Checked registration level, incoming-read prerequisite, QC grouping, and permission-count assertion.

Limitations: This review covers only `permission-levels.ts` and `permissions.test.ts`; it does not independently verify permission enforcement elsewhere.

</details>

<details>
<summary>Slice 63</summary>

Targets: `packages/shared/src/rbac/permissions.ts`.

Verdict: **APPROVED**

Summary: The change adds the required `qc:sampling-standard:manage` permission to the QC catalog. The shared catalog derives `PERMISSIONS`, `PermissionKey`, and permission listings from that catalog, so the new key is included in those contracts.

Findings: None.

Coverage: Read the full saved patch (1–150 lines) and inspected the relevant unchanged sections of `packages/shared/src/rbac/permissions.ts`. Confirmed `qc:incoming:read` remains present and the new management permission is grouped under QC — Standar Sampling.

Limitations: This slice only changes the shared permission catalog; authorization enforcement elsewhere was outside the requested target files. No tests or commands were run.

</details>

<details>
<summary>Slice 64</summary>

Targets: `docs/plans/2026-12-04-qc-sampling-standard.md`.

Verdict: APPROVED

Summary: No confirmed high or medium defects in this documentation slice.

Findings

- **L01 — Low, conflicting seed instructions:** [2026-12-04-qc-sampling-standard.md](/tmp/qcs-branch-cfc484eab/docs/plans/2026-12-04-qc-sampling-standard.md:243) says the seed writes no event rows; later, line 149 says it writes `CREATED` and `PUBLISHED` events. Update the earlier note and align the seed verification cases with the later behavior.

Coverage

- Read the complete saved patch in 150-line chunks. Reviewed plan requirements, verification cases, ownership, execution context, and ledger against the stated ERP requirements.

Limitations

- The target file is absent from the workspace; review used only `64.diff`. I did not inspect unchanged source or run checks.

</details>

<details>
<summary>Slice 65</summary>

Targets: `docs/plans/2026-12-04-prd-qc-sampling-standard.md`, `docs/prd/README.md`.

**Verdict: REVISE**

**Summary:** The new plan describes an idea-row handoff, but the PRD row marks the feature `qa` and assigns `QA`. The row also points to a plan file that does not match the new file’s name or the plan’s stated handoff purpose.

**Findings**

- **F65-1 — Medium · H06 shared contract / D09 requests**
  - **Path:** `docs/prd/README.md` (added row; line number unavailable in the saved patch)
  - **Evidence:** The plan says the expected queue entry is status `idea`, with `Next: SA` and plan `—` (`docs/plans/2026-12-04-prd-qc-sampling-standard.md`, lines 7–12). The added PRD row instead sets status `qa`, owner `QA`, and links to `../plans/2026-12-04-qc-sampling-standard.md`, while the added plan file is named `2026-12-04-prd-qc-sampling-standard.md`. This conflicts with the plan’s stated queue handoff and points to a different path.
  - **Fix:** Align the PRD row with the intended `idea`/`SA` handoff and use the intended plan value; ensure any linked plan exists at the referenced path.

**Coverage:** Read all 154 lines of `65.diff` in chunks (1–150, 151–154). Reviewed the added plan and the changed PRD row. No unchanged source inspection was needed.

**Limitations:** The patch does not provide line numbers for the added PRD row. I could not inspect the checkout’s `docs/prd/README.md` because it is absent at the provided working directory path.

</details>

<details>
<summary>Slice 66</summary>

Targets: `docs/modules/README.md`, `docs/modules/item/slices-todo.md`.

**Verdict: APPROVED**

**Summary:** The patch’s two documentation changes are consistent with the surrounding module index and item migration plan. I found no evidenced defect in the reviewed files.

**Findings:** None.

**Coverage:** Read the complete `66.diff` (it ends within the first 150-line chunk) and checked the corresponding context in `docs/modules/README.md` and `docs/modules/item/slices-todo.md`.

**Limitations:** Review was limited to the two requested documentation files; no source or runtime behavior was assessed.

</details>
