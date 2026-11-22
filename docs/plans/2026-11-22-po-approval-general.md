# Plan: PO approval without hierarchy (F1) and the arrival room message (#397)

Date: 2026-11-22 · Branch: `feature/po-approval-general` (flow §2.0) · Tier: Full
Modules: [purchase/receipt-flow](../modules/purchase/receipt-flow/README.md), [purchase](../modules/purchase/README.md)

## Change brief

F1 makes PO approval "general": any user with the approve key of the PO category may approve a PO or request its correction, except its creator and its submitter ([receipt flow BR11, AC16](../modules/purchase/receipt-flow/README.md#business-rules); [api.md → F1](../modules/purchase/receipt-flow/api.md); [flow.md → F1](../modules/purchase/receipt-flow/flow.md)). The rank and division hierarchy of #110 ([purchase README BR1, BR3–BR7](../modules/purchase/README.md#business-rules)) no longer applies; SoD ([purchase README BR2](../modules/purchase/README.md#business-rules)) stays. It fixes E2E finding F1: a PO submitted by a system account could be decided by no one, and the submit dialog promised "Kepala Purchasing".

#397 makes the 422 `ARRIVAL_ROOM_EXCEEDED` message of Tandai Tiba name the RM instead of the PO item slug.

The user decided both on 2026-11-22 ("buat branch baru dari main untuk F1 dan #397"), after PR #378 merged. Discovery and design of F1 were done and reviewed with the receipt flow (DESIGN r1–r3, Ready 2026-11-21); this plan reuses them. Non-goals: Work Order candidate approval (permission only, unchanged), approval preview, a new permission key, a schema or contract change.

Codebase findings:
- Hierarchy callers: `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:261-266` (`assertDecisionHierarchy`, approve at `:293`, request correction at `:322`; the `DIVISION_TREE` shared lock at `:276`, `:308` serves only this check), `apps/api/src/modules/application/purchase/po/po.service.ts:353` (`viewerCanDecide`), `:763` (approval inbox, `eligibleSubmitterEmails`).
- `apps/api/src/lib/rbac/approval-hierarchy.ts` has no other production caller; `DIVISION_TREE` in `lib/rbac/locks.ts` stays (role and division services use it).
- Tests on the hierarchy: `apps/api/src/test/rbac/approval-hierarchy.test.ts`, `apps/api/src/test/purchase/po/po.approval-hierarchy.test.ts`, `po.decision.routes.test.ts`; the `rbac-helpers`, `lock-wait`, `role.service`, `account.route` tests touch `DIVISION_TREE` or helpers and must keep passing.
- No `@erp/shared` or web reference to `PURCHASE_APPROVAL_HIERARCHY`; the web shows "Kepala Purchasing" only in `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:123`.
- #397: `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts:129`.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| ARC | Mikael Aditya N | T1, T2, T11, T12 | Start bundle approved; records: module docs `implemented`, PRD row | BE, FE (Mikael Aditya N); after T11: QA |
| BE | Mikael Aditya N | T3–T6 | `be` tasks in the ledger, affected tests and API type check green, security checklist, track merged | ARC |
| FE | Mikael Aditya N | T7–T10 | `fe` tasks in the ledger, affected tests and web type check green, security checklist, track merged | ARC |
| QA | Mikael Aditya N | T13–T16 | CODE branch `APPROVED`, live walkthrough in the Orca browser before the PR, QA report PASS, sign-off | User (end stop) |

SA: n/a (discovery reused, Ready 2026-11-21 in the receipt flow README). No contract task: no schema or `@erp/shared` change.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | self-review | – | `feature-plan` | – | ledger row `self-review ARC` | – |
| T2 | docs | ARC | hand-off | – | none (hand-off) | – | approved plan commit; hand-off to BE and FE | T1 |
| T3 | be | BE | service (F1) | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/lib/rbac/approval-hierarchy.ts` (remove when no caller remains), `apps/api/src/test/rbac/approval-hierarchy.test.ts`, `apps/api/src/test/purchase/po/po.approval-hierarchy.test.ts`, `po.decision.routes.test.ts`, `apps/api/src/test/setup.ts` (only if it references the removed module) | `backend-auth`, `backend-testing` | S01, S05, S14, A08, T01 | failing tests first: AC16 (a PO submitted by a system account is approved by the approve-key holder with a lower rank and is issued; creator and submitter get 403); request correction under the same rule; `viewer_can_decide` true for any approve-key holder who is not creator or submitter, regardless of rank or division; the inbox lists such a PO; older hierarchy tests changed to the new rule or removed with the reason; `NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase src/test/rbac` | T2 |
| T4 | be | BE | service (#397) | `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts`, `apps/api/src/test/purchase/tracking/tracking.arrival.test.ts` | `backend-endpoint`, `backend-testing` | E01, T01 | failing test first: the 422 message names the RM (code and name), never the PO item slug; code and details path unchanged; `NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/tracking src/test/qc/incoming` | T2 |
| T5 | be | BE | self-review | – | `backend-security-review` | all task rules | ledger row `self-review BE`, after the be security checkpoint (N3) | T3, T4 |
| T6 | be | BE | hand-off | – | none (hand-off) | – | track settled: security evidence `docs/reviews/2026-11-22-po-approval-general-be-security.md` Status PASS, CODE track review by the code reviewer `APPROVED`; hand-off to ARC records | T5 |
| T7 | fe | FE | ui (F1) | `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx`, `apps/web/src/test/purchase/po/components/submit-dialog.test.tsx` (and other tests asserting the old text) | `frontend-ui`, `frontend-testing` | FU08, DS-W01 | failing UI test first: the submit text names no role ("Ajukan draft PO ini untuk persetujuan …"); `bunx vitest run --config vitest.ui.config.ts src/test/purchase/po` from `apps/web` | T2 |
| T8 | fe | FE | ui (#397) | `apps/web/src/features/purchase/tracking/components/tracking-arrival-dialog.tsx` (only if it reshapes the message), `apps/web/src/test/purchase/tracking/tracking-arrival-dialog.test.tsx` | `frontend-forms`, `frontend-testing` | FF05 | failing UI test first (if the dialog reshapes the message): a 422 `ARRIVAL_ROOM_EXCEEDED` message shows as the server sent it; `bunx vitest run --config vitest.ui.config.ts src/test/purchase/tracking` | T2 |
| T9 | fe | FE | self-review | – | `frontend-security-review` | all task rules | ledger row `self-review FE`, after the fe security checkpoint (N3) | T7, T8 |
| T10 | fe | FE | hand-off | – | none (hand-off) | – | track settled: security evidence `docs/reviews/2026-11-22-po-approval-general-fe-security.md` Status PASS, CODE track review `APPROVED`; hand-off to ARC records | T9 |
| T11 | docs | ARC | docs (records) | `docs/modules/purchase/receipt-flow/README.md` (BR11, AC16 implemented; "separate delivery" notes point to this plan), `api.md`, `flow.md` (F1 sections), `docs/modules/purchase/README.md` (BR1, BR3–BR7 replaced by receipt flow BR11), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (approve and request-correction descriptions drop the hierarchy 403) | `module-documentation` | L062 | links resolve; `git diff --check`; `bun run --cwd apps/api postman:validate` | T6, T10 |
| T12 | docs | ARC | hand-off | – | none (hand-off) | – | records commit before the CODE branch review; hand-off to QA | T11 |
| T13 | qa | QA | live walkthrough | `docs/qa/2026-11-22-po-approval-general.md` | `frontend-testing`, `backend-testing` | AC16, #397 | in the Orca browser BEFORE the PR (user lesson 2026-11-22, L217): approval mode on; the Developer (system) account creates and submits a PO; the Purchasing manager approves it and it is issued; the creator gets no approval action and a 403 on the API; the submit dialog text; a Tandai Tiba quantity above the room shows the RM name | T12 |
| T14 | qa | QA | white box | `docs/qa/2026-11-22-po-approval-general.md` | `backend-security-review`, `backend-code-review` | BR11, BR2 (SoD) | one row per rule with code location and named test | T12 |
| T15 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | ledger row `self-review QA` | T13, T14 |
| T16 | qa | QA | hand-off | `docs/qa/2026-11-22-po-approval-general.md` | none (hand-off) | – | QA sign-off; final verify through `branch-finish`; push + PR closing #397 | T15 |

### Amendment 2026-11-22: request correction idempotency (S11)

The CODE branch review r1 found that `POST /purchase/po/:slug/request-correction` has no idempotency key (finding BR1-F1, S11, a gap older than F1 in a file F1 changed). The user chose to fix it on this branch (2026-11-22, "Perbaiki di branch ini"). No schema change: `purchase_order_decision_requests` keeps the scope as text, so a `request_correction` action reuses the submit and approve mechanism (`decision-request.shared.ts`).

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T17 | be | BE | shared contract + service | `packages/shared/src/purchase/approval/approval.schema.ts` (+ test: `idempotency_key` uuid required on `RequestPurchaseOrderCorrectionSchema`), `apps/api/src/modules/application/purchase/po/approval/decision-request.shared.ts` (action `request_correction`, hash over expected_version, reason, corrections), `approval.service.ts` (`requestPurchaseOrderCorrection`: replay after the PO lock and permission check, store in the same transaction), the route or controller replay status, tests under `apps/api/src/test/purchase/po/`, Postman request-correction body | `backend-endpoint`, `backend-testing` | S11, T08, H06 | failing tests first: replay with the same key and payload returns the first result with `replayed: true` and writes one decision and one change row; the same key with another payload answers 409 `IDEMPOTENCY_CONFLICT`; the same key in parallel has one effect; the same key from another actor is not a replay; a body without the key answers 400/422; shared schema test red then green; `bun run --cwd packages/shared gate`; `NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po` | T12 |
| T18 | fe | FE | form | `apps/web/src/features/purchase/po/po.service.ts`, `use.po.ts` (request correction hook), `components/actions/request-correction-dialog.tsx`, tests | `frontend-forms`, `frontend-testing` | FS10, FF05 | failing tests first: one `idempotency_key` per dialog open, the same key on a retry of the same payload, a new key after a change or success, released on 409 `IDEMPOTENCY_CONFLICT` (as the approve hook); the service sends the key; `bunx vitest run --config vitest.logic.config.ts src/test/purchase/po` and the UI test of the dialog | T17 |

The records task adds the key to the Postman body and api docs; the CODE branch review r2 covers the delta.

- N1 — Lock order after F1: the approve and request-correction transactions take the PO row lock first and no longer take `DIVISION_TREE` or the party rows (they served only the hierarchy). SoD reads the creator and the latest submitter from the locked PO and approval rows, as today.
- N3 — Gates per track (flow §7): after its last task each track runs its security checkpoint in the building session (`backend-security-review` for be, `frontend-security-review` for fe), writes the evidence file named in T6 and T10, and stops with `Outcome: checkpoint`; the orchestrator dispositions the findings and sends the fixes; then the code reviewer of another model family runs the CODE track review. The self-review row comes after the checkpoint; the hand-off row only after both gates close.
- N2 — Security: removing the hierarchy widens who may decide to every approve-key holder of the category. That is the approved rule (BR11, user Q5); the key stays the authority, the creator and submitter stay refused, and act-as sessions stay refused (`forbidActAs` on the decision routes).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | BE | `../ERP-FLAMBOYAN-pag-be`, `feature/po-approval-general-be` | `apps/api/src/modules/application/purchase/po/`, `apps/api/src/modules/application/qc/incoming/internal/`, `apps/api/src/lib/rbac/approval-hierarchy.ts` (removal), `apps/api/src/test/purchase/`, `apps/api/src/test/qc/`, `apps/api/src/test/rbac/approval-hierarchy.test.ts`, `apps/api/src/test/setup.ts` | `apps/web/`, `packages/shared/`, `docs/` |
| fe | FE | `../ERP-FLAMBOYAN-pag-fe`, `feature/po-approval-general-fe` | `apps/web/src/features/purchase/`, `apps/web/src/test/purchase/` | `apps/api/`, `packages/shared/`, `docs/` |
| docs | ARC | feature worktree | `docs/modules/purchase/`, `docs/prd/README.md`, `apps/api/docs/postman/` | code |
| qa | QA | feature worktree | `docs/qa/2026-11-22-po-approval-general.md`, its review records, ledger rows | code |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-22)
- Transport: `orca` (the user chose Inline, but named `claude:sonnet` executors for be and fe, so the run is a pipeline; `start-feature` step 4)
- Orchestrator: Claude Code `opus` (this session)
- Doc author: Claude Code `opus` (this session)
- Doc reviewer: Codex CLI `gpt-6-luna`, effort `high` (one combined DESIGN+PLAN review: the F1 design was reviewed in the receipt flow DESIGN r1–r3)
- Main executor: n/a (no contract track)
- Parallel executors: `be = Claude Code sonnet; fe = Claude Code sonnet`
- Code reviewer: Codex CLI `gpt-6-luna`, effort `high`
- Review cap: 5 per stage (Full)
- Finish: push + PR without a confirmation stop after the live walkthrough passes; the PR closes #397
- GitHub tracking: `no milestone`; the PR closes #397
- Team mode: `solo`
- Positions: `SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-22-po-approval-general.md`; black box AC16 and #397 live; white box BR11 and BR2
- Contract SHA: n/a (no contract change)
- Fork SHA: `d4486040a`
- Base commit: `77dc551f0` (main after PR #378)
- Environment per track: be (new worktree `../ERP-FLAMBOYAN-pag-be`; the old `prf-*` worktrees keep the stopped T24 changes untouched) reuses `flamboyan_prf_be` (REDIS_DB 8) and `flamboyan_prf_be_test` (REDIS_DB 9); fe needs no database; live walkthrough on `flamboyan_prf_rehearsal` with web `VITE_API_URL=http://localhost:3000` (L053)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review ARC | T1 | Claude Code opus | `77dc551f0` | feature-plan checklist | 0 | every task has Owner, REQUIRED SKILL, Rules, Verification; AC16 and BR11 map to T3, T7, T13, T14; #397 to T4, T8, T13; one owner per path; no contract task (no shared change) |
| review-PLAN | r1 | Codex CLI gpt-6-luna high | `0d2c3d920` | full plan (combined DESIGN+PLAN) | REVISE, 1 medium | [plan r1](../reviews/2026-11-22-po-approval-general-plan-r1.md); accepted |
| review-PLAN | r2 | Codex CLI gpt-6-luna high | `db0b18e23` | delta | REVISE, 1 medium | [plan r2](../reviews/2026-11-22-po-approval-general-plan-r2.md); T5 and T9 skills set to the security review checklists (template rows) |
| review-PLAN | r3 | Codex CLI gpt-6-luna high | `54c614513` | delta | APPROVED, 0 open | [plan r3](../reviews/2026-11-22-po-approval-general-plan-r3.md) |
| approval | start bundle | user | `2c6b76406` | AskUserQuestion | 0 | plan approved; Execution mode 1 |
| launch | T3, T4 + security | Claude Code sonnet (Orca, `ctx_84cc5104ee2d`) | `d4486040a` | – | – | worktree `../ERP-FLAMBOYAN-pag-be`, run `run_f716002db6d3` |
| launch | T7, T8 + security | Claude Code sonnet (Orca, `ctx_b5c8a3366374`) | `d4486040a` | – | – | worktree `../ERP-FLAMBOYAN-pag-fe` |
| task | T7, T8 + security | Claude Code sonnet (Orca, `ctx_b5c8a3366374`) | `d4486040a` → `ca5e424b9` | web gate, test:ui, verify-greps, parity (worker report) | 0 | `5d1756845` neutral submit text (RED then GREEN); T8 needed no source change (the dialog already shows the server message); its test was written after the behavior, and the reviewer confirmed it fails on locally built text; `ca5e424b9` fe security evidence, no finding, Status PASS; orchestrator rerun of the two test files: 19 pass |
| review-CODE fe | r1 | Codex CLI gpt-6-luna high | `ca5e424b9` | `d4486040a..ca5e424b9` | REVISE → closed, 0 open | [code fe r1](../reviews/2026-11-22-po-approval-general-code-fe-r1.md); CF1-F1 (print signatory labels) rejected by user decision |
| task | T3, T4 | Claude Code sonnet (Orca, `ctx_84cc5104ee2d`) | `d4486040a` → `295aae305` | api gate ×2, purchase + qc + rbac (1388 pass), parity | 0 | `d430fa844` F1 (RED 8 fail → GREEN 47 pass; `approval-hierarchy.ts` and its test removed, no production caller; `po.approval-hierarchy.test.ts` rewritten to the F1 rule, `po.decision.routes.test.ts` hierarchy 403 → peer 200); `295aae305` #397 (RED 1 → GREEN) |
| security | be | Claude Code sonnet | `295aae305` → `115d19f39` | backend-security-review | – | 0 red; F1 token permissions (rejected: key check was token-based before; Role reassignment revokes tokens, `account.service.ts:85`; a Role permission edit keeps tokens ≤ 900 s API-wide, pre-existing), F2 SoD per email (accepted, BR11), F5 dead `takeSharedLock` and a stale shared comment (accepted); continuation `ctx_bc5c4236fd9e` |
| security | be continuation | Claude Code sonnet (Orca, `ctx_bc5c4236fd9e`) | `115d19f39` → `56dd076e7` | shared gate (1665), api gate, purchase + qc + rbac + lib (1558 pass), parity | 0 | `e0a33abec` unused `takeSharedLock` removed, shared comment fixed; `56dd076e7` evidence Status PASS |
| self-review BE | T5 | Claude Code sonnet | `56dd076e7` | backend-security-review checklist | 0 | decision and inbox routes keep `requireAnyPerm` and `forbidActAs`; SoD tests per AC16; no raw SQL or N+1 added; no contract change |
| review-CODE be | r1 | Codex CLI gpt-6-luna high | `56dd076e7` | `d4486040a..56dd076e7` | APPROVED, 0 open | [code be r1](../reviews/2026-11-22-po-approval-general-code-be-r1.md); orchestrator rerun of the F1 tests: 47 pass |
| integration | merge | Claude Code opus | `6d7658ddd` → `bb65287f7` | `git merge --no-ff` be, fe | 0 | `8d20ab477` be, `bb65287f7` fe; no conflict |
| task | T11 | Claude Code opus | `bb65287f7` | `postman:validate`, `git diff --check` | 0 | receipt flow BR11 implemented, F1 sections implemented, QA scope line; purchase README BR1, BR3–BR7 and AB1, AB3, AB4 replaced, AC note (AC2–AC5, AC7 replaced); Postman approve, request-correction, detail descriptions without the hierarchy |
| hand-off | T12 | Claude Code opus | T11 commit | – | – | records before the CODE branch review; hand-off to QA |
| review-CODE branch | r1 | Codex CLI gpt-6-luna high | `1c113e5dc` | `77dc551f0..1c113e5dc -- apps packages` | REVISE, 1 medium / 1 low | [code branch r1](../reviews/2026-11-22-po-approval-general-code-branch-r1.md); BR1-F1 (request correction idempotency) → amendment T17, T18 by user decision; BR1-F2 purchase README history notes fixed |
| task | T17 | Claude Code sonnet (Orca, `ctx_934fe8b23d16`) | `78fecde24` → `d3636c770` | shared gate, api gate, purchase + qc + rbac (1396 pass), postman:validate, parity | 0 | `d051cfd48` contract (shared test 5 fail → 21 pass), `46a88553f` replay by key (7 fail → 7 pass), `d3636c770` evidence, no finding; orchestrator rerun: 7 pass |
| task | T18 | Claude Code sonnet (Orca, `ctx_77763893672b`) | `54d561ed4` → `481894f1c` | web gate (3412), test:ui purchase (802), verify-greps, parity | 0 | `8513b97be` dialog key via `useDecisionIdempotencyKey` (5 fail → 7 pass), `481894f1c` evidence, no finding |
| self-review FE | T9 | Claude Code opus (holder session) | `f5ac59408` | frontend-security-review checklist on `git diff 77dc551f0..HEAD -- apps/web`; `verify-greps --include-ui` | 0 | 7 files, 100 added lines: no token storage, no HTML injection, no `any`; submit text neutral (DS-W01); the request correction key follows the approve hook lifecycle (FS10: one key per open, reuse on retry, renew on change or success, release on 409); the arrival message rendered as text; verify-greps no hit |
| integration | merge | Claude Code opus | `78fecde24` → `f5ac59408` | `git merge --no-ff` be, fe | 0 | `34e276bca`, `f5ac59408`; no conflict; api.md notes the request correction key |
| verify | baseline (pre-T17) | Claude Code opus | `1c113e5dc` | 11 steps | api test 1, rest 0 | 6730 pass / 2 fail: `forecast-group.service.test.ts` statement timeouts under host load while a worker ran (L201; file not touched) |
| review-CODE branch | r2 | Codex CLI gpt-6-luna high | `9c640ad19` | delta T17, T18 | APPROVED, 0 open | [code branch r2](../reviews/2026-11-22-po-approval-general-code-branch-r2.md) |
| verify | final | Claude Code opus | `9c640ad19` | 11 steps (check:bun, api build, api gate, shared gate, api test, test:migration, parity --strict, web gate, web test:ui, web build, check:security) | api test 1, rest 0 | api 6738 pass / 1 fail: `candidates.service.test.ts` transaction-expiry timing under load (not touched; passed twice alone, L201); migration 301; shared 1666; web logic 3412; build; parity 0; security PASS (41 files) |
| qa | live walkthrough | Claude Code opus (Orca browser) | `9c640ad19` | API :3000 + web :3001 on `flamboyan_prf_rehearsal` | 0 | AC16 live: the stuck E2E PO (Developer creator and submitter) approved by kepala-purchasing → PO-202611-0004; Developer refused (UI and API 403); neutral submit text; request correction stores the key, replay 200 with no second effect, other payload 409; #397 message names the RM; Q1 api.md replay wording fixed |
| self-review QA | T15 | Claude Code opus | `9c640ad19` | docs/qa/README.md checklist | 0 | AC16, BR11, BR2, S11, #397 each have a row; no secret in evidence |
| review-QA final | r1 | Codex CLI gpt-6-luna high | `441fca6d7` | QA report + ledger + cited tests | APPROVED, 0 open (2 low) | [qa final r1](../reviews/2026-11-22-po-approval-general-qa-final-r1.md); QF1-F1 self-review FE row added; QF1-F2 BB5 evidence cites the idempotency tests |
| review-QA final | r2 | Codex CLI gpt-6-luna high | `20784186f` | delta | APPROVED, 0 open | [qa final r2](../reviews/2026-11-22-po-approval-general-qa-final-r2.md) |
| cleanup | lessons close-out | Claude Code opus | `20784186f` | `lessons.ts check` | 0 | Lessons: L222 (BR1-F1; renumbered from L218 after main's L218–L221); the plan review P1-F1 (self-review and security rows) is covered by the plan template rows (no new lesson); the full-gate timing failures are L201. Fold due (21 active) |
| hand-off | T16 | Claude Code opus | `20784186f` | – | – | QA approved; push + PR closing #397; user black box sign-off at the end stop |
| integration | main merge | Claude Code opus | `570be5f72` → `2463c0df3` | `git merge origin/main` (89 commits, PR #391 and others), `lessons.ts merge-check`, `check`, `postman:validate`, `migrate deploy` (no pending) | 0 | conflict only in the lessons index: this branch's L218 renumbered to L222; Postman auto-merged; no new migration |
| review-CODE branch | r3 | Codex CLI gpt-6-luna high | `2463c0df3` | merge resolution delta | APPROVED, 0 open | lessons and Postman of both sides kept |
| verify | final (merged head) | Claude Code opus | `2463c0df3` | 11 steps | api test 1, rest 0 | api 6818 pass / 2 fail: `forecast-group.service.test.ts` member caps statement timeout while a review ran (L201; not touched; 0 fail alone); migration 301; shared 1725; web logic 3484; build; parity 0; security PASS (46 files) |
| finish | push + PR | Claude Code opus | `2ed08881c` | `git push -u origin feature/po-approval-general`, `gh.ts pr create` | 0 | PR #398 (closes #397); readiness Implementation complete until the user black box sign-off; CI blocked by billing |
| qa | black box sign-off | user (Mikael Aditya N) | `212e22269` | end stop | 0 | "Black Box OK" (2026-11-22); QA report Result PASS; readiness Ready for PR (Ready to merge needs `ci-ok`, which cannot start: billing) |
