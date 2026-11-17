# Plan: Forecast Model Label

Date: 2026-11-16 · Branch: `feature/forecast-fg-model-label` · Tier: Full · Status: approved for execution
Module: [Forecast Model Label](../modules/forecast/model-label/README.md)

## Change brief

Show the actual model once per row throughout the displayed forecast horizon.
In Forecast FG, show it for active FG in Model mode. Omit it in Percentage mode.
In Forecast RM, show it for RM engine results when FG is inactive in Model mode.
On screen, use the existing Forecast cell above the months. In PDF, use the cell that holds Nama FG or Nama RM.
Use the stored result and existing report snapshots. Preserve forecast calculations, CSV output, permissions, and navigation.
See [rules and examples](../modules/forecast/model-label/README.md#business-rules), [UI](../modules/forecast/model-label/ui.md), and [API](../modules/forecast/model-label/api.md).

## Discovery

Source inspection found the model persisted for each month by both forecast runs.
The FG and RM readers already expose it. The current PDF services project selected columns from server-side rows.
Both report schemas enforce an exact set of keys per row. Use an explicit print selector to preserve existing requests.
RM Recommendation can derive a row from FG/BOM even when FG is inactive. Check the source per row.
A rerun preserves finalized months. A displayed horizon can therefore include different historical models.
See the [module findings and assumptions](../modules/forecast/model-label/README.md#codebase-findings).

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
| --- | --- | --- | --- | --- |
| SA | solo | T1–T3 | Scope and examples recorded | ARC |
| ARC | solo | T4–T6, T15–T16 | Contract green and released to both tracks. Records updated after their hand-offs. | BE, FE, then QA |
| BE | solo | T7–T10 | FG and RM print coverage passes. Backend security and code review complete. | ARC |
| FE | solo | T11–T14 | Lists and PDFs match the accepted examples. Frontend security and code review complete. | ARC |
| QA | solo | T17–T20 | QA evidence, final gates, and sign-off recorded | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | docs | SA | discovery | `docs/modules/forecast/model-label/README.md`, `ui.md` | feature-discovery, module-documentation | DS-G03, DS-P01 | Record user decisions, A1 and A2, and AC1–AC6. | – |
| T2 | docs | SA | self-review | – | feature-discovery | – | Match every mode to a screen and PDF case. Record the checklist before hand-off. | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Record the requirements commit for ARC in this session. | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/forecast/forecast.schema.ts`, `rm/rm-forecast.schema.ts`, `table-report.schema.test.ts`, `model-label.ts`, `model-label.test.ts` | backend-dev-flow, backend-endpoint, backend-testing, print-report | H01, H06, H07, T01 | Start with failing tests for AC4 and AC6. Cover uniform, sparse, and conflicting horizons. Include saved Percentage mixed with a statistical model. Verify mode gates and print-only selection. Reject a model selector without a matching name column. Prove old requests and responses parse. Run `bun run --cwd packages/shared gate`. | T5 |
| T5 | contract | ARC | self-review | – | feature-plan | – | Review the plan and compatibility approach before T4. T4 verifies schema behavior and test results before hand-off. | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Record one contract SHA and hand it to BE and FE in this session. | T4 |
| T7 | be | BE | FG print | `apps/api/src/modules/application/forecast/forecast.{route,controller,service}.ts`, `apps/api/src/test/reports/forecast-reports.{service,routes}.test.ts` | backend-dev-flow, backend-endpoint, backend-testing, print-report | H02, H06, S01, S05, S18, T01, T02 | Add failing FG service and route cases for AC1, AC2, AC5, and AC6. Test ALL and SELECTED, mode gating, row identity, old response, and Others query suppression. Assert 422 on FG CSV and both Others endpoints for the selector. Compare the result with list data for the same horizon. Run `bun run --cwd apps/api test src/test/reports/forecast-reports`. | T6 |
| T8 | be | BE | RM print | `apps/api/src/modules/application/forecast/rm/rm-forecast.{route,controller,service}.ts`, `apps/api/src/test/reports/forecast-reports.{service,routes}.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts` | backend-dev-flow, backend-endpoint, backend-testing, print-report | H02, H06, S01, S05, S18, T01, T02 | Add failing RM service and route cases for AC3–AC6. Cover Master RM, Recommendation sources, FG active suppression, Others queries, and old requests. Compare the model with list data for the same horizon. Assert 422 on the RM CSV route for the selector. Run `bun run --cwd apps/api test src/test/reports/forecast-reports`. | T7 |
| T9 | be | BE | self-review | – | backend-security-review | – | Check existing guards and report scope. Run the API typecheck and record the security review. | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Record the backend commit and review result for ARC. | T9 |
| T11 | fe | FE | Forecast lists | `apps/web/src/features/forecast/components/{index.tsx,columns.tsx}`, `rm/components/{index.tsx,columns.tsx,recommendation-columns.tsx}, `model-label.ts`, `components/forecast-model-summary.tsx``, `apps/web/src/test/forecast/**/components/` | frontend-dev-flow, frontend-design, frontend-ui, frontend-testing | FT02, DS-G03 | Verify AC1–AC4 with UI tests for mode and source. Cover a single model, mixed saved models, missing months, a narrow viewport, and 12 months. Run `bun run --cwd apps/web test:ui src/test/forecast`. Use the selected mockup as visual reference. | T6 |
| T12 | fe | FE | PDF rendering | `apps/web/src/features/forecast/{forecast.service.ts,use.forecast-report.ts,components/forecast-print.ts}`, `rm/{rm.service.ts,use.planning-report.ts,planning-report.ts}`, `apps/web/src/test/reports/forecast-reports{.test.tsx,.service.test.ts}` | frontend-dev-flow, frontend-api-client, frontend-testing, print-report | FT02, FD02, FS03, DS-P01 | Add failing client and renderer tests for AC1–AC5. Check name-cell placement, identity, omitted columns, escaping, and CSV. Run `bun run --cwd apps/web test:logic src/test/reports` and `bun run --cwd apps/web test:ui src/test/reports`. Run web typecheck and `bun scripts/check-parity.ts --strict`. | T8, T11 |
| T13 | fe | FE | self-review | – | frontend-security-review | – | Verify print escaping and record security evidence. | T12 |
| T14 | fe | FE | hand-off | – | none (hand-off) | – | Record the frontend commit and review result for ARC. | T13 |
| T15 | docs | ARC | records | `docs/modules/forecast/model-label/`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | module-documentation | H06 | Update status and print examples. Run `bun run --cwd apps/api postman:validate`. | T10, T14 |
| T16 | docs | ARC | hand-off | – | none (hand-off) | – | Record the records commit for QA. | T15 |
| T17 | qa | QA | black box | `docs/qa/2026-11-16-forecast-model-label.md` | frontend-testing, backend-testing | DS-P01 | Check AC1–AC6. Compare FG and RM PDFs at A4 landscape. Check fit with a long model name and 12 months. | T16 |
| T18 | qa | QA | white box | `docs/qa/2026-11-16-forecast-model-label.md` | backend-testing, frontend-testing | S01, FS03 | Link tests and security evidence to BR1–BR7. Check the source and mode branches and the report selection order. | T17 |
| T19 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Verify the report, review records, and sign-off status. | T18 |
| T20 | qa | QA | hand-off | – | none (hand-off) | – | Report final verification and request the user's black-box sign-off. | T19 |

Run the security and CODE review gates after each track. Run the full backend and frontend gates on the final commit at branch finish.
Use the existing test database and isolated Redis index for backend tests.
Run live browser or E2E steps only after the user approves that verification.

## Implementation notes

- Resolve one model from the item monthly data. Share the resolver and the mode gate between the list and print.
- Omit the label for a saved AUTO or PERCENTAGE month or conflicting saved models. Keep monthly details available.
- Use `model_used` in the print columns. Require the matching name column, or return the existing validation error.
- Return the canonical stored model or null. Keep the selector off the CSV column registry. Reject it on both CSV routes and both FG Others report routes.
- Keep the print selector out of CSV and Forecast Others validators. The model selector does not become a visible PDF column.
- Use the returned model in its report row's name cell. Keep a single UI formatter for full model names.
- Resolve settings and rows in the same report snapshot. Keep the current RM group-horizon lookup before the transaction.
- Reuse the existing authorization, scopes, and 50,000-row cap.
- At branch finish, record the deploy sequence in the PR hand-off. Deploy the report support before enabling the web selector. Existing clients keep their current request and response shapes.
- Reuse the current Prisma Forecast, RMForecast, and ForecastSetting models. This work needs no migration or permission change.

## Ownership

| Track | Owner | Branch | May write |
| --- | --- | --- | --- |
| docs | SA and ARC in this session | `feature/forecast-fg-model-label` | Module docs, PRD row, plan, and the Postman records step |
| contract | ARC | `feature/forecast-fg-model-label` | Shared Forecast report schemas, resolver, and related shared tests |
| be | BE | `feature/forecast-fg-model-label` | Forecast FG and RM report backend and report tests |
| fe | FE | `feature/forecast-fg-model-label` | Forecast FG and RM feature code and related web tests |
| qa | QA | `feature/forecast-fg-model-label` | QA report and verification evidence |

## Execution Context

- Scope approved: 2026-11-16. The user confirmed the plan and mixed-model fallback.
- Execution mode: `1` (full execution in this session)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: this Codex session
- Doc reviewer: `claude:sonnet`, effort high
- Main executor (contract and backend in solo mode): this Codex session
- Parallel executors: `fe = this Codex session`
- Code reviewer: `claude:sonnet`, effort high
- Review cap: 5 per stage
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: SA=solo; ARC=solo; BE=solo; FE=solo; QA=solo
- QA report: `docs/qa/2026-11-16-forecast-model-label.md`
- Contract SHA: `4577cbbde`
- Fork SHA: `n/a` for inline transport
- Base commit: `411a3d81b394b1ab0333fb9ed75cf5ff03202c63`
- Environment per track: local `erp_forecast_model_label_development` and `erp_forecast_model_label_test`, isolated Redis on port 56391, indexes 0 and 2

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| self-review SA | T2 | Codex | 370426e18 to 9b72e5105 | User scope and AC mapping | 0 | BR1–BR7 and screen and print cases |
| self-review ARC | T5 | Codex | 223231621 to 2e49ca26e | Plan and contract review | 0 | Claude Sonnet DESIGN and PLAN approvals |
| preflight | T4 | Codex | 411a3d81b | Shared gate, strict parity, API gate, and report tests | 0 | 1344 shared tests, 23 API architecture tests, 13 report tests |
| contract | T4 | Codex | 138b5a8e8 to 4577cbbde | Shared gate, API and web typechecks, strict parity | 0 | 1349 shared tests passed. New schema and resolver tests failed before the change. |
| baseline | T6 | Codex | 411a3d81b | Web conventions, arch, typecheck, and logic | 0 | Retried Vitest with the supported host runtime. 2695 logic tests passed. |
| build | T7 | Codex | 4577cbbde to 3728789b9 | Focused FG report tests | 0 | Two focused cases passed after observing the expected rejection before the change. |
| build | T8 | Codex | 3728789b9 to f9e394e78 | API typecheck and Forecast report tests | 0 | 17 passed. |
| build | T11 | Codex | 8ebdc73f4 to 2126ede6c | Forecast list component tests | 0 | One full-horizon label. Mixed models, Percentage, and BOM cases omit it. |
| build | T12 | Codex | 2126ede6c to e9d386e0f | Report service and UI tests | 0 | 9 transport and 9 report UI cases passed. 631 targeted UI tests passed. |
| code review fix | T7, T8 | Codex | f9e394e78 to c751af6a9 | Focused forecast model projection tests | 0 | Four passed, including inactive anchor group, missing settings, and mixed Percentage history. |
| security BE | T9 | Codex | f9e394e78 | Backend report authorization, query scope, and bounds | 0 | docs/reviews/2026-11-17-forecast-model-label-be-security.md |
| CODE BE | T10 | Claude Sonnet | c751af6a9 | Read-only round 2 | 0 | APPROVED |
| security FE | T13 | Codex | e9d386e0f | Strict model data and HTML escaping | 0 | docs/reviews/2026-11-17-forecast-model-label-fe-security.md |
| CODE FE | T14 | Claude Sonnet | f974b2a28 | Read-only round 2 | 0 | APPROVED |
| CODE branch | T16 | Claude Sonnet | f974b2a28 | Read-only integrated branch review | 0 | APPROVED |
| QA | T17 | Codex | f974b2a28 | Chrome and A4 PDF preview | 0 | Horizons 1, 2, 4, and 12; both FG and RM PDF layouts. |
| preflight recovery | T6 | Codex | 411a3d81b | Select a compatible runtime for Prisma and Vitest subprocesses | 0 | Reused lesson L079. |
| QA sign-off | T19 | User | f974b2a28 | Local Chrome screen and A4 PDF evidence | 0 | User approved the visual QA on 2026-11-17. |
| CODE records | T19 | Claude Sonnet | 38cac923c | Read-only follow-up | 0 | APPROVED. PRD status and user-signed QA record. |
| verify | T20 | Codex | f974b2a28 source, 919f3739d records | Backend verification and isolated suite retry | 0 | 5712 API and 1349 shared tests passed. Prisma, migrations, architecture, typechecks, parity, and security passed. Reused L069 for the QC timeout. |
| verify | T20 | Codex | f974b2a28 source, 919f3739d records | Web gate, UI suite, and diff checks | 0 | 2696 logic and 1847 UI tests passed. Route tree clean. |
| hand-off | T20 | Codex | 919f3739d | QA PASS and branch readiness | 0 | Ready for PR. Finish locally before push. |
