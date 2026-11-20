# Plan: Purchase Order Tracking

Date: 2026-11-18 · Branch: `feature/purchase-order-tracking` · Tier: Full

Module: [Purchase Order Tracking](../modules/purchase/tracking/README.md)

## Change brief

- Add supplier production progress and split shipments for issued Import, Local and Fragrance POs.
- Show PO Item quantities, manual ETA, actual arrival and QC supplier coverage. Preserve missing tracking data on historical POs.
- Protect tracking data and commands with separate grants and the existing PO category scope. Preserve prior PO and QC responses.
- Keep completed PO corrections auditable. Keep cancelled PO history read-only.
- Use manual entry for active records at rollout. Keep workbook migration, sync and export outside this release.
- Design: [UI](../modules/purchase/tracking/ui.md), [API](../modules/purchase/tracking/api.md), [data](../modules/purchase/tracking/data.md) and [flow](../modules/purchase/tracking/flow.md).

Design review: [APPROVED on `e72ffaca3`](../reviews/2026-11-18-purchase-order-tracking-design-r2.md).

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
| --- | --- | --- | --- | --- |
| SA | Solo session | T1–T3 | Ready and requirements self-review are recorded | ARC |
| ARC | Solo session | T4–T6, T18–T19 | Contract is locked. After integration, records and Postman match shipped scope | BE, FE, then QA |
| BE | Solo session, Claude Sonnet executor | T7–T11 | Backend tests, typecheck and review pass at the track SHA | ARC |
| FE | Solo session, Claude Sonnet executor | T12–T17 | Frontend tests, typecheck and review pass at the track SHA | ARC |
| QA | Solo session, user signs black box | T20–T23 | QA report, final gates and sign-off are recorded | User |

