# Plan: Simplify the Purchase flow

Date: 2026-11-19 · Branch: `feature/purchase-flow-simplify` · Tier: Full
Module: [Purchase](../modules/purchase/flow-simplify/README.md)

## Change brief

Purchasing opens “Draf & WO” by default in the main PO list.
The tab shows ready WOs and saved drafts under a shared category filter.
Both draft origins lead to a four-step wizard and a read-only summary.
“Pengaturan System” controls PO approval through RBAC and records changes.
A changed policy requires the buyer to confirm the current issuance action.
Existing pending POs stay discoverable through the main list and retain their approval actions.
See [screens](../modules/purchase/flow-simplify/ui.md), [API](../modules/purchase/flow-simplify/api.md),
[data](../modules/purchase/flow-simplify/data.md), and [flows](../modules/purchase/flow-simplify/flow.md).
QC receiving, counting, and quality decision screens are deferred.
DESIGN review is APPROVED at `af8066f7f`.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Discovery and combined mockup recorded | ARC |
| ARC | Mikael | T4–T6, T24, T17–T18 | Contract locks on the approved plan, then records reflect the integrated changes | BE and FE, then QA |
| BE | Mikael | T7–T11 | Tests and security evidence cover lists, policy, and issuance | ARC |
| FE | Mikael | T12–T16, T23 | Tests and security evidence cover navigation, drafts, and policy | ARC |
| QA | Mikael | T19–T22 | Black-box and white-box checks pass and final evidence is recorded | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/flow-simplify/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | BR15, BR20 | Ready, four wizard steps, and the combined WO and draft view recorded. | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | C4, C7 | AC1–AC34 map to rules. UI elements name data sources. See ledger. | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA passes the requirements and UI to ARC. See the README Ready note. | T2 |
| T4 | contract | ARC | migration and shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/purchase-approval-policy.test.ts`, `packages/shared/src/purchase/po/{po,settings}.schema.ts`, `packages/shared/src/purchase/po/candidates/candidates.schema.ts`, `packages/shared/src/purchase/approval/approval.schema.ts`, corresponding schema tests, `packages/shared/src/rbac/{permissions,permission-dependencies,permission-levels}.ts` and affected registry tests | `backend-database`, `backend-endpoint`, `backend-auth`, `backend-testing` | D01, D13, H01, H06, S01 | Fails first: shared tests for bounded WO pagination, policy revision, opt-in open and all scopes, and the existing request shapes. Validate, generate, deploy to isolated dev and test databases, and run the migration test. Run shared gate, API and web type checks, and parity. See N1. | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | H06 | Every planned API has a screen consumer. Contract precedes both tracks. See ledger. | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Record the contract SHA. Hand it to BE and FE. | T4 |
| T7 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/settings/`, `apps/api/src/modules/application/purchase/internal/`, `apps/api/src/test/purchase/po/settings/`, `apps/api/src/config/env.ts`, `apps/api/.env.example` | `backend-endpoint`, `backend-auth`, `backend-database`, `backend-testing` | D12, D14, S01, S02, BR16, BR17, BR22 | Fails first: `bun run --cwd apps/api test src/test/purchase/po/settings` covers 401, 403, config inheritance, write conflict, required reason, immutable history, operational audit, rollout gate off and on, and pending continuity (AC20–AC22, AC28, AC33, AC34, AB5). | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/purchase/po/approval/`, `apps/api/src/test/purchase/po/po.decision.routes.test.ts`, `po.flag-off-publish.test.ts`, `po-approval-policy-race.test.ts` under that test directory | `backend-endpoint`, `backend-auth`, `backend-database`, `backend-testing` | D12, D14, H06, S11, S14, BR3, BR9, BR13, BR17–BR19 | Fails first: targeted `bun run --cwd apps/api test` with the listed paths. Verify stale mode in both directions, exact replay, disabled permission checks, pending decisions, and a held-lock race (AC9–AC12, AC17, AC22–AC24, AC31, AC32, AB3, AB6). See N2. | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/candidates/`, `apps/api/src/modules/application/purchase/po/{po.controller,po.route,po.service}.ts`, `apps/api/src/test/purchase/po/candidates/`, `apps/api/src/test/purchase/po/po.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-database`, `backend-testing` | D10, D12, S05, S22, BR1, BR2, BR15, BR20 | Fails first: targeted serial Purchase tests. Cover stable WO paging, category-scoped totals, WO eligibility, exact draft and pending filters, all-status opt-in, supplier search, and legacy defaults (AC1–AC3, AC25, AC26, AC29, AC30, AB4). | T6 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Run API typecheck and affected tests. Record security evidence for policy writes, status integrity, and category scope. | T8, T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Record the backend commit and test results for ARC. | T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/purchase/po/` client, query, and hook files; `apps/web/src/test/purchase/po/` logic tests | `frontend-api-client`, `frontend-testing` | FA02, FD10, BR18, BR19, BR20 | Fails first: `bun run --cwd apps/web test:logic src/test/purchase/po` covers scoped requests, pagination, mismatch refresh, and query invalidation. | T6 |
| T13 | fe | FE | route and ui | `apps/web/src/app/(application)/purchase/`, `apps/web/src/features/purchase/po/` list and candidate components, `apps/web/src/components/layout/`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/purchase/po/`, `apps/web/src/test/layout/` | `frontend-route`, `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-F02, DS-G01, FD04, S05, BR14, BR15, BR20 | Fails first: Purchase UI and layout tests for the default tab, shared category, separate search state, WO paging, draft scroll, redirects, and pending access (AC18, AC19, AC25, AC26, AC29, AC30). | T12 |
| T14 | fe | FE | form and ui | `apps/web/src/features/purchase/po/` form and detail components, Purchase routes, `apps/web/src/test/purchase/po/` UI tests | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-F05, DS-O04, FF06, BR1–BR4, BR9–BR10, BR13, BR19, BR21 | Fails first: `bun run --cwd apps/web test:ui src/test/purchase/po`. Cover persisted WO draft hand-off, manual entry, back navigation, field errors, stale-mode confirmation, detail approval actions, and arrival hand-off (AC1–AC4, AC9–AC12, AC14, AC17, AC24, AC27, AC31, AC32). | T12, T13 |
| T15 | fe | FE | route and auth | `apps/web/src/app/(application)/system-settings/`, `apps/web/src/features/purchase/po/settings/`, `apps/web/src/components/layout/`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`, Purchase, RBAC, and layout tests | `frontend-design`, `frontend-ui`, `frontend-route`, `frontend-auth`, `frontend-testing` | DS-M01, FS01, BR14, BR16, BR22 | Fails first: scoped logic and UI tests for permission gates, update failure, and mode visibility. Run web typecheck and warning-only `bun run check:parity` in the FE worktree (AC18, AC20–AC22, AC28, AC33, AC34). | T12, T13 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Run web typecheck and affected tests. Record security evidence and FE checklist in the ledger. | T14, T15 |
| T23 | fe | FE | hand-off | – | none (hand-off) | – | Send the tested frontend commit and evidence to ARC. | T16 |
| T24 | docs | ARC | integration | Feature branch and both track branches | `orchestrator` | O6, O7 | Merge both tracks with their approved CODE verdicts. Verify both approved track tips are ancestors of the feature branch. | T11, T23 |
| T17 | docs | ARC | docs | `docs/modules/purchase/flow-simplify/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | H06 | Links resolve. Postman lists changed routes. Run `bun run --cwd apps/api postman:validate`. | T24 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Hand the integrated records to O7. Hand the verification and approved CODE evidence to QA after O7 passes. | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-11-19-purchase-flow-simplify.md` | `backend-testing`, `frontend-testing` | AC1–AC34 | Check 27 Purchase examples. Map seven deferred QC examples to unchanged hand-off evidence. | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-11-19-purchase-flow-simplify.md` | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | BR1–BR22, AB1–AB6 | Check all rule and abuse evidence. Map deferred QC rules to existing service tests. | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | QA report maps requirements, findings, and gate results. | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-11-19-purchase-flow-simplify.md` | none (hand-off) | – | Record sign-off and reach the end stop after final verification. | T21 |
| T25 | fe | FE | QA layout correction | `apps/web/src/features/purchase/po/components/po-detail-header.tsx`, `apps/web/src/features/purchase/po/components/form/po-wizard-chrome.tsx`, `apps/web/src/components/ui/stepper.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-F06, DS-L05 | Fix the header's top inset and mobile anchor clearance. Prevent the wizard stepper from expanding a 390px viewport. FE runs affected tests and typecheck; QA retests the real browser layout. | T21 |
| T26 | fe | FE | QA footer correction | `apps/web/src/features/purchase/po/components/form/po-wizard-chrome.tsx` | `frontend-ui` | DS-F06, DS-L05 | Keep the wizard footer inside the form width so Lanjut is not clipped on the right. QA checks desktop and 390px screenshots. | T25 |
| T27 | fe | FE | QA Q5 footer gap | `apps/web/src/features/purchase/po/components/form/po-wizard-chrome.tsx` | `frontend-ui` | DS-F06, DS-L05 | Stick the wizard footer to the scroll container edge with `-bottom-4 md:-bottom-6`. Screenshots at 1368 × 900 and 390 × 844 show no content below the footer. | T26 |
| T28 | fe | FE | Main-inherited web test failures (user decision 2026-11-19: fix on this branch) | `apps/web/src/features/integration-client/integration-docs.content.ts`, `apps/web/src/test/integration-client/integration-docs*.test.ts*`, `apps/web/src/test/rbac/permission-scope-panel.test.tsx` | `frontend-testing` | FQ, FT | Cover the two FG integration endpoints from `03bf46caf` and the fifth DRP key from PR #354. The 7 failing web tests pass; the full web gate and UI suite are green. | – |
| T29 | be | BE | Main-inherited SSO clock flakes (user decision 2026-11-19: fix on this branch) | `apps/api/src/test/me/sso/sso.route.test.ts`, `apps/api/src/test/oidc/queue/sso-session.queue.test.ts` | `bug-fix`, `backend-testing` | T02, L183 | Find the root cause of each flake. Make both tests deterministic without weakening them. The full API suite passes on the final commit. | – |
| T30 | fe | FE | Full review and live browser fixes (user request 2026-11-19) | `po-wizard-summary.tsx`, `use-supplier-currency-sync.ts`, `submit-dialog.tsx`, wizard supplier step warehouse field, `approval-policy-page.tsx` | `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-F05, FS09, FT02, FF | S09-F1 summary shows charge treatment, Non-PPN, and no-additional-charges. S10-F1 reuses `PurchaseOrderSupplierOption`. S14-F1 holds confirmation while the policy query fails. AC27 inactive saved warehouse shows a readable label, a specific message, and `aria-invalid`. AC34 Indonesian validation, no native bubble. Tests first; web gate and UI green; browser recheck. | – |

