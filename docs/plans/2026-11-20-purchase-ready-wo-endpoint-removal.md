# Plan: Purchase ready WO endpoint removal

Date: 2026-11-20 · Branch: `bugfix/purchase-wo-ready-duplicate` (flow §2.0; Bug escalated to Full, rule 4) · Tier: Full
Modules: [purchase flow-simplify](../modules/purchase/flow-simplify/README.md)

## Change brief

- Remove `GET /purchase/po/candidates/ready`: the route, its controller handler, `ready.service.ts`, and `ready.routes.test.ts` (BR23, AC35).
- Remove its three shared schemas `QueryPurchaseReadyWorkOrderSchema`, `ResponsePurchaseReadyWorkOrderSchema`, `ResponsePurchaseReadyWorkOrderListSchema` and their tests.
- Keep the per-category candidate lists. They still show DRAFT and APPROVED WOs (AC36), with the "Status WO" badge and filter (`apps/web/src/features/purchase/po/candidates/components/table/columns.tsx:128-143`, `candidates-list.tsx:161-168`).
- Why: the only consumer, the "WO Siap Dibeli" web section, was removed in `0f759e9d8` ([bug plan](2026-11-20-purchase-wo-ready-duplicate.md)). The user chose to remove the endpoint on this branch, without GitHub issues.
- Add the guard line of lesson L200 to `.agents/skills/frontend-dev-flow/references/rules.md`, next to the L030 line (line 99).
- Remove the Postman item "List Ready Work Orders".
- Module docs: [README BR23, AC35, AC36, Q18, Q19](../modules/purchase/flow-simplify/README.md#business-rules), [api.md](../modules/purchase/flow-simplify/api.md).
- No Prisma change: the endpoint reads existing WO and allocation tables only (`ready.service.ts`). No permission key change: the route used the existing category read keys.
- Non-goals: no web change (done in T1 of the bug plan), no change to the per-category candidate endpoints, no 410 route (Q19).

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. FE is `n/a`: the web side is done.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (`d5c082cda`) | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4, T5, T6, T11, T12 | Start bundle approved, `self-review ARC` row; contract removal commit with the `packages/shared` gate green; records commit | BE; after T12: QA |
| BE | Mikael Aditya N | T7–T10 | Endpoint removed, affected API tests and typecheck green, security evidence, track merged into the branch | ARC (Mikael Aditya N) |
| QA | Mikael Aditya N | T13–T16 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/flow-simplify/README.md` (BR23, AC35, AC36, Q18, Q19) | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`d5c082cda`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: BR23 has AC35 (negative) and AC36 (regression); no screen change | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note: commit `d5c082cda`, next ARC. SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; no endpoint without a consumer after the change | T3 |
| T5 | contract | ARC | hand-off | – | none (hand-off) | – | Approved plan commit is the hand-off SHA; next BE | T4 |
| T7 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts` (the `/ready` block), `candidates.controller.ts` (`listReadyHandler` and its imports), delete `ready.service.ts`, delete `apps/api/src/test/purchase/po/candidates/ready.routes.test.ts`; new AC35 and AC36 cases in `apps/api/src/test/purchase/po/candidates/candidates.routes.test.ts` | `backend-endpoint`, `backend-testing` | A01, S01, H06, T01 | AC35 test asserts status 404 and body `code: "NOT_FOUND"`, and fails first (the route still answers 200); AC36 test passes before and after (regression guard; reuse an existing case when one covers it, and cite it). Then `bun run --cwd apps/api test src/test/purchase/po/candidates`; `bun run --cwd apps/api typecheck` | T5 |
| T6 | contract | ARC | shared contract | `packages/shared/src/purchase/po/candidates/candidates.schema.ts` (lines 43–71: the three schemas, their DTO types, `ReadyWorkOrderPageSchema`, `ReadyWorkOrderTakeSchema`), `candidates.schema.test.ts` (their cases) | `backend-module` | H01, H06 | `grep -rn "ReadyWorkOrder" apps packages scripts` → no hit; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build` then `bun run --cwd apps/web check` | T7 |
| T8 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and typecheck green; security evidence file `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-be-security.md`; ledger row `self-review BE` | T6, T7 |
| T9 | be | BE | security scan | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-be-security.md` | `backend-security-review` | – | Commit, then `git fetch origin main` and `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → PASS line recorded | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track branch merged into `bugfix/purchase-wo-ready-duplicate` (`git merge --no-ff`); CODE track review `APPROVED`; next ARC for records. BE stops | T9 |
| T11 | docs | ARC | docs | `.agents/skills/frontend-dev-flow/references/rules.md` (L200 guard next to line 99), `docs/lessons/` L200 file guard line (the lesson stays active: `lessons-learned` → Fold, Keep), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` ("List Ready Work Orders"), `docs/modules/purchase/flow-simplify/{README.md,api.md}` (status `Removed`), `docs/prd/README.md` row | `module-documentation`, `lessons-learned` | – | `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; links resolve; committed before the CODE branch review | T10 |
| T12 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit, next QA. ARC stops | T11 |
| T13 | qa | QA | black box | `docs/qa/2026-11-20-purchase-ready-wo-endpoint-removal.md` → Black box | `backend-testing`, `frontend-testing` | – | Module QA scope (29 examples, 17 rules; README "QA scope"), split per N5. Fresh cases: AC1, AC2, AC3, AC29, AC30, AC35 (404 `NOT_FOUND` with a Lokal read token), AC36 (DRAFT and APPROVED Lokal WOs both listed). Carried cases: the other 22 Purchase ACs keep their PASS rows from `docs/qa/2026-11-19-purchase-flow-simplify.md`, each listed with its BB id and the reason the diff does not touch it; the full gate in `branch-finish` §2 is their regression run. Every row PASS | T12 |
| T14 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `backend-code-review` | – | Fresh WB rows: BR1, BR15, BR23 with `path:line` and their tests. Carried rows: the other 14 Purchase BRs from `docs/qa/2026-11-19-purchase-flow-simplify.md` with the reason per N5; security evidence PASS; CODE branch review `APPROVED` | T12 |
| T15 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T13, T14 |
| T16 | qa | QA | hand-off | `docs/qa/2026-11-20-purchase-ready-wo-endpoint-removal.md` → Sign-off | none (hand-off) | – | QA sign-off (solo: the user signs the black box part in the end stop), then `branch-finish`. QA stops | T15 |

Notes:
- N1: removal reverses the contract-first order. T7 removes the only API consumer first, then T6 deletes the shared schemas, so every commit compiles. There is no frontend track, so no contract lock (flow §6.2) and no O4.
- N2: AC36 is a regression guard, not a new behavior. It must not fail first.
- N3: 2026-11-20, the user asked whether `/ready` marks approved WOs. Answer: no; the "Status WO" badge and the APPROVED filter of "Kebutuhan dari WO" do (`columns.tsx:128-143`, `candidates-list.tsx:161-168`). The user then confirmed the removal.
- N4: the T11 skill edit needs a reviewer of another model family (flow §2.0). The CODE branch review covers it.
- N5: QA scope split. This branch changes only the Draf & WO section (`0f759e9d8`), the `/ready` endpoint, and its shared schemas. The ACs and BRs that name "Kebutuhan dari WO", the Draf & WO list, or BR23 get fresh cases (AC1–AC3, AC29, AC30, AC35, AC36; BR1, BR15, BR23). The rest (wizard, approval policy, publish, arrival, settings) uses no changed file, so its 2026-11-19 PASS rows carry over, with the full gate as their regression run.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract + be | claude:sonnet-5-5 (Main executor) | `../ERP-FLAMBOYAN-purchase-ready-wo-be` / `bugfix/purchase-wo-ready-duplicate-be` | `apps/api/src/modules/application/purchase/po/candidates/`, `apps/api/src/test/purchase/po/candidates/`, `packages/shared/src/purchase/po/candidates/`, the security evidence file | `apps/web/`, `docs/modules/`, `.agents/` |
| docs | claude:opus-5-5 (orchestrator) | `bugfix/purchase-wo-ready-duplicate`, after T10 | `docs/modules/purchase/flow-simplify/`, `docs/prd/README.md`, Postman collection, `.agents/skills/frontend-dev-flow/references/rules.md`, `docs/lessons/`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | claude:sonnet-5-5 (QA session) | `bugfix/purchase-wo-ready-duplicate`, after T12 | `docs/qa/2026-11-20-purchase-ready-wo-endpoint-removal.md`, its review records, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Plan approved: user, 2026-11-20 (start bundle, flow §5)
- Execution mode: 1 (Full execution)
- Transport: orca (reviewers: cli, `transports.md` §2)
- Orchestrator: claude:opus-5-5 (this session)
- Doc author: claude:opus-5-5
- Doc reviewer: codex:gpt-6-luna high
- Main executor (contract and be, solo): claude:sonnet-5-5
- Parallel executors: be = claude:sonnet-5-5 (same as Main executor); fe = none (no fe track)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Cost cap per Claude worker launch: none (user, 2026-11-20: workers run under `orca`, where roster line 7b does not apply)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N
- QA report: `docs/qa/2026-11-20-purchase-ready-wo-endpoint-removal.md` (endpoint change). QA scope from the module README: 29 Purchase examples and 17 Purchase rules; 7 ACs and 3 BRs fresh, the rest carried from `docs/qa/2026-11-19-purchase-flow-simplify.md` (N5). QA executor claude:sonnet-5-5 (new session); the user allows a live browser check in the Orca browser, opened as a split pane beside the session, not a new tab
- Contract SHA: n/a (no frontend track; N1)
- Fork SHA (track worktrees start here): 98c307ce1
- Base commit: 59d5e2216 (merge base with origin/main)
- Environment per track: be worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-purchase-ready-wo-be` (both databases created and migrated, `prisma generate`, API build done 2026-11-20; development database `flamboyan_purchase_ready_be`, test database `flamboyan_purchase_ready_be_test`, `REDIS_DB` 14 for tests (dbsize 0 on 2026-11-20), 15 for `.env`; no API or Vite port)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 | d5c082cda | discovery checklist (`coverage.md` §4) | 0 | BR23 → AC35 (negative), AC36 (regression); 0 ASSUMPTION; Q18, Q19 answered by the user |
| review-DESIGN | r1 | codex:gpt-6-luna high | 37f05ad76 | `codex exec -s read-only` (`.agents/prompt-review.md`, stage DESIGN) | APPROVED, 0 high/medium | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-design-r1.md` (F1 low rejected, F2 low → T11) |
| self-review ARC | – | claude:opus-5-5 | fcd8d3978 | plan checklist (`feature-plan`) | 0 | every task has Owner, REQUIRED SKILL, Verification; T7 before T6 (N1) keeps every commit compiling; no endpoint without a consumer after the change; AC35 fails first, AC36 guards regression (N2) |
| review-PLAN | r1 | codex:gpt-6-luna high | 4fef5a818 | `codex exec -s read-only` (stage PLAN) | REVISE, 1 medium open → fixed | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-plan-r1.md` (F1 medium QA scope, F2 low AC35 code; both accepted, fixed in 3b004a648) |
| review-PLAN | r2 | codex:gpt-6-luna high | 3b004a648 | delta round | APPROVED, 0 high/medium | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-plan-r2.md` |
| probe | – | claude:sonnet (Orca 1.4.265, Claude Code 2.1.311) | 98c307ce1 | worker probe (`transports.md` §4), throwaway branch in `/private/tmp/purchase-ready-wo-removal/probe` | 0 | file, `bun --version` 1.3.14, `git status`, `pg_isready`, `redis-cli ping`, two commits (6e1b6c6f0, e2228811e) all exit 0; worker_done received; worktree removed. Transports row added in T11 |
| launch | T7, T6, T8 | claude:sonnet (Orca, dispatch ctx_10742cb1754b) | 98c307ce1 → 389548f22 | `worker-start --agent claude --model sonnet` in `ERP-FLAMBOYAN-purchase-ready-wo-be` | succeeded (checkpoint) | commits 27f280de0 (T7), edeae2c9e (T6), 389548f22 (T8); AC35 RED 200 → GREEN 404 `NOT_FOUND`; AC36 green before and after; transcript: no reviewer launch, no `git checkout`, no piped test |
| verify | T7 | claude:opus-5-5 (orchestrator) | 389548f22 | `bun run --cwd apps/api test src/test/purchase/po/candidates/` | 0 | 122 pass, 0 fail, 9 files |
| security | T9 | claude:opus-5-5 (orchestrator) | 389548f22 | `bun run check:security -- --base 59d5e2216 --head HEAD` | 0 | `security-quality: PASS (32 changed files, 2 security scope(s))` |
| review-CODE be | r1 | codex:gpt-6-luna medium | 389548f22 | `codex exec -s read-only` (stage CODE, track be) | APPROVED, 0 findings | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-code-be-r1.md` |
| launch | evidence | claude:sonnet (Orca, dispatch ctx_4d43074ddb06, continuation) | 389548f22 → 0a2b21fab | `orchestration send` | succeeded | Re-review line records the scan; Outcome: succeeded |
| merge | T10 | claude:opus-5-5 (orchestrator) | 0a2b21fab → cc730acb9 | `git merge --no-ff bugfix/purchase-wo-ready-duplicate-be` | 0 | no conflict |
| docs | T11 | claude:opus-5-5 (orchestrator) | cc730acb9 → (this commit) | `postman:validate`; `lessons.ts check`; `git diff --check` | 0 | Postman item removed (39 lines); L200 guard in `frontend-dev-flow/references/rules.md`, L200 folded and its entry deleted (reverted after CODE branch r1 F1: L200 stays active while this branch is open); Sonnet Orca probe row in `transports.md`; api.md `Removed`; PRD row `implemented`, Next QA; lessons: ok (2 active) |
| verify | O7 baseline | claude:opus-5-5 (orchestrator) | d8f9647b5 (be worktree, slot flamboyan_purchase_ready_be_test / REDIS_DB 14) | `/tmp/purchase-ready-wo-removal/baseline.sh` | 0 | check:bun ok; api gate 0 error 1 warn (untouched `forecast/settings/settings.service.ts:171`); shared gate 0/0, 1575 pass; api test 6431 pass, 0 fail, 447 files; parity strict 0 error; web gate 0 error 2 warn (untouched files), logic 2991 pass; test:ui 2087 pass; web build 0; route tree clean; verify-greps no hit (107 added lines); check:security `PASS (35 changed files, 2 security scope(s))` |
| review-CODE branch | r1 | codex:gpt-6-luna medium | b2e584d70 | `codex exec -s read-only` (whole branch since 73f2f240b) | REVISE, 1 medium → fixed | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-code-branch-r1.md` (F1: L200 folded on an open branch; accepted, fixed in fa5491315) |
| review-CODE branch | r2 | codex:gpt-6-luna medium | fa5491315 | delta round | APPROVED, 0 findings | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-code-branch-r2.md` |
| self-review BE | – | claude:sonnet-5-5 | 389548f22 | `backend-security-review` checklist (T8) | 0 | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-be-security.md`: no finding; affected tests and typecheck green |
| launch | T13–T15 | claude:sonnet (Orca, dispatch ctx_683f5e464b11) | 4e5641e9d → e30b20691 | `worker-start`, live Orca browser in a split pane, API :3000 on `flamboyan` (read-only), web :3001 | succeeded | QA report: 15 fresh BB rows, 22 carried ACs, 9 fresh WB rows, 14 carried BRs; all PASS; Q1–Q3 low; screenshots in `/tmp/purchase-ready-wo-removal/qa/`; password not in the report |
| self-review QA | – | claude:sonnet-5-5 | e30b20691 | `docs/qa/README.md` checklist | 0 | 29 Purchase ACs have a BB case, 17 BRs a WB row, every finding has a status (report line 146) |
| review-QA final | r1 | codex:gpt-6-luna medium | bfbdadf5e | `codex exec -s read-only` (QA final review) | APPROVED, 0 findings | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-qa-final-r1.md` |
| verify final | – | claude:opus-5-5 (orchestrator) | a0e73dfd6 (be worktree slot) | `/tmp/purchase-ready-wo-removal/baseline.sh` (rerun: `docs/lessons/` changed after the O7 baseline) | 1 | api test 6429 pass, 2 fail (forecast-group "member caps" AC19, AC21: `57014` statement timeout, host load 23 from peer sessions; L201); every other step 0: api gate 0 error, shared 1575 pass, parity 0 error, web gate 0 error, logic 2991, test:ui 2087, build 0, route tree clean, greps no hit, check:security `PASS (40 changed files, 2 security scope(s))` |
| rerun | – | claude:opus-5-5 (orchestrator) | a0e73dfd6 | `bun run --cwd apps/api test src/test/integration/forecast-group.service.test.ts` ×4 (one after `ANALYZE`, QA dev servers stopped before the last) | 1, 1, 1, 0 | fail at load 18/16/12, then 18 pass, 0 fail at load 11. File and service untouched by this branch. Lesson L201 |
| review-CODE branch | r3 | codex:gpt-6-luna medium | 95dd58507 | fix-only delta (L201) | REVISE, 1 low → fixed | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-code-branch-r3.md` |
| review-CODE branch | r4 | codex:gpt-6-luna medium | 6a76359a8 | fix-only delta | APPROVED, 0 findings | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-code-branch-r4.md` |
| verify final | – | claude:opus-5-5 (orchestrator) | 95be46638 (be worktree slot; code equal to a0e73dfd6) | `bun run --cwd apps/api test` | 0 | 6431 pass, 0 fail, 447 files, host load 2; the other final steps of a0e73dfd6 stay valid (no code change since) |
| sign-off | T16 | user (solo) | 586435cd5 | end stop: "Black box OK?" | Ya | QA report Result: PASS |
| cleanup | – | claude:opus-5-5 (orchestrator) | 66a43e006 | user choice at the end stop | 0 | removed worktree `ERP-FLAMBOYAN-purchase-ready-wo-be` and branch `-be` (merged); dropped `flamboyan_purchase_ready_be` and `_test`; deleted account `qa-purchasing@flamboyan.local` (1 user, 4 refresh tokens cascaded) from dev DB `flamboyan` |