Run final `backend-verify` and `frontend-verify` in `branch-finish`. Keep isolated PostgreSQL and Redis slots for the contract and backend tracks. A single controller owns each test-store slot.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | docs | SA | discovery and UI requirements | `docs/modules/purchase/tracking/README.md`, `docs/modules/purchase/tracking/ui.md` | `feature-discovery`, `module-documentation` | BR1–BR30 | Ready recorded. Check AC1–AC42 against the module requirements. | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | BR1–BR30 | Match all ACs to rules and screens. Record `self-review SA`. | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Discovery commit `36236bf1a`, verified UI requirements and reviewed module design handed to ARC. | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<timestamp>_purchase_order_tracking/migration.sql`, `packages/shared/src/purchase/tracking/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permission-levels.ts` | `backend-database`, `backend-module`, `backend-auth`, `backend-testing` | D03, D06, D11–D14, H06, S01, S05, S11, S17, S22 | Red shared schema tests for write bounds, dates and action data. Run `bun run --cwd packages/shared test src/purchase/tracking/`. Generate reviewable migration SQL. Verify schema constraints before and after migration on the isolated test database. Run isolated migration deploy/status, Prisma validate/generate, the migration suite, `bun run --cwd packages/shared gate`, `bun run check:parity` and `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. See N1. | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan`, `module-documentation` | H06 | Match endpoint consumers, paths, owners and acceptance coverage. Record `self-review ARC`. | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Record contract and fork SHA. Confirm per-track database names, Redis indexes and ports from O3 before hand-off. | T4 |
| T7 | be | BE | schema, read service | `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/purchase-tracking.test.ts`, `apps/api/src/test/purchase/tracking/tracking.read.test.ts` | `backend-dev-flow`, `backend-module`, `backend-auth`, `backend-testing` | D10–D13, H06, S05, S22, L144; BR1, BR3–BR8, BR12, BR18–BR19, BR25–BR26, BR28 | Add child-first tracking cleanup before any test writes tracking rows. Commit migration regression cases from N1. Run `bun run --cwd apps/api test:migration` and red then green `bun run --cwd apps/api test src/test/purchase/tracking/tracking.read.test.ts`. Cover AC1, AC4–AC7, AC9–AC10, AC14, AC20, AC25–AC27, AC31, AC36–AC37, AC39–AC40 and scoped counts. | T6 |
| T8 | be | BE | write service | `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/test/purchase/tracking/tracking.write.test.ts` | `backend-dev-flow`, `backend-database`, `backend-auth`, `backend-testing` | D03, D11–D14, S05, S11–S12, S17; BR2, BR9–BR11, BR13–BR17, BR20–BR23, BR27, BR29–BR30 | Red then green `bun run --cwd apps/api test src/test/purchase/tracking/tracking.write.test.ts`. Run `bun run --cwd apps/api test:migration` on the isolated slot. Verify AC2–AC3, AC11–AC13, AC18–AC19, AC21–AC24, AC28–AC30, AC32–AC34, AC38, AC41–AC42 and AB1–AB3/AB6–AB7. Replay after a tracking revision increment or PO cancellation. Verify the PO version remains unchanged. | T7 |
| T9 | be | BE | controller, routes | `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/modules/application/purchase/purchase.route.ts`, `apps/api/src/test/purchase/tracking/tracking.routes.test.ts` | `backend-dev-flow`, `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H06, S01–S03, S05, S22; BR6, BR11–BR12, BR24 | Red then green `bun run --cwd apps/api test src/test/purchase/tracking/tracking.routes.test.ts`. Cover AC7–AC8, AC15, AC17, AC20, AC34–AC35 and AB4–AB5, plus 401, 403 and applicable errors. Check incompatible tab status and fixed paging order. | T8 |
| T10 | be | BE | self-review | – | `backend-security-review`, `backend-testing` | S01, S05, S11, S17 | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` pass. Record checkpoint and `self-review BE`. | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Approved backend track SHA merged locally. Give evidence and SHA to ARC. | T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/purchase/tracking/`, `apps/web/src/test/purchase/tracking/tracking.service.test.ts`, `tracking.queries.test.ts`, `use.tracking.test.tsx` | `frontend-dev-flow`, `frontend-api-client`, `frontend-testing` | FA02, FT02, FD04; BR6, BR11, BR22 | Red then green `bun run --cwd apps/web test:logic src/test/purchase/tracking/`. Verify canonical contract, mutations, query scope, pagination and invalidation. | T6 |
| T13 | fe | FE | routes and permissions | `apps/web/src/app/(application)/purchase/tracking/`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/purchase/tracking/tracking-access.test.ts`, `apps/web/src/test/purchase/tracking/tracking-search.test.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts` | `frontend-route`, `frontend-auth`, `frontend-testing` | FS01, FU06; BR6, BR11–BR12 | Red then green logic cases for allowed and denied roles, URL guards and search state. Run `bun run --cwd apps/web test:logic src/test/purchase/tracking/ src/test/rbac/permission-scopes.test.ts`. Cover AC7–AC8, AC15, AC20. | T12 |
| T14 | fe | FE | ui and list route | `apps/web/src/features/purchase/tracking/components/`, `apps/web/src/app/(application)/purchase/tracking/index.tsx`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/purchase/tracking/` | `frontend-design`, `frontend-ui`, `frontend-route`, `frontend-testing` | DS-F02, DS-G02, FD04; BR18–BR19, BR24–BR26 | Run `bun run --cwd apps/web test:ui src/test/purchase/tracking/tracking-list.test.tsx`. Run the layout sidebar permission and route tests. Verify active and history scope, no export action, historical labels and load states. Hide the follow-up column on History. Cover AC16, AC26–AC27, AC35–AC37, AC39. | T13 |
| T15 | fe | FE | forms and detail | `apps/web/src/features/purchase/tracking/components/`, `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`, `apps/web/src/test/purchase/tracking/` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-F03–F04, DS-M01, FA02; BR2–BR5, BR8–BR11, BR14–BR17, BR20–BR23, BR27–BR30 | Red then green logic for form conversion and reasons. Run `bun run --cwd apps/web test:logic src/test/purchase/tracking/` and `bun run --cwd apps/web test:ui src/test/purchase/tracking/`. Cover AC3–AC6, AC10–AC14, AC19, AC21–AC25, AC28–AC34, AC37–AC38 and AC40–AC42. Verify stale input and read-only lifecycle actions. Show unavailable shipment data without hiding recorded production. | T14 |
| T16 | fe | FE | self-review | – | `frontend-security-review`, `frontend-testing` | FS01, FD04, FA02 | Affected checks and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` pass. Run warning-only parity before integration and strict parity on the integrated branch. Record `self-review FE`. | T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Approved frontend track SHA merged locally. Give evidence and SHA to ARC. | T16 |
| T18 | docs | ARC | records | `docs/modules/purchase/tracking/`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | H06 | Check links, status, all eight endpoints and authorization in Postman. Run `bun run --cwd apps/api postman:validate`. | T11, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Record merged track SHAs and records commit. Hand to QA. | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-11-18-purchase-order-tracking.md` | `frontend-testing`, `backend-testing` | AC1–AC42 | Include one row per AC. Use the canonical browser flow after the user authorizes UAT. Record user black-box sign-off. | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-11-18-purchase-order-tracking.md` | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | BR1–BR30, AB1–AB7 | Trace each rule and abuse case to source lines and tests. Record strict parity, review evidence and branch CODE verdict. | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Record `self-review QA`, result and finding dispositions. | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-11-18-purchase-order-tracking.md` | none (hand-off) | – | Record QA sign-off and run final verification via branch-finish. Stop before push. | T22 |

- N1. Use the two-phase migration from orchestrator O4. Prove the unique tracking item, positive quantity, same-PO composite references and restricted delete with scratch assertions before and after migration. Save their output for the lock. Flow §6.2 keeps `apps/api/src/` outside the lock. BE adds the committed migration tests and L144 reset order in T7, before any API test inserts tracking rows. Delete change rows and allocations before their tracking parents, then delete the production and shipment records before PO Items and POs.
- N2. Reuse the Purchase category resolver, coverage read path and lock order. Check root PO state before writing any tracking child. Build FE against shared DTOs. Use the existing sidebar `allOf` and category any-of rule for visibility.