### Contract and rollout notes

- N1. Deploy the policy storage without changing the effective mode. Keep the existing PO settings response strict. Restore the supplier-name trigram index for substring search.
- N2. Acquire the policy lock before the PO lock. Check replay before rejecting a missing or stale policy revision. Require a revision for new submits after the first runtime mode change. T7 adds a deployment flag for runtime policy writes, default off. Reject policy writes while off. Keep policy reads and submissions operational. Enable writes only after every API and the web client support revisions. A save with the same mode has no history or revision effect.
- N3. Keep draft and WO queries independent. “Semua kategori” queries only the viewer's authorized categories. Map “Terbuka” and “Semua” to the new explicit PO scopes. Keep the existing API default.
- N4. Use separate BE and FE worktrees after contract lock. Integrate both tracks before release.

## Pipeline gates

| Phase | After | Gate | Required before |
|---|---|---|---|
| O6 BE | T10 | Gemini CODE review of the settled BE branch with `backend-code-review` | T11 and T24 |
| O6 FE | T16 | Gemini CODE review of the settled FE branch with `frontend-code-review` | T23 and T24 |
| O7 baseline | T24 and T17 | `backend-verify`, `frontend-verify`, and `bun scripts/check-parity.ts --strict` on the integrated branch | O7 CODE review |
| O7 CODE | O7 baseline | Gemini whole-branch CODE review with both review checklists | T18 and O7b QA |
| O7b QA review | T19–T21 | Gemini reviews the QA evidence and disposition of findings | T22 |
| O8 final | T22 | Apply the `branch-finish` verification rule to the final commit | End stop before push |