## Ownership

| Track | Owner | Worktree / branch | May write |
| --- | --- | --- | --- |
| contract | Claude Sonnet | `feature/purchase-order-tracking` | `apps/api/prisma/`, `packages/shared/src/purchase/tracking/`, shared enum, permission registry, permission dependencies and levels |
| be | Claude Sonnet | `feature/purchase-order-tracking-be` | Tracking API folder, Purchase router, API tracking and migration tests, and shared `apps/api/src/test/setup.ts` cleanup |
| fe | Claude Sonnet | `feature/purchase-order-tracking-fe` | Tracking feature, file routes and frontend tests, sidebar and its placement fixture, permission scope mapping and generated route tree |
| docs | Current Codex session | Feature branch after integration | Module docs, indexes, PRD, Postman and the plan ledger |
| qa | Solo session | Feature branch after records | Branch QA report, review records and QA ledger rows |

## Execution Context

- Execution mode: `1` (approved by the user)
- Transport: `orca`; independent reviews use the read-only CLI transport
- Orchestrator: current Codex session
- Doc author: current Codex session
- Doc reviewer: Claude Code `opus`, effort `high`
- Main executor: Claude Code `sonnet`
- Parallel executors: `be = Claude Code sonnet; fe = Claude Code sonnet`
- Code reviewer: Codex CLI `gpt-6.2-sol`, effort `high`
- Roster update (2026-11-19, user): fix workers `be = Claude Code sonnet; fe = Claude Code sonnet`; code reviewer from FE r20 and branch r1: Codex CLI `gpt-6-luna`, effort `high`
- Review cap: five rounds per stage
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: SA=solo; ARC=solo; BE=solo; FE=solo; QA=solo
- QA report: `docs/qa/2026-11-18-purchase-order-tracking.md`; black box AC1–AC42, white box BR1–BR30 and abuse cases
- Contract SHA: `317b3a7e0a1ff99a5415d68a8f99e9d5e7f1535e`
- Fork SHA: `317b3a7e0a1ff99a5415d68a8f99e9d5e7f1535e`
- Base commit: `732cf3aaf3b8db8b1825cd242435b81e2aa7edf0` (origin/main merged during T4)
- Environment per track: allocated in O3. T6 confirms isolation before worker hand-off.

| Track | Local development DB | Local test DB | Redis development / test | Ports |
| --- | --- | --- | --- | --- |
| contract | `flamboyan_pot_contract` | `flamboyan_pot_contract_test` | 10 / 11 | API 3310 |
| be | `flamboyan_pot_be` | `flamboyan_pot_be_test` | 12 / 13 | API 3311 |
| fe | n/a | n/a | n/a | Vite 3312 |

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| self-review SA | T2 | Codex | `36236bf1a` → `b04ba1d11` | Module scope and traceability check | 0 | 30 rules and 42 cases linked to screens. Matching endpoint consumers. |
| self-review ARC | T5 | Codex | `e72ffaca3` → plan commit | Plan checklist | 0 | Contract first, single-writer paths, scoped tests and full QA traceability. |
| contract | T4 | Claude Sonnet and orchestrator | `b5f3d4545` → `317b3a7e0` | T4 verification and migration catalog checks | 0 | Shared focused 32 pass, shared gate 1450 pass. Both isolated migrations up to date, checksums match. Migration suite 255 pass and 3 existing explicit skips. API and web typechecks passed before the final shipment flags; no app imports tracking yet. Track gates verify consumers. |
| hand-off contract | T6 | Orchestrator | `317b3a7e0` | Isolated slot and worktree assignment | 0 | BE and FE fork the contract SHA. |
| worker start | BE | Claude Sonnet `ctx_47e57f350be8` | `317b3a7e0` | Worktree bootstrap and focused PO coverage baseline | – | Prisma prepared both BE databases. This dispatch alone leases `flamboyan_pot_be_test` and Redis DB 13 for serial API tests. |
| worker start | FE | Claude Sonnet `ctx_6dcdc5252e90` | `317b3a7e0` | Worktree bootstrap and focused PO service and sidebar baseline | – | Frozen install and local API RPC build passed. FE tests use no database or Redis slot. |
| build FE | T12–T15 | Claude Sonnet `ctx_6dcdc5252e90` | `317b3a7e0` → `0a3f7a33f` | Focused Vitest logic and UI | 0 | Worker reported RED/GREEN evidence, 86 logic passes and 77 UI passes. Sidebar and RBAC regressions passed. |
| self-review FE | T16 | Claude Sonnet `ctx_6dcdc5252e90` | `0a3f7a33f` → `6c40d44ab` | Web gate and non-strict parity | 0 | Web architecture 10 pass, typecheck clean, 2966 logic pass. Two expected parity warnings pending API integration. See [FE security evidence](../reviews/2026-11-18-purchase-order-tracking-fe-security.md) in the FE track. |
| build BE | T7–T9 | Claude Sonnet `ctx_47e57f350be8` | `317b3a7e0` → `cce01a194` | Serial tracking tests and migration suite | 0 | Worker reported 95 tracking passes, including 20 route tests. Migration suite reported 267 passes and three existing skips. |
| self-review BE | T10 | Claude Sonnet `ctx_47e57f350be8` | `cce01a194` → `c76aab11f` | API gate, security checkpoint | 0 | API gate on `d0effffd2` reported 31 architecture passes and typecheck success. The route guard fix closed BSEC001. See the backend security evidence in the BE track. |
| continuation BE | T10 | Claude Sonnet `ctx_47e57f350be8` | `c76aab11f` | Bounded shipment facts and completed PO lifecycle regression | – | This worker leases `flamboyan_pot_be_test` and Redis DB 13. Run affected suites serially, then API gate. |
| review-CODE FE | r1 | Codex CLI gpt-6.2-sol high | `317b3a7e0` → `6c40d44ab` | Five read-only review slices | REVISE | Two distinct high findings. Review complete after one evidence-slice retry. [Dispositions](../reviews/2026-11-18-purchase-order-tracking-code-fe-r1.md). |
| fix FE | r1 | Claude Sonnet `ctx_6dcdc5252e90` | `6c40d44ab` | Apply accepted CODE findings and update security evidence | – | Focused logic and UI first. Coordinate the memory-heavy web gate with the BE track. |
| settled BE | T10 | Claude Sonnet `ctx_47e57f350be8` | `c76aab11f` → `f402d9dc1` | Serial tracking tests, API gate, security scan and parity | 0 | Worker reported 98 tracking passes, 31 architecture passes and security PASS. ARC reran parity with zero errors and warnings. The lease is released. AC39's posted reversal awaits QA. |
| review-CODE BE start | r1 | Codex CLI gpt-6.2-sol high | `317b3a7e0` → `f402d9dc1` | Read-only service, routing and test slices | – | Review exact diff from the locked fork. |
| review-CODE BE | r1 | Codex CLI gpt-6.2-sol high | `317b3a7e0` → `f402d9dc1` | Three read-only review slices | REVISE | Scoped read snapshot is the high finding. [Dispositions](../reviews/2026-11-18-purchase-order-tracking-code-be-r1.md). |
| fix BE | r1 | Claude Sonnet `ctx_47e57f350be8` | `f402d9dc1` | Apply accepted CODE findings and update security evidence | – | Worker leases `flamboyan_pot_be_test` and Redis DB 13. App mount and request logger edits are limited to Tracking. |
| review-CODE FE | r2 | Codex CLI gpt-6.2-sol high | `6c40d44ab` → `9d95c072e` | Seven read-only delta slices | REVISE | See [FE R2 dispositions](../reviews/2026-11-18-purchase-order-tracking-code-fe-r2.md). |
| review-CODE BE | r2 | Codex CLI gpt-6.2-sol high | `f402d9dc1` → `100e7aec0` | Four read-only delta slices | REVISE | See [BE R2 dispositions](../reviews/2026-11-18-purchase-order-tracking-code-be-r2.md). The user correction narrowed RPC scope. Lesson L199 records the incident. |
| fix BE | r2 checkpoint | Claude Sonnet `ctx_cd7e9119e0e6` | `100e7aec0` → `cde5b8707` | Focused serial API tests and security scan | 0 | Worker reported 140 focused passes on `f82da5c14` and security PASS on `cde5b8707`. The API gate was killed during conventions under memory pressure. It has no passing result. |
| fix FE | r2 | Claude Sonnet `ctx_129563b0e68a` | `9d95c072e` → `1315e939e` | Web gate, focused UI and non-strict parity | 0 | Worker reported 3076 logic passes, 10 architecture passes, clean typecheck, and 171 UI passes. Non-strict parity reported two warnings before integration. |
| review-CODE FE | r3 | Codex CLI gpt-6.2-sol high | `9d95c072e` → `1315e939e` | Six read-only delta slices | REVISE | Two distinct high findings cover cached data after access denial. See [FE R3 dispositions](../reviews/2026-11-18-purchase-order-tracking-code-fe-r3.md). |
| fix FE | r3 | Claude Sonnet `ctx_3268b58e5db2` | `1315e939e` | Apply accepted R3 findings | – | Run focused regression checks. Coordinate the web gate after the API gate. |
| verify BE | r2 retry | Claude Sonnet `ctx_bf659f566fa3` | `cde5b8707` | Standard API gate | – | Retried after the one-minute load fell to 4.93. |
| verify BE | r2 retry result | Claude Sonnet `ctx_bf659f566fa3` | `cde5b8707` | Standard API gate | 1 | Conventions reported zero errors and one existing warning. Architecture reported 30 passes. AC28 timed out. Typecheck did not run. The Finished Goods API suite overlapped this run. |
| verify BE | r2 isolated retry | Claude Sonnet `ctx_f002ca3f69b3` | `cde5b8707` | Standard API gate | – | Wait for the Finished Goods API suite to exit. Check for other heavy runs before starting. Keep the standard timeout. |
| verify BE | r2 retry result | Claude Sonnet `ctx_f002ca3f69b3` | `cde5b8707` | Standard API gate | 1 | Conventions reported zero errors and one existing warning. Architecture reported 29 passes. N1 and AC28 timed out. Typecheck did not run. A web Vitest run overlapped this attempt. |
| verify BE | r2 coordinator retry | Codex | `cde5b8707` | Standard API gate | 1 | FE held its checks. Architecture reported 30 passes. AC28 timed out at 105 seconds with a 60-second limit. Typecheck did not run. |
| fix FE | r3 checkpoint | Claude Sonnet `ctx_3268b58e5db2` | `1315e939e` → `06cb9389f` | Focused logic and UI, typecheck | 0 | Worker reported 315 logic passes, 176 UI passes, and clean typecheck. The web gate started after the API gate exited. |
| verify BE | r2 isolated check | Codex | `cde5b8707` | Satellite permission architecture test file | 0 | Eight tests passed. AC28 passed within the standard timeout. |
| verify BE | r2 gate | Codex | `cde5b8707` | Standard API gate with FE checks held | 0 | Conventions reported zero errors and one existing warning. Architecture reported 31 passes in 95 seconds. Typecheck passed. |
| review-CODE BE | r3 start | Codex CLI gpt-6.2-sol high | `100e7aec0` → `cde5b8707` | Two read-only delta slices | – | Review test changes and security evidence at the verified head. |
| review-CODE BE | r4 | Codex CLI gpt-6.2-sol high | `cde5b8707` → `e0b57325a` | Two read-only delta slices | REVISE | Three medium findings concern snapshot reader identity and verification evidence. [BE R4 dispositions](../reviews/2026-11-18-purchase-order-tracking-code-be-r4.md). |
| fix BE | r4 | Claude Sonnet `ctx_4550b7f5c626` | `e0b57325a` | Focused tests and verification evidence | – | Keep production source unchanged. Bind results to the tested commit. |
| review-CODE FE | r5 | Codex CLI gpt-6.2-sol high | `07f1555a6` → `b294297a5` | Four read-only delta slices | REVISE | Three high findings concern cache and session boundaries. [FE R5 checkpoint](../reviews/2026-11-18-purchase-order-tracking-code-fe-r5.md). |
| continuation approval | CODE | User | `b294297a5` | Continue until approved | Approved | The user approved continuing the CODE review beyond five rounds. Review each repair delta at its committed head. |
| fix FE | r5 | Claude Sonnet `ctx_d5a9fe66da1f` | `b294297a5` | Apply accepted findings for fix-only review | – | Close the access and session findings with their regression tests and security evidence. |
| review-CODE BE | r6 | Codex CLI gpt-6.2-sol high | `68723060f` → `1df4627bc` | Two fix-only delta slices | REVISE | The exact reader PID is proven. Cleanup and reviewed head attribution remain open. [BE R6 dispositions](../reviews/2026-11-18-purchase-order-tracking-code-be-r6.md). |
| review-CODE FE | r6 | Codex CLI gpt-6.2-sol high | `b294297a5` → `087ecf9cd` | Five fix-only delta slices | REVISE | Components passed. Access cache and browser refresh findings remain open. [FE R6 dispositions](../reviews/2026-11-18-purchase-order-tracking-code-fe-r6.md). |
| delivery approval | Finish | User | `feature/purchase-order-tracking` | Finish, push, and open PR | Approved | User authorized the feature branch push and PR after verification and review. |
| fix BE and FE | r6 | Claude Sonnet `ctx_a638953e908e`, `ctx_ca76b1d60f01` | `1df4627bc`, `087ecf9cd` | Apply accepted fixes | – | BE owns test and evidence edits. FE owns the access cache and refresh fixes. Keep heavy verification serial. |
| review-CODE BE | r7 | Codex CLI gpt-6.2-sol high | `1df4627bc` → `bdb47366` | Two fix-only delta slices | APPROVED | No high or medium finding remains. [BE R7 review](../reviews/2026-11-18-purchase-order-tracking-code-be-r7.md). |
| integrate BE | O7 | Codex | `bdb47366` → `1f2150858` | Local no-fast-forward merge | 0 | Approved backend track merged into the feature branch. |
| integrate main | O7 | Codex | `a24f71b6d` → `2c0624b95` | Merge `origin/main` | 0 | Conflicts resolved in the sidebar, route tree, lessons and PRD. |
| integrate FE | O7 | Codex | `435aaff10` → `7710eff79` | Local no-fast-forward merge of the FE track | 0 | FE track at R19 test fix. No FE CODE approval record exists; the R19 fix review is open (Q1, Q2). |
| records ARC | T18 | Codex | `7710eff79` → `f6a4fb933` | `bun run --cwd apps/api postman:validate` | 0 | Module docs, PRD and eight Postman requests. Previous-session report: API gate 6403 pass, strict parity clean, security PASS, migration 267 pass and 3 skips. Not observed in this session. |
| fix FE | O7 | Codex | `f6a4fb933` → `cd69b5a8b` | Web UI suite, build, verify-greps | 0 | `c8e7b2902` keeps api exports in the PO candidate mock. `cd69b5a8b` replaces a deprecated query API in auth bootstrap. Previous-session report: 2103 UI pass. Coordinator code edits; reviewed in branch r1. |
| integrate main | O7 | Codex | `cd69b5a8b` → `14b665aa0` | Merge `origin/main` `e98ada312` | 0 | Includes migration `20261119041503`. Post-merge API gate result was not captured; no claim. |
| integrate main | O7 | Claude Opus | `14b665aa0` → `f118efde8` | Merge `origin/main` `56efb12d4` (PR #366) | 0 | Clean merge; tests and docs only. |
| verify | O7 | Claude Opus | `f118efde8` | Full BE and FE gate script | stopped | Started before the last review round and without a runner row (flow §6.4, L033). Stopped after `check:bun` and 31 arch passes. No result counts. No lesson: L033 covers it. |
| fix contract | L138 | Claude Sonnet | `f118efde8` → `6052f8ef0` | `git mv`, `_prisma_migrations` UPDATE on `flamboyan_pot_contract` and `_test`, `prisma validate`, `migrate status` ×2, `bun test --serial src/test/migration/purchase-tracking.test.ts` | 0 | Migration renamed to `20261119160000_purchase_order_tracking`, now last. Both DBs up to date. 12 pass. No lesson: L138 covers it; its guard is a manual `branch-finish` §1 item. |
| review-CODE FE and branch | r20 and r1 | Codex CLI gpt-6-luna high | `435aaff10`, `14b665aa0` → `6052f8ef0` | Two read-only slices on pinned diffs in `/tmp/purchase-tracking/branch-r1/` | APPROVED, 0 open | Roster changed by the user: workers Claude Sonnet, reviewer Codex luna. First launch exited 1: Codex refused a non-git cwd without `--skip-git-repo-check`. No lesson: one-step slip. [FE r20](../reviews/2026-11-18-purchase-order-tracking-code-fe-r20.md), [branch r1](../reviews/2026-11-18-purchase-order-tracking-code-branch-r1.md). |
| verify | O7 final | Claude Opus | records commit on `6052f8ef0` | Full gate: `check:bun`, API gate, shared gate, strict parity, web gate, web UI, web build, migration suite, API suite, `check:security` (serial) | – | Runner owns `flamboyan_pot_contract_test` and Redis DB 11 until it exits. No other runner on this pair. Result on `936b0ec13`: exit 1. Branch name, commit messages, migration suite, strict parity, web UI, web build, verify-greps and Postman exit 0. `backend-verify`: bun, prisma, migrate, conventions, arch, typecheck and shared pass; API suite 6464 pass, 5 fail, 3 errors; parity, web and security did not run. Web gate exit 2 on TS6133 in `sidebar.config.ts:44`. |
| verify | O7 isolated | Claude Opus | `936b0ec13` | `bun test --serial --timeout 180000` on `material-report.service`, `rm-issuance-order`, `rm-planning.paired-stock.report` alone | 0 | 5, 5 and 6 pass. The 50k test took 133 s alone and 194 s in the full suite. The branch changes no forecast file. Load timeouts, not caused by tracking. No lesson: recorded baseline. |
| fix FE | O7 | Claude Sonnet | `936b0ec13` → `157a5a79b` | Web typecheck; `test:logic src/test/layout` | 0 | Stale merge import removed. tsc clean; 8 files and 200 tests pass. No lesson: L151 covers it. |
| review-CODE branch | r2 | Codex CLI gpt-6-luna high | `936b0ec13` → `157a5a79b` | One read-only slice on pinned inputs | APPROVED, 0 open | [branch r2](../reviews/2026-11-18-purchase-order-tracking-code-branch-r2.md). |
| verify | O7 final web | Claude Opus | records commit on `157a5a79b` | Web gate; `backend-verify --only parity,web,security`; `check:bun` | 0 | On `8d579b594`: web gate conventions 0 error and 3 warnings, arch 10 pass, tsc clean, logic 3332 pass. `check:bun`, strict parity (0 errors), web typecheck and `security-quality: PASS (140 changed files, 2 security scope(s))` against merge base `56efb12d4`. Other steps keep their `936b0ec13` result: `157a5a79b` changes one web file only. |
| close-out | branch-finish §3 | Claude Opus | `8d579b594` | `lessons.ts check` | 0 | Incidents of this session: early gate (L033), migration order (L138), stale merge import (L151), Codex cwd launch (one-step slip), commit with an unchained lessons check (rule in `lessons-learned` step 5). Lessons: none — existing rules cover each. |
| decision | end stop | User | `11aa27d02` | AskUserQuestion | – | UAT in the Orca embedded browser; fix Q4; close Q3 by black box; push and draft PR after QA. |
| fix FE | Q4 | Claude Sonnet | `11aa27d02` → `11e036b8e` (evidence `f6f8fa86f`) | `test:logic` and `test:ui src/test/purchase/tracking`, web typecheck | 0 | RED TypeError, then GREEN. Mutation `return parsed;` failed `expected '1000' to be '1e3'`; restored, 2 of 2 pass. 263 logic and 184 UI pass. No lesson: the finding record was stale since R2; the residual gap was in three routes. |
| review-CODE branch | r3 | Codex CLI gpt-6-luna high | `11aa27d02` → `f6f8fa86f` | One read-only slice on pinned inputs | APPROVED, 0 open | [branch r3](../reviews/2026-11-18-purchase-order-tracking-code-branch-r3.md). |
| verify | final web | Claude Opus | records commit on `f6f8fa86f` | Web gate; `backend-verify --only bun,parity,web,security` | – | Runner uses no database. API steps keep their `936b0ec13` result: later commits change `apps/web` and docs only. |
| qa | T20 | Claude Opus (QA agent) | `05693d9f4` | Black box BB1–BB51 in the Orca embedded browser and a Python harness (`/tmp/purchase-tracking/qa/`), DB `flamboyan_pot_contract` | 0 | 51 PASS, 0 FAIL. BB51 closes Q3 through the real PO amend endpoint. New Q6 (low, FE): list load error after a search change shows the page error, and retry drops the typed search. Coordinator spot-checked BB16, BB34 and BB51 screenshots, and found no password, token or cookie in the evidence. Result PENDING the user black box sign-off. |
| decision | end stop | User | `4a9fe101a` | AskUserQuestion | – | Black box OK. Fix Q6 now. Record the cancelled-PO excess as Q7; rule: a cancelled PO shows no excess shipped quantity. |
| fix FE | Q6 | Claude Sonnet | `4a9fe101a` → `d29a06ceb` | `test:logic` and `test:ui src/test/purchase/tracking`, web typecheck | 0 | RED `expected 'error' to be 'success'`; mutation 1 failed; 266 logic and 184 UI pass. No lesson: QA finding fixed at once. |
| records ARC | Q7 | Claude Opus | `d29a06ceb` → `0a4b64d66` | Module README edit | 0 | BR17 clarified, AC43 added, clarification session 2026-11-20. |
| fix BE | Q7 | Claude Sonnet | `0a4b64d66` → `39528d7b7` | AC43 RED, GREEN and mutation; `bun test --serial src/test/purchase/tracking`; API typecheck | 0 | RED excess 1000; mutation failed; 135 pass. No lesson: user rule clarification. |
| incident | UAT | – | `39528d7b7` | – | – | The UAT API on :3000 and web on :3001 received SIGTERM at 17:55Z. Not from this session or its workers. A session in worktree `purchase-manual-drafts-two-active-drafts-with-on` ran at that time. No lesson: flow §6.4 already limits the :3000 proxy to one worktree. |
| review-CODE branch | r4 | Codex CLI gpt-6-luna high | `4a9fe101a` → `39528d7b7` | One read-only review on pinned inputs | APPROVED, 0 open | [branch r4](../reviews/2026-11-18-purchase-order-tracking-code-branch-r4.md). |
| verify | final | Claude Opus | records commit on `39528d7b7` | `check:bun`, branch and commit checks, `backend-verify` (all default steps), web gate, web UI, web build, verify-greps, Postman | – | Runner owns `flamboyan_pot_contract_test` and Redis DB 11 until it exits. |
| decision | resume | User | `455321260` | – | – | Run UAT in parallel with the DRP worktree; then stop all work; then continue. |
| integrate main | finish | Claude Opus | `455321260` → `3a44ff6f8` | Merge `origin/main` `6f96ef7b4` (PR #369, #370) | 0 | Clean merge; outlet integration only, no purchase file. Tracking migration stays last (L138). |
| incident | QA | – | `3a44ff6f8` | – | – | A restart at about 04:24 deleted `/tmp`, with the first UAT evidence and the review prompts. Review verdicts survive in `docs/reviews/`. Lesson L200 (`1cb69347c`). |
| qa | T20 rerun | Claude Opus (QA agent) | `1cb69347c` | Black box BB1–BB52 in the Orca embedded browser (web :3312, API :3310) and a harness in `.design-board/qa/purchase-tracking/` | 0 | 52 PASS, 0 FAIL. Q6 verified by BB50, Q7 by BB52. 50 screenshots. Coordinator checked BB50 and BB34/BB38/BB52 screenshots and found no secret in the evidence. Observation: a production save with no change writes a revision. |
| verify | final | Claude Opus | records commit on `1cb69347c` | `check:bun`, branch and commit checks, `backend-verify`, web gate, web UI, web build, verify-greps, Postman | – | Stopped during backend arch: `origin/main` moved to `d12bbc2e3` (PR #372, purchase PO list). No result counts. |
| integrate main | finish | Claude Opus | `690bee3cd` → `4cadf1de2` | Merge `origin/main` `d12bbc2e3`; L151 `test:ui` (rbac, purchase/po, tracking) and `test:logic` (rbac, purchase/po, integration-client) | 0 | Clean merge. 810 UI and 760 logic pass. |
| verify | final | Claude Opus | records commit on `4cadf1de2` | `check:bun`, branch and commit checks, `backend-verify`, web gate, web UI, web build, verify-greps, Postman, lessons | – | exit 1 (API suite only). On `1bee86c6c`: branch name, commit messages, web gate (3339 logic, 10 arch, tsc clean), web UI 2293 pass, web build, verify-greps, Postman and lessons exit 0. `backend-verify`: bun, prisma, migrate, conventions, arch 31, typecheck, shared 1593 pass; API suite 6530 pass and 4 fail; then `--only parity,web,security` exit 0 with strict parity 0 errors and `security-quality: PASS (145 changed files, 2 security scope(s))`. The 4 fails are the forecast baseline: `material-report` 50k timed out at 187 s, then hook timeouts in `rm-issuance-order` and `rm-planning.paired-stock.report`. Alone they pass 5, 5 and 6 (77 s for the 50k test). The branch changes no forecast file. Migration suite: result of `936b0ec13` stands, no migration changed since. No lesson: recorded baseline. |
| decision | end stop | User | `e4e27cd3b` | AskUserQuestion | – | Black box OK on the rerun. Fix the no-op save (Q8) now. |
| fix BE | Q8 | Claude Sonnet | `e4e27cd3b` → `16293bfff` | `bun test --serial src/test/purchase/tracking`; API typecheck | 0 | Production and shipment no-op saves keep the revision and write no journal row. Test written after the code; run against the old service, both tests failed (`updated_at` differs; revision 2 ≠ 1). 137 pass. |
| review-CODE branch | r5 | Codex CLI gpt-6-luna high | `e4e27cd3b` → `16293bfff` | One read-only review; inputs in `.design-board/qa/purchase-tracking/review-r5/` | REVISE, 1 medium | R5-F1: a no-op reserves no idempotency key. [branch r5](../reviews/2026-11-18-purchase-order-tracking-code-branch-r5.md). |
| decision | r5 | User | `16293bfff` | AskUserQuestion | – | Pull main first, then fix if needed. Coordinator chose documented semantics: no double write or check bypass exists, and a separate key table needs a migration. |
| integrate main | finish | Claude Opus | `16293bfff` → `d78f7bb2d` | Merge `origin/main` `81608ec07` (PR #371, #374); `lessons.ts merge-check` and `check`; shared gate; web rbac logic and UI; API typecheck | 0 | Lesson index conflict: main kept L198; this branch's lessons renumbered to L199 and L200 with four citations. 1618 shared, 122 and 14 rbac pass. |
| fix contract | L138 | Claude Sonnet | `d78f7bb2d` → `cce8d47de` | `git mv`, `_prisma_migrations` UPDATE on dev and test, `prisma migrate deploy` ×2, `migrate status` ×2, migration test | 0 | Tracking migration renamed to `20261120090000`, after main's `20261119170045`. Both DBs up to date. 12 pass. No lesson: L138 covers it. |
| fix BE | Q8 r5 | Claude Sonnet | `cce8d47de` → `330f571f0` | `bun test --serial src/test/purchase/tracking`; API typecheck | 0 | Test `Q8: a no-op save reserves no idempotency key`; 138 pass. BE security evidence F7 added. |
| records ARC | Q8 r5 | Claude Opus | `330f571f0` → records commit | `api.md` edit; r5 record | 0 | No-op semantics documented. |
| review-CODE branch | r6 | Codex CLI gpt-6-luna high | `d78f7bb2d` → `14baf1c00` | One read-only review; inputs in `.design-board/qa/purchase-tracking/review-r6/` | REVISE, 0 high/medium | R6-F1 low: the stale retry of a no-op key was not tested. [branch r6](../reviews/2026-11-18-purchase-order-tracking-code-branch-r6.md). |
| fix BE | R6-F1 | Claude Sonnet | `14baf1c00` → `0a1e788ef` | `bun test --serial src/test/purchase/tracking` (exit captured from a file); API typecheck | 0 | 139 pass. Evidence F7 cites the new test. |
| review-CODE branch | r7 | Codex CLI gpt-6-luna high | `14baf1c00` → `0a1e788ef` | One read-only review | APPROVED, 0 open | [branch r7](../reviews/2026-11-18-purchase-order-tracking-code-branch-r7.md). |