## Ownership

| Track | Position | Branch | May write |
|---|---|---|---|
| contract | ARC | Main feature branch | Prisma schema, migrations and migration test named in T4, shared Purchase contracts, permission registry and its tests |
| be | BE | `feature/purchase-flow-simplify-be` from the contract SHA | Purchase API and its tests, API env schema, and example env for the rollout flag. No QC source changes. |
| fe | FE | `feature/purchase-flow-simplify-fe` from the contract SHA | Purchase feature, Purchase and system settings routes, web layout, RBAC permission scopes, generated route tree, and web tests |
| docs | ARC | Main feature branch | Module docs, PRD row, Postman, and ledger |
| qa | QA | Main feature branch | QA report and review evidence |

## Execution Context

- Execution mode: `1` (start bundle approved by the user)
- Transport: `orca` for workers, `cli` for read-only reviews
- Orchestrator: `Codex` (this session); from the finish phase `Claude Code` (Claude Opus), after the Codex hand-off
- Doc author: `Codex`
- Doc reviewer: `agy:gemini-4-hydrogen-high`, effort `high`
- Main executor (contract): `codex:gpt-6.2-sol`
- BE executor: `claude:sonnet`, effort `medium`
- FE executor: `claude:sonnet`, effort `medium`
- Code reviewer: `agy:gemini-4-hydrogen-high`, effort `high`, through round 6; from the finish phase `codex:gpt-6-luna`, effort `medium` (user choice, 2026-11-19)
- Review cap: `5 per stage` (user choice)
- Finish: `stop before push`
- GitHub tracking: `no`
- Browser QA: approved by the user for the local app with test data.
- Team mode: `solo`
- Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael
- QA report: `docs/qa/2026-11-19-purchase-flow-simplify.md` (27 Purchase examples and 16 Purchase rules; seven QC examples as boundary evidence)
- Base commit: `a744a8d4430ada3a0085878f226d98684b9d4d1f` (merge base with origin/main at startup)
- Contract SHA: `bb46653a0c70f3df181e50a57f59dd91e844bf74`
- Fork SHA: `bb46653a0c70f3df181e50a57f59dd91e844bf74`
- Environment per track:
  - Contract: `flamboyan_purchase_flow_contract` (Redis 10), `flamboyan_purchase_flow_contract_test` (Redis 11; Redis 14 from T29, because the DRP repo tests also flush Redis 11), API port 3300.
  - BE: `flamboyan_purchase_flow_be` (Redis 12), `flamboyan_purchase_flow_be_test` (Redis 14), API port 3301.
  - FE: Vitest; isolated API is not needed for the track tests.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T2 | Codex | `1ac156333` → `8e8a7fb38` | Review mockup and requirements | PASS | [Ready note](../modules/purchase/flow-simplify/README.md#ready) |
| self-review ARC | T5 | Codex | `8e8a7fb38` → plan draft | Review contract, screen consumers, and task links | PASS | This plan |
| reviewer probe | – | AGY 1.5.9 / Gemini Hydrogen High | `4322e9558` (detached scratch) | Plan mode and sandbox with file-write and shell-write probes | PASS | Both permissions auto-denied; the scratch worktree stayed clean. |
| review-DESIGN | r1 | AGY / Gemini Hydrogen High | `4322e9558` | Read-only bundled DESIGN review | REVISE, 2 high and 5 medium | [Review and dispositions](../reviews/2026-11-19-purchase-flow-simplify-design-r1.md) |
| review-DESIGN | r2 | AGY / Gemini Hydrogen High | `af8066f7f` | Read-only DESIGN delta review | APPROVED, no open high or medium findings | [Review](../reviews/2026-11-19-purchase-flow-simplify-design-r2.md) |
| review-PLAN | r1 | AGY / Gemini Hydrogen High | `e41a7b6c4` | Read-only bundled PLAN review | REVISE, 2 high and 1 medium | [Review and dispositions](../reviews/2026-11-19-purchase-flow-simplify-plan-r1.md) |
| review-PLAN | r2 | AGY / Gemini Hydrogen High | `a38876d85` | Read-only PLAN delta review | APPROVED, no open high or medium findings | [Review](../reviews/2026-11-19-purchase-flow-simplify-plan-r2.md) |
| worker probe | ARC | Codex gpt-6.2-sol | `fc9590b0b` → `a2deb6976` (disposable) | Orca worker_start and worker_done | PASS | Dispatch `ctx_2a11c14cbf5c`, both probe commits and clean status |
| worker probe | BE and FE | Claude Sonnet Medium | `ee9557aec` → `09108adaa` (disposable) | Orca worker_start and worker_done | PASS | Dispatch `ctx_2756201af0de`, both probe commits and clean status |
| baseline | T4 | Codex coordinator | `5d3fb519c` | Bun pin, migration deploy on both contract databases, Prisma generate, shared gate, API gate, API declaration build, web typecheck, and parity | PASS | Initial web typecheck read API source because RPC declarations had not been built. API build plus retry passed. Parity: 0 errors, 0 warnings. |
| task | T4 | Codex gpt-6.2-sol | `e9bd63e56` → `bb46653a0` | Prisma validate/generate, both migration deploy/status checks, migration tests, shared and API gates, API build, web typecheck, parity | PASS | RED shared and migration first; GREEN migration suite 264 passed and 3 existing skips; shared gate 1,415 passed. Dispatch `ctx_b3e1075e5b86`. |
| hand-off ARC | T6 | Codex coordinator | `bb46653a0` | Lock contract and fork BE/FE from the same SHA | PASS | Both tracks use the locked Purchase schemas and permission registry. |
| launch | T7–T10 | Claude Sonnet Medium | `bb46653a0` | Orca worker-start on the BE track | READY | Run `run_a40585f3716a`, dispatch `ctx_7cb2b4330b7a`. Frozen install, both migration deploys, and API build passed. |
| launch | T12–T16 | Claude Sonnet Medium | `bb46653a0` | Orca worker-start on the FE track | READY | Run `run_a40585f3716a`, dispatch `ctx_d9cf73e30405`. Frozen install and API declaration build passed. |
| task | T7–T9 | Claude Sonnet Medium | `bb46653a0` → `1be24470c` | Settings, submit policy, ready WO and list regression tests | PASS | Settings 14 fail → 20 pass; submit 12 fail → 16 pass; WO 10 fail → 10 pass; PO scopes 3 fail → 92 pass. |
| self-review BE | T10 | Claude Sonnet Medium | `1be24470c` → `b6e38fde7` | API gate, Purchase suite and track security scan | PASS | 887 Purchase tests passed; security scan passed on 47 files. Evidence is on the BE branch. |
| review-CODE BE | r1 | AGY / Gemini Hydrogen High | `b6e38fde7` | Read-only full BE patch | APPROVED, no high or medium findings | [Review and dispositions](../reviews/2026-11-19-purchase-flow-simplify-code-be-r1.md) |
| task | T8 review follow-up | Claude Sonnet Medium | `b6e38fde7` → `bc57b1dfa` | Focused held-lock race suite and API typecheck | PASS | Two actual submissions finish while a separate transaction holds the shared lock. 16 pass, 0 fail; test-only. Dispatch `ctx_4a45d53c7a8e`. |
| review-CODE BE | r2 | AGY / Gemini Hydrogen High | `bc57b1dfa` | Read-only test-only delta | APPROVED, no high or medium findings | [Review](../reviews/2026-11-19-purchase-flow-simplify-code-be-r2.md) |
| hand-off BE | T11 | Codex coordinator | `bc57b1dfa` | Accept settled backend track with independent CODE review | PASS | Eligible for integration after FE hand-off. |
| task | T12–T15 | Claude Sonnet Medium | `bb46653a0` → `b2244fdcc` | Web gate and affected UI tests | PASS | RED logs retained locally. Logic: 2,879 tests. UI: 589 tests. Includes Draf & WO, the wizard, and Pengaturan System. |
| self-review FE | T16 | Claude Sonnet Medium | `b2244fdcc` → `f9649d603` | Web gate, security scan, and parity | PASS | Parity reported an orphan system-settings warning. Check the backend policy and ready-WO routes after integration. Orca accepted dispatch `ctx_d9cf73e30405` with task `task_d2daba5064dc`. |
| review-CODE FE | r1 | AGY / Gemini Hydrogen High | `f9649d603` | Read-only FE patch and canonical verify greps | CHANGES REQUESTED | [Review and dispositions](../reviews/2026-11-19-purchase-flow-simplify-code-fe-r1.md). |
| launch | FE correction | Claude Sonnet Medium | `f9649d603` | Orca follow-up for O6 fixes | READY | Task `task_2fe5e3c4bef9`, dispatch `ctx_9a3a2e8fa32c`. |
| task | O6 FE correction | Claude Sonnet Medium | `f9649d603` → `592dad1c4` | Web gate, full UI, canonical greps, security scan | PASS | Logic: 2,904 tests. UI: 2,014 tests. Security: 112 files. |
| review-CODE FE | r2 | AGY / Gemini Hydrogen High | `592dad1c4` | Read-only correction delta | CHANGES REQUESTED | [Review and dispositions](../reviews/2026-11-19-purchase-flow-simplify-code-fe-r2.md). |
| launch | FE delta correction | Claude Sonnet Medium | `592dad1c4` | Orca follow-up for remaining review and strict parity | READY | Task `task_c79616f893d7`, dispatch `ctx_39163f4a6d83`. |
| task | O6 FE delta correction | Claude Sonnet Medium | `592dad1c4` → `823e42856` | Web gate, full UI, canonical greps, security scan, strict parity | PASS | Logic: 2,907 tests. UI: 2,020 tests. Strict parity: 0 errors, 0 warnings. |
| review-CODE FE | r3 | AGY / Gemini Hydrogen High | `823e42856` | Read-only FE delta review | APPROVED | [Review](../reviews/2026-11-19-purchase-flow-simplify-code-fe-r3.md). |
| hand-off FE | T23 | Codex coordinator | `823e42856` | Accept settled frontend track | PASS | Ready for local integration. |
| task | T24 | Codex coordinator | `cdfe39c1d` → `992f56444` | Merge approved BE and FE branches locally; verify both approved tips are ancestors | PASS | BE merge `5013fbd5a`, FE merge `992f56444`. |
| task | T17 | Codex coordinator | `992f56444` → `4cd7dbfbe` | Sync module docs, PRD and Postman. Run `postman:validate` and diff check. | PASS | The collection parsed locally. |
| hand-off ARC | T18 | Codex coordinator | `4cd7dbfbe` | Run integration gates on the approved tracks and records | READY | O7 baseline. |
| O7 baseline | Backend integration suite | Codex coordinator | `aa9618739` | Full backend verify | FAIL | The exact Act As guard inventory omitted the new, guarded approval policy write. Preserve the guard and update its expected route set. |
| launch | Backend integration correction | Claude Sonnet Medium | `bc57b1dfa` | Orca follow-up for the Act As route test | READY | Dispatch `ctx_cc225f0e089d`. The BE worker uses its isolated test resources. |
| task | O7 backend guard test correction | Claude Sonnet Medium | `bc57b1dfa` → `6e809350a` | Focused Act As route suite and API typecheck | PASS | RED 83 pass, 1 fail. GREEN 87 pass, 0 fail. Test-only. |
| review-CODE BE | O7 delta | AGY / Gemini Hydrogen High | `6e809350a` | Read-only test and route review | APPROVED | [Review](../reviews/2026-11-19-purchase-flow-simplify-code-be-o7.md). |
| task | O7 evidence sync | Claude Sonnet Medium, BE and FE | `4e3d14749`, `7633ed8a7` | Merge evidence-only updates and rerun the integrated scan | PASS | security-quality: PASS (142 changed files, 2 security scope(s)). No production or test change. |
| O7 baseline | Backend gates | Codex coordinator | `9f66bdbdf` plus evidence and docs only | Full backend verify | PASS | API suite: 6,167 pass, 0 fail. Shared: 1,415 pass. Backend, web types, parity, and security passed. |
| O7 baseline | Migration suite | Codex coordinator | `8ed3498e3` | Integrated `test:migration` | FAIL | 262 pass, 3 existing skips, 2 failures. PO planner harness did not inject the new `listStatusFilter` helper. |
| launch | O7 migration test correction | Claude Sonnet Medium | `4e3d14749` | Orca follow-up for the Purchase planner harness | READY | Dispatch `ctx_dcf160e0c524`, task `task_959ce90ac6ed`. Retain EXPLAIN and equivalence assertions. |
| O7 baseline | Frontend gates | Codex coordinator | `1c726c0d9` | Web check, logic, UI, production build, route tree, canonical greps, strict parity | PASS | 2,907 logic and 2,020 UI tests passed. Two convention warnings in unchanged files. Strict parity: 0 errors, 0 warnings. |
| task | O7 planner harness | Claude Sonnet Medium | `aa117e679` | Restored production helper injection and compared results with the reference query | FAIL | 263 pass, 3 existing skips, 1 fail. Selective search scans 20,000 PO rows. Implementation needs correction. |
| launch | O7 selective search correction | Claude Sonnet Medium | `aa117e679` | Orca follow-up for production planner regression | READY | Dispatch `ctx_c500093730ed`, task `task_018660d28ea8`. Keep exact result and scan assertions. |
| task | O7 PO search correction | Claude Sonnet Medium | `aa117e679` → `6d2b45611` | Planner checks, migration suite, Purchase tests, API gate, security scan | PASS | Selective PO search avoids the 20,000-row scan. Migration 265 pass, 3 existing skips. Purchase tests 887 pass. |
| review-CODE BE | O7 planner delta | AGY / Gemini Hydrogen High | `6d2b45611` | Read-only SQL and measured planner review | APPROVED | [Review and low findings](../reviews/2026-11-19-purchase-flow-simplify-code-be-planner.md). |
| task | O7 final evidence sync | Claude Sonnet Medium, BE and FE | `12c8350ee`, `d49955b74` | Merge both evidence-only updates and repeat the integrated scan | PASS | security-quality: PASS (144 changed files, 2 security scope(s)). |
| O7 baseline | Final integrated gates | Codex coordinator | `2668eccbb` | Full backend and frontend verification, migration suite, strict parity | PASS | API 6,167 pass; shared 1,415 pass; migrations 265 pass, 3 existing skips; web logic 2,907 and UI 2,020 pass; production build passed; security 144 files, 2 scopes; strict parity clean. |
| review-CODE branch | O7 r1 | AGY / Gemini Hydrogen High | `56e3c9ecb` | Read-only integrated patch in ten partitions | CHANGES REQUESTED | [Review and dispositions](../reviews/2026-11-19-purchase-flow-simplify-code-branch-r1.md). |
| launch | O7 frontend correction | Claude Sonnet Medium | `d49955b74` | Orca follow-up for integrated CODE findings | READY | Dispatch `ctx_e89c505b077b`, task `task_c013712de821`. |
| task | O7 FE correction | Claude Sonnet Medium | `d49955b74` → `54e6a7d0f` | Web gate, full UI, security scan, frontend greps, strict parity | PASS | 2,917 logic and 2,054 UI tests passed. |
| review-CODE branch | O7 r2 | AGY / Gemini Hydrogen High | `54e6a7d0f` | Read-only frontend correction delta | APPROVED | O7-F1–O7-F10 closed. See [review and coordinator finding](../reviews/2026-11-19-purchase-flow-simplify-code-branch-r2.md). |
| launch | O7 draft reload correction | Claude Sonnet Medium | `54e6a7d0f` | Orca follow-up for retained form values during failed reload | READY | Dispatch `ctx_ee7f01587b03`, task `task_396857049cf4`. |
| task | O7 draft reload correction | Claude Sonnet Medium | `54e6a7d0f` → `bf21a05d3` | Focused logic and UI, typecheck, greps and security | PASS | Three RED tests. GREEN 773 logic and 678 UI tests. |
| review-CODE branch | O7 r3 | AGY / Gemini Hydrogen High | `bf21a05d3` | Read-only reload delta | APPROVED | O7-F11 closed. [Review](../reviews/2026-11-19-purchase-flow-simplify-code-branch-r3.md). |
| task | T1 | Codex SA | `1ac156333` → `8e8a7fb38` | Record approved Purchase discovery, combined WO and draft list, and four wizard steps | PASS | [Ready note](../modules/purchase/flow-simplify/README.md#ready). |
| hand-off SA | T3 | Codex SA | `8e8a7fb38` | Hand requirements and UI to ARC | PASS | Design and plan review completed before contract work. |
| O7 baseline | Final frontend verification | Codex coordinator | `88f2cb71c` | Web gate, full UI, production build, route tree, greps, strict parity, security | PASS | 2,917 logic and 2,058 UI tests passed. Security 150 files, 2 scopes. API and shared source match the earlier full integrated gate. |
| hand-off ARC | T18 | Codex coordinator | `88f2cb71c` | Hand verified code, specs, and evidence to QA | PASS | O7 CODE rounds 2 and 3 approved the final code deltas. |
| launch | T19–T21 | Codex QA | `505b6bd21` | Orca local browser QA and acceptance evidence | READY | Dispatch `ctx_c9497062d984`, task `task_94ab69e39d56`. Synthetic QA data only. |
| launch | O7 layout correction | Claude Sonnet Medium | `37e618ea5` | Align the Purchase screens with the binding floorplans and full-width page layout | READY | User identified a layout mismatch during QA. Dispatch `ctx_efcc111ac2de`, task `task_f6e08373ec5f`. Review and repeat visual checks on the corrected code. |
| task | T19–T21 | Codex QA | `d8319efdc` | Local browser, HTTP, and white-box acceptance review | FAIL | Q1: the wizard saved on step-three Lanjut in both draft entry paths. [QA report](../qa/2026-11-19-purchase-flow-simplify.md). |
| hand-off | Q1 | Codex coordinator | `d8319efdc` | Send confirmed browser defect to the FE owner | READY | Message `msg_fa09e3ca81b0` to layout dispatch `ctx_efcc111ac2de`. Retest with native browser events after the correction. |
| task | O7 layout and Q1 correction | Claude Sonnet Medium | `37e618ea5` → `a658bf7a0` | Web gate, full UI, greps, strict parity, and track security | PASS | 2,917 logic and 2,073 UI pass. Code correction for native Chrome submit remains subject to QA retest. |
| review-CODE branch | O7 r4 | AGY / Gemini Hydrogen High | `a658bf7a0` | Layout and wizard save gate delta | APPROVED | [Review](../reviews/2026-11-19-purchase-flow-simplify-code-branch-r4.md). |
| launch | Q1 and layout retest | Codex QA | `a9c9f7bb1` | Real-browser wizard save and desktop/mobile layout | READY | Dispatch `ctx_18f5bd83aa01`, task `task_5a5c844bf6ec`. |
| task | T19–T21 layout retest | Codex QA | `6fbaef66a` → `6caf1c9ba` | Native wizard retest and desktop/mobile layout review | FAIL | Q1 passes. Q2 mobile anchor clearance and Q3 mobile stepper overflow remain medium findings. [QA report](../qa/2026-11-19-purchase-flow-simplify.md). |
| launch | T25 | Claude Sonnet Medium | `a658bf7a0` | Correct PO header inset, mobile anchors, and wizard stepper overflow | READY | Dispatch `ctx_0bdb8f00b1b2`, task `task_8f025aec9dd8`. Coordinator will retest the browser findings. |
| launch | T25 comment standard | Claude Sonnet Medium | `9e13151fe` | Shorten a header comment to the repository writing standard | READY | Follow-up dispatch `ctx_fcc7f0ac2859`, task `task_4ba34b62411e`; comment-only. |
| review-CODE branch | O7 r5 / T25 | AGY / Gemini Hydrogen High | `4ed5c687d` | Review the post-QA FE layout correction delta | APPROVED | No high or medium findings. Two low notes accepted for Purchase-only scope and browser verification. [Review](../reviews/2026-11-19-purchase-flow-simplify-code-branch-r5.md). |
| task | T25 | Claude Sonnet Medium | `a658bf7a0` → `4ed5c687d` | Correct sticky header inset, mobile anchor clearance, and stepper overflow | PASS | FE gate: 2,917 logic and 2,073 UI tests; strict parity and security passed. Coordinator retest: 52 PO detail UI tests passed on `4ed5c687d`. |
| merge | O7b T25 FE correction | Codex coordinator | `4ed5c687d` → `830b35304` | Merge the approved FE delta | PASS | Four FE files merged after O7 r5 approval. |
| launch | T19–T21 T25 retest | Codex QA | `830b35304` | Retest PO header geometry, mobile anchors, and wizard overflow | READY | Task `task_140bc868c0be`, dispatch `ctx_e7fd724e084e`. The prior attempt closed during interruption. |
| task | T19–T21 T25 retest | Codex QA | `830b35304` → `5d0a6d458` | Native retest of PO header geometry, mobile anchors, and wizard overflow | PASS | Q2 and Q3 closed. [QA report](../qa/2026-11-19-purchase-flow-simplify.md). |
| task | T26 | Codex coordinator | `5d0a6d458` → `6fd85366e` | Footer width; desktop 1368 × 900 and mobile 390 × 844 screenshots | PASS | Q4 closed. Integrated scan `security-quality: PASS (158 changed files, 2 security scope(s))`, recorded in `69cdb9700`. |
| review-CODE branch | O7 r6 / T26 | AGY / Gemini Hydrogen High | `69cdb9700` | Read-only footer width delta | APPROVED | Two low notes; footer padding accepted, record sync fixed. Output file missing; record from the hand-off. [Review](../reviews/2026-11-19-purchase-flow-simplify-code-branch-r6.md). Lesson: L194 (renumbered from L193 after the main merge). |
| merge | origin/main | Codex coordinator | `69cdb9700` → `7eaf3c710` | Merge `79c87c4f7` without conflict | PASS | Branch patch-id before and after the merge is identical (`16b609eb`). Migration order holds: `20261119041503` sorts after main's `20261118080000`. |
| hand-off | Finish | Codex → Claude Code (Claude Opus) | `7eaf3c710` | Records, final gates, and branch-finish | READY | User stopped Codex during the backend suite. `.env.test` matches the original. Roster from here: Sonnet executors, `codex:gpt-6-luna` reviewer. |
| verify | Final gates | Claude Code (Claude Opus) | `7eaf3c710` | Bun pin, Prisma validate, test migrate status, API gate, shared gate, web gate, web UI, web build, strict parity, Postman, security, lessons, API suite, migration suite, arch with `ARCH_ONLY=1` | FAIL | Branch-owned checks pass. Web logic: 5 of 3,002 tests fail. Web UI: 2 of 2,097 tests fail. The same 7 tests fail on `origin/main` `79c87c4f7` (from `03bf46caf` and PR #354). API: 6,286 pass, 1 fail; SSO 429 window test passes 3 of 3 alone (main-owned file, no lesson: not a branch incident). Migrations 265 pass, 3 skips. Security PASS (158 files, 2 scopes). |
| decision | T27, T28 | User | `6724f87d8` | End-stop answers | READY | Fix the 7 main-inherited web tests on this branch. Fix Q5 now. Black-box sign-off waits for both. |
| task | T27 | Claude Sonnet (subagent) | `2afc7c86e` → `39a4be5f5` | Footer sticky inset; coordinator browser check at 1368 × 600 and 390 × 600 mid-scroll | PASS | Gap 0 at both widths. Q5 closed. [QA report](../qa/2026-11-19-purchase-flow-simplify.md). |
| task | T28 | Claude Sonnet (subagent) | `39a4be5f5` → `a1850465f` | RED 7 tests, GREEN 95 of 95 in the touched files; web gate, UI, parity, security | PASS | Lesson: L193 from main (this branch's twin was dropped at the main merge). Docs panel now shows one parameter table per catalog endpoint, from main's OpenAPI change. |
| docs | SSO AC25 and FE security note | Claude Code (Claude Opus) | `a8d52d7cb` | Five DRP keys; T27 and T28 scan `security-quality: PASS (167 changed files, 2 security scope(s))` | PASS | `docs/modules/sso/api.md:95` keeps its dated change row. |
| review-CODE branch | O7 r7 / T27, T28 | Codex `gpt-6-luna` | `a8d52d7cb` | Read-only delta review | APPROVED | One low note accepted. [Review](../reviews/2026-11-19-purchase-flow-simplify-code-branch-r7.md). |
| verify | Web gate after T28 | Claude Code (Claude Opus) | `a8d52d7cb` | Web gate, `test:ui`, strict parity | PASS | Logic 3,002 of 3,002; UI 2,097 of 2,097; parity 0 error. |
| verify | API suite rerun | Claude Code (Claude Opus) | `a8d52d7cb` (no `apps/api` or `packages/shared` change since `7eaf3c710`) | Full serial API suite | FAIL | 6,286 pass, 1 fail: `sso-session.queue.test.ts:462` got `timeoutMs` 4999, not 5000 (`deadline - Date.now()`, main `fda091832`). Passes 3 of 3 alone. The first run's SSO 429 failure did not repeat. Both are main-owned clock flakes; see L183. |
| decision | T29, black box | User | `ddc5ced2c` | End-stop answers | READY | Fix the two SSO flakes on this branch. Black-box sign-off: `ya`. |
| task | T29 | Claude Sonnet (subagent) | `4b09f82d8` → `cde991453` | RED `timeoutMs` 4994 with a 5 ms resolver, GREEN 126 pass 5 of 5 runs; API gate | PASS | Clock pinned in `sso-session.queue.test.ts`. The 429 test change had no proven cause. |
| fix | T29 root cause | Claude Code (Claude Opus) | `cde991453` → `60a79f409` | DRP `spirula-be` tests FLUSHDB Redis 11, overlapping this suite | PASS | Restored the 20-request 429 test. Gitignored `apps/api/.env.test` moved to `REDIS_DB=14`. Index 13 holds a live queue; not used. No new lesson: L031. |
| review-CODE branch | O7 r8 / T29 | Codex `gpt-6-luna` | `60a79f409` | Read-only delta review | APPROVED | No finding. [Review](../reviews/2026-11-19-purchase-flow-simplify-code-branch-r8.md). |
| verify | Final API gate and suite | Claude Code (Claude Opus) | `60a79f409` | API gate; full serial API suite on Redis 14 | PASS | 6,287 pass, 0 fail. Web gate at `a8d52d7cb` stays valid: later commits change only API tests and docs. |
| qa | Black-box sign-off | User | `a8d52d7cb` | User check of the local app | PASS | [QA report](../qa/2026-11-19-purchase-flow-simplify.md) Result: PASS. |
| decision | Full review | User | `6f70f2ce9` | Full code review and live browser test request | READY | Reviewer: Codex `gpt-6-luna`, effort high, all slices (user choice; breaks rule 0 for the Codex-built contract slices). Browser: all UI ACs end to end. |
| review-CODE full | r1 (15 slices) | Codex `gpt-6-luna` | `6f70f2ce9` | Read-only slices of at most 10 files | REVISE | 11 APPROVED, 4 REVISE. S03-F1 false positive; S04-F1, S06-F1 low; S11-F1 pre-existing; S09-F1, S10-F1, S14-F1 accepted. [Review](../reviews/2026-11-19-purchase-flow-simplify-code-full-r1.md). |
| qa | Full live E2E | Claude Sonnet QA (subagent) | `6f70f2ce9` | Orca browser CLI, all UI ACs, QA database | PASS | All in-scope ACs pass; AC27 and AC34 defects (Q6, Q7). [QA report](../qa/2026-11-19-purchase-flow-simplify.md). |
| task | T30 | Claude Sonnet (subagent) | `d133f3945` → `018555870` → `2c8f2e678` → `c9c9901bc` | RED/GREEN per fix; web gate, UI, parity, security each round | PASS | S09-F1, S10-F1, S14-F1, Q6, Q7, then R2-F1..F3, R3-F1..F2. Lessons: L195, L196, L197. |
| review-CODE full | r2–r4 | Codex `gpt-6-luna` | `018555870`, `2c8f2e678`, `c9c9901bc` | Read-only delta reviews | APPROVED | r2 REVISE (3 medium), r3 REVISE (2 medium), r4 APPROVED. |
| verify | Web gate after T30 | Claude Code (Claude Opus) | `c9c9901bc` | Web gate, `test:ui`, strict parity, security; browser rechecks | PASS | Logic 3,002; UI 2,108; parity 0 error; `security-quality: PASS (176 changed files, 2 security scope(s))`. API unchanged since `60a79f409` (6,287 pass). |
| qa | Black-box sign-off renewed | User | `c9c9901bc` | User check after T30 | PASS | Answer `ya`. |
| merge | origin/main (17 commits) | Claude Code (Claude Opus) | `739748e16` → `b086d6665` | Conflicts in three T28 files and `docs/lessons/README.md` | PASS | Took main's integration docs and DRP panel fixes (six `drp:` keys). Dropped this branch's twin lesson L194 for main's L193; renumbered the reviewer-output lesson L193 → L194 (L118). SSO docs now say six DRP keys. No new migration from main. |
| verify | Full verify after the main merge | Claude Code (Claude Opus) | `b086d6665` | Bun pin, Prisma, migrate status, API, shared, and web gates, web UI, web build, strict parity, Postman, security, lessons, API suite, migration suite, commit messages | PASS | API 6,330 pass, 0 fail; migrations 265 pass; web logic 2,998, UI 2,099; `security-quality: PASS (175 changed files, 2 security scope(s))`. Code patch excluding the four T28 files equals the r4-approved patch (patch-id `2aeeeaef`); those files now match main. Approval r4 stays valid (rule 4). |
