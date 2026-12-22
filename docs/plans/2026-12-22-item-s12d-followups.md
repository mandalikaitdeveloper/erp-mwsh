# Plan: item S12d update and docs sync, and the branch master plan

Date: 2026-12-22 · Branch: `feature/item-s12d-followups` (flow §2.0) · Tier: Full · Draft PR: #1052
Modules: [item release](../modules/item/release/README.md) ([data](../modules/item/release/data.md),
[flow](../modules/item/release/flow.md), [runbook](../modules/item/release/runbook.md)), `docs/prd/README.md`,
[item slices](../modules/item/slices-todo.md)

This is plan a of 4 and the master plan of the branch. It holds the shared `Execution Context`, the joint QA group, and
the order of the other plans:

| Plan | Topic | Part | Tracks |
|---|---|---|---|
| a (this file) | S12d update and docs sync | a | docs, qa (joint) |
| [S12d contract migration](2026-12-22-item-s12d-contract-migration.md) | BR17 migration (release 2) | a | not executed on this branch: waits for the written sign-off of release 1 |
| [b](2026-12-22-paged-list-take-staging.md) | Paged list take 1–500 (#736) | b | contract, be, fe, docs |
| [c](2026-12-22-qc-special-test-required.md) | QC special test required per item (#1028) | c | contract, be, fe, docs |
| [d](2026-12-22-qc-category-scope.md) | QC category scope keys (#1026) | d | contract, be, fe, docs |

## Change brief

After S12a–S12f merged into `staging` (PR #1004, #1013, #1012, #1016, #1025, #1048), the S12 docs still show S12c-2 and
S12f as QA pending and S12d as designed ([README → S12d update](../modules/item/release/README.md#s12d-update-and-docs-sync-2026-12-22)).
This plan fixes those status lines, the Scope table, BR14, Rollout note 4, data.md §5 and the legacy row of §2, flow.md,
the runbook, the PRD row, and `slices-todo.md`. The S12d design (BR17, data.md §7) was rewritten in the design commit for
the schema after S12f (Q69, Q70); its build has its own plan, which waits for the release 1 sign-off. Non-goals: the S12d
migration and code; approved historical records (QA reports, reviews, ledgers); the drop of the legacy tables (Q70).
No contract change in this plan.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position (mikaeladityan.99@gmail.com,
GitHub `mikaeladityan`); the orchestrator session asks the boundary question at each hand-off.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready 2026-12-22; SA hand-off notes; draft PR #1052 | ARC (Mikael) |
| ARC | Mikael | T4–T9 | Start bundle approved; `self-review ARC`; docs sync committed; S12d plan committed; records of plans b, c, d done | QA (Mikael) |
| BE | Mikael | – (plans b, c, d) | see plans b, c, d | ARC (Mikael) |
| FE | Mikael | – (plans b, c, d) | see plans b, c, d | ARC (Mikael) |
| QA | Mikael | T10–T13 | CODE branch review `APPROVED`, joint QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/release/README.md` (S12d update, BR17, AC68–AC70, Q69, Q70) | `feature-discovery`, `module-documentation` | – | Ready 2026-12-22 recorded (commit `2071f8c0e`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from the SA hand-off note (S12d update) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off SHA `82eef69be`; draft PR #1052; issue #1053 closed; next ARC | T2 |
| T4 | docs | ARC | design | `docs/modules/item/release/data.md` §7 | `feature-design`, `module-documentation` | – | §7 names no Q21 exception: `rg -n -e "LEGACY lines still use them" docs/modules/item/release/data.md` has no match, and `rg -n "Rewritten 2026-12-22" docs/modules/item/release/data.md` has one (positive control) | T3 |
| T5 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` for plans a–d and the S12d plan: checklist, plan checks, every AC and BR mapped | T4 |
| T6 | docs | ARC | docs | `docs/modules/item/release/README.md` (status lines 5–8, Scope table, BR14 status, Rollout note 4), `docs/modules/item/release/data.md` (lines 5, 8, the legacy-document row of §2, §5 S12f paragraph), `docs/modules/item/release/flow.md` (status line, §1 timeline and bullets), `docs/modules/item/release/runbook.md` (status, release 1 contents, §release 2 line) | `module-documentation` | – | N1 greps: no match for the stale phrases, each with a positive control; links resolve (`bun run check:workflow`) | T5 |
| T7 | docs | ARC | docs | `docs/prd/README.md` (S12 row), `docs/modules/item/slices-todo.md` (S12 status and checklist) | `module-documentation` | – | N1 greps on both files; the S12 row names S12d as `waits for the release 1 sign-off` | T6 |
| T8 | docs | ARC | docs | `docs/plans/2026-12-22-item-s12d-contract-migration.md` | `feature-plan` | – | The plan names its build gate (written sign-off of release 1), the T1 inventory task, AC28, AC29, AC68–AC70; `Execution Context` all `PENDING` | T5 |
| T9 | docs | ARC | hand-off | – | none (hand-off) | – | After the records tasks of plans b, c, d: records commit SHA, next QA (Mikael); issue #1054 closed, comment on #1057. ARC stops | T6, T7, T8 |
| T10 | qa | QA | black box | `docs/qa/2026-12-22-item-s12d-followups.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC of plans b (AC1–AC10), c (AC1–AC13), d (AC1–AC12); release AC68–AC70 `n/a` (S12d not built, BR17); every other row PASS | T9 |
| T11 | qa | QA | white box | `docs/qa/2026-12-22-item-s12d-followups.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR of plans b, c, d with `path:line` and its test; release BR17 `n/a`; security evidence files PASS; CODE branch review `APPROVED` | T9 |
| T12 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (Codex luna) | T10, T11 |
| T13 | qa | QA | hand-off | `docs/qa/2026-12-22-item-s12d-followups.md` → Sign-off | none (hand-off) | – | QA sign-off; merge the latest `staging`; `branch-finish`; one `ci-ok` check on the PR head (`gh.ts pr checks --sha`, no loop); end stop to the user | T12 |

Notes:
- N1 (T6, T7): stale phrases to remove, each grep with a positive control in the same file:
  `rg -n -e "QA pending" -e "S12c-2 planned" -e "S12d designed" -e "plans follow after S12a merges" -e "Owner modules: script .apps/api/scripts/. .planned."`
  on `docs/modules/item/release/` → no match; positive control `rg -n "S12f" docs/modules/item/release/README.md` → match.
  QA reports and review records keep their text (approved history).
- N2: the S12 sub-slice statuses to write: S12a #1004, S12b #1013, S12c-1 #1012, S12c-2 #1016, S12e #1025, S12f #1048, each
  merged into `staging` with QA PASS; release 1 not on `main` (the user's step); S12d designed, plan written, build after the
  written sign-off of release 1 (BR17); the drop job of Q70 later.
- N3: plans b, c, d run their contract tasks one after another in the feature worktree (b, then c, then d; one commit each).
  The contract SHA of the branch is the last one. Their `be` and `fe` tracks run in parallel worktrees from it (Fork SHA).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| docs | ARC (orchestrator) | `feature/item-s12d-followups` | `docs/modules/item/release/`, `docs/modules/item/slices-todo.md`, `docs/prd/README.md`, `docs/plans/2026-12-22-*.md` | `apps/`, `packages/` |
| qa | QA (Mikael) | `feature/item-s12d-followups`, after the records commits | `docs/qa/2026-12-22-item-s12d-followups.md`, its review records in `docs/reviews/`, the ledgers | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

Shared by plans a–d (plans b, c, d point here).

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-12-22: docs and plans a, S12d, b, c, d)
- Transport: `orca` (Orca chat session, parent `orca-provider-exec`; Orca 1.4.314)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session; SA and ARC)
- Doc reviewer: `codex:gpt-6-luna`, effort medium, parallel slices of at most 5 files
- Main executor (contract): `claude:sonnet`
- Parallel executors: `be = claude:sonnet` (one worktree per plan: be-736, be-1028, be-1026); `fe = claude:sonnet` (fe-736, fe-1028, fe-1026)
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = claude:sonnet; be run shape = parallel per plan; fe run shape = parallel per plan; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna`, effort medium; fallback `agy:gemini-4-neon-high` (probe in O3)
- Review cap: 3 rounds per stage (user 2026-12-22)
- Finish: push by SHA + draft PR (#1052) + one `ci-ok` check on the PR head (user 2026-12-22: CI billing works again)
- GitHub tracking: yes (milestone #91; phase issues #1053–#1057)
- Team mode: team
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-22-item-s12d-followups.md` (black box: plan b AC1–AC10, plan c AC1–AC13, plan d AC1–AC12; white box: their BRs; release AC68–AC70 and BR17 `n/a`)
- Contract SHA: `b2f0c4e43` (commits `eb40f8825` plan b, `ff8cf05bb` plan c, `b2f0c4e43` plan d)
- Fork SHA (track worktrees start here): `ed3861075f` (ARC hand-off commit; PRD rows `contract-locked`)
- Base commit: `2f100779a` (approval commit; `origin/staging` had no new commit at `bun scripts/base-branch.ts --fetch --require`)
- Environment per track (Postgres localhost:5432; own Redis on port 6384, `--save '' --appendonly no`; the full parallel suite of O7 uses the test Redis 6380):
  - contract (feature worktree): `flamboyan_s12d_contract`, `flamboyan_s12d_contract_test`, Redis dev 15, test 14, API port 3410
  - be-736: `flamboyan_s12d_be736`, `flamboyan_s12d_be736_test`, Redis dev 13, test 12, API port 3411
  - be-1028: `flamboyan_s12d_be1028`, `flamboyan_s12d_be1028_test`, Redis dev 11, test 10, API port 3412
  - be-1026: `flamboyan_s12d_be1026`, `flamboyan_s12d_be1026_test`, Redis dev 9, test 8, API port 3413
  - fe-736, fe-1028, fe-1026: Vitest only, no database and no Redis

## GitHub

- Milestone: #91 (`item-s12d-followups`)
- Issues: SA #1053 (closed), ARC #1054, BE #1055, FE #1056, QA #1057; source issues #736, #1026, #1028 (progress comments)
- Track issues: plan b contract #1059, be #1060, fe #1061; plan c contract #1062, be #1063, fe #1064; plan d contract #1065, be #1066, fe #1067
- Branch cleanup: `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `2071f8c0e`, `82eef69be` | SA checklists (feature-discovery §4, feature-design part A) | pass | from the SA hand-off notes: release README (S12d update), plan b Discovery, qc/special-test-required README, qc/category-scope README; every BR has an AC with a negative case; ui.md for c and d with decisions, elements, and matrices |
| SA fix | review r1 | claude:claude-opus-5-5 | `504e0ec51` → SA commit | README AC3 (special-test-required: bulk action), release AC70 (one case per stock line table) | done | `docs/reviews/2026-12-22-item-s12d-followups-plan-r1.md` (S1b-F1, S3-F1) |
| review-PLAN | r1 | codex:gpt-6-luna medium (orca, 5 slices + 3 reruns) | `504e0ec51` | DESIGN+PLAN slices S1a, S1b, S2, S3, S4, S5 | REVISE; 2 high + 5 medium: 3 accepted, 4 rejected with evidence | `docs/reviews/2026-12-22-item-s12d-followups-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna medium (orca) | `144aaeb0b` | delta review of r1 fixes | APPROVED; 0 high/medium | `docs/reviews/2026-12-22-item-s12d-followups-plan-r2.md` |
| self-review ARC | master T5 | claude:claude-opus-5-5 | `1f18b43fa`..`144aaeb0b` | feature-plan checklist and plan-checks.md greps on plans a, S12d, b, c, d | pass | Owner, REQUIRED SKILL, Rules, Verification on every row; 10 cells per task row; contract rows hold no `apps/api/src/` path (S12d fixed in r1); callers listed: plan d N1 (27 API test files), N4 (23 web test files), S12d N1 (32 migration tests); no path shared between the six be/fe tracks (plan c T9/T13 files excluded from plan d); permission-dependencies/levels in plan d T4; every AC and BR mapped to a Verification |
| start bundle | – | user | `fe6e95a4e` | AskUserQuestion: approve docs + plans; execution mode | approved; mode 1 | user answer 2026-12-22: "Ya, setujui semua", "1 = Full execution" |
| O3 readiness | – | claude:claude-opus-5-5 | `2f100779a` | probes: sonnet orca worker (ctx_552cbac6480e), codex luna orca reviewer (review runs); createdb x6; Redis 6384 indexes 8–13 dbsize 0 | pass | `docs/testing/agent-transport-probes.md` rows 2026-12-22 |
| contract | b T4 | claude:sonnet (orca ctx_229ae70ee2bf) | `1e5a27d35` → `eb40f8825` | shared tests src/item src/outlet src/purchase/tracking (rerun by orchestrator: 414 pass); shared gate; api+web typecheck 0 errors | succeeded | RED 6 failing before the edit; one RED run piped through grep (L110 breach, evidence still valid) |
| contract | c T4 phase A | claude:sonnet (orca ctx_a27b4cc3d84c) | `eb40f8825` → uncommitted | shared tests src/item src/qc/incoming: RED 7 fail, GREEN 543 pass; prisma validate | checkpoint | no SKILL.md read (named in phase B); output piped for reading (L110) |
| orchestrator | c T4 migrate diff | claude:claude-opus-5-5 | – | `migrate diff --from-config-datasource --to-schema` into 20261222130000_item_special_test_required | done | 5 unintended DROP INDEX (hand-written partial indexes) sent to phase B for removal |
| contract | c T4 phase B | claude:sonnet (orca ctx_39a5e5acaa6e) | → `ff8cf05bb` | migrate deploy dev+test, status, generate, test:migration 1248 pass, shared gate 3241 pass, typecheck: 1 web caller error (item-report-columns.ts:6 TS2741, fe-1028 first fix) | succeeded | checksum c38b7cc1… equal on file, dev, test (orchestrator); 5 DROP INDEX removed |
| contract | d T4 | claude:sonnet (orca ctx_54b4044586c4) | `ff8cf05bb` → `b2f0c4e43` | shared rbac tests (rerun: 194 pass), shared gate, migrate deploy dev+test, test:migration 1248 pass; typecheck: same web caller error | succeeded | checksum f26dbbc9… equal on file, dev, test (orchestrator); first typecheck OOM 137, passed at 8 GB |
| be | b T7 + security | claude:sonnet (orca ctx_109cc6555ff5) | `ed3861075` → `6d95fc0f6`, `e92b7ab1b` | route cases take 500/501 in 6 files (rm/routes.test.ts added for AC2, outside the row list); gate 0; parity 0; orchestrator rerun outlet/view + tracking 59 pass | succeeded | security PASS, no finding; 4 red tests outside T7 from the #1028 CSV column (item-report, FG export, WB21 import) → be-1028 lock callers |
| be | b fix B736-F1 | claude:sonnet (orca ctx_af5949a2e5c9) | `e92b7ab1b` → `91df67b75`, `8abbc700e` | fg routes 30 pass; gate 0; RED take=25 → 25 rows | succeeded | AC1 now seeds 30 FG items |
| review-CODE be-736 | r1 | codex:gpt-6-luna medium (orca ctx_e41e3ef48ac0) | `e92b7ab1b` | track diff 199 lines | REVISE; 1 medium (partly accepted) | `docs/reviews/2026-12-22-item-s12d-followups-code-be-736-r1.md` |
| review-CODE be-736 | r2 | codex:gpt-6-luna medium (orca ctx_d6062e40aa2c) | `8abbc700e` | delta 38 lines | APPROVED; 0 high/medium | `docs/reviews/2026-12-22-item-s12d-followups-code-be-736-r2.md` |
| be | c T7 | claude:sonnet (orca ctx_c79ea10b5f65) | `ed3861075` → `75ad61e3b` | new test RED 12 fail → GREEN 14 pass; item-log 2 cases; gate 0; parity 0; test src/test/item 916 pass 5 fail (lock callers + be-736 case) | succeeded | log uses the existing AC20 format `special_test_required false -> true`; AC4 text to align in records (SA) |
| fe | b T10, T11 + security | claude:sonnet (orca ctx_e7f9b428f316) | `ed3861075` → `4775b0430`, `dc3859a33`, `639645fbd` | RED→GREEN per task; ui 1547 pass; verify-greps 0; parity 0; gate 2 only on the #1028 lock caller; orchestrator rerun test:logic src/test/outlet 115 pass | succeeded | security PASS, no finding |
| review-CODE fe-736 | r1 | codex:gpt-6-luna medium (orca ctx_57ffdb993c6f) | `639645fbd` | track diff 223 lines | APPROVED (from transcript, no worker_done) | `docs/reviews/2026-12-22-item-s12d-followups-code-fe-736-r1.md` |
| scope add | fe-1028 T12 | claude:claude-opus-5-5 (orchestrator) | – | worker question answered | approved | builder.utils.ts + builder.utils.test.ts (no other track writes them). |
| launch be-1028 T8 + callers | – | claude:sonnet (orca ctx_728f1f0128ba) | `0e861cff8` `8cdf4c8c0` | item-import-special-test 8 pass (orchestrator rerun); src/test/item 928 pass, 1 expected red (be-736 take case); typecheck 0 | succeeded; gap: import.service.ts parseRow added to T8 scope (accepted) | #1063 T8 |
| scope add | fe-1028 T12 | claude:claude-opus-5-5 (orchestrator) | – | worker question answered | approved | item-report-keys.test.ts (key mapping kept for AC5 export). |
| scope add | be-1026 T7 | claude:claude-opus-5-5 (orchestrator) | – | worker question answered | approved | test/purchase/po/reject-followup.fixture.ts (DECIDER, QC_ONLY get qc:category:local:read). |
| scope add | fe-1028 T12 | claude:claude-opus-5-5 (orchestrator) | – | worker question answered | approved | item/ui fg-builder, item-list.fg, item-list.rm tests (expectations only, 10 cases). |
| scope add | fe-1028 T13 | claude:claude-opus-5-5 (orchestrator) | – | worker question answered | approved | features/qc/incoming/use.incoming-decision-form.ts (refetch on 422 QC_SPECIAL_TEST_REQUIRED, BR9); fe-1026 spec must-not-write updated. |
| launch fe-1028 callers+T12+T13+security | – | claude:sonnet (orca ctx_9d9ceb2278da) | `59a6dd193` `d0c78ebda` `8e8fe5f1f` `525885660` `a5661a99f` | test:ui item 472, test:logic item 586, qc ui+logic 0; gate 1 = permission-scopes 2 cases (expected, fe-1026 owns) | checkpoint; finding F1028-F1 (BR2 flag not cleared in form state) → fix dispatch | #1064 T12 T13 |
| launch be-1028 T9 | – | claude:sonnet (orca ctx_8ecac6be0b08) | `12f089acc` | incoming.special-test-required 10 pass (orchestrator rerun); qc/incoming 0; item 928 + 1 expected red; typecheck 0 | succeeded | #1063 T9 |
| fix fe-1028 F1028-F1 | – | claude:sonnet (orca ctx_8ea86fde1412) | `5e43ae69d` | fg/builder ui 64 pass (orchestrator rerun); item ui 473, logic 586, typecheck 0 | succeeded; scope add fg-builder-step-pembelian.tsx | – |
| security scan fe-1028 | – | orchestrator | `5e43ae69d` | `check:security --base ed3861075f --head HEAD` exit 0: PASS (23 files, 1 scope) | PASS | #1064 G1 |
| launch fe-1026 | – | claude:sonnet | `ed3861075` | launched (T12, T13, security) | – | – |
| review-CODE fe-1028 | r1 | codex:gpt-6-luna medium (orca ctx_1b38d30468d1) | `5e43ae69d` | 23 files | REVISE: F1028-R1 medium, partly accepted (test of turnOff path) | `docs/reviews/2026-12-22-item-s12d-followups-code-fe-1028-r1.md` |
| launch be-1026 T7 | – | claude:sonnet (orca ctx_8eda1a899809) | `848681740` | qc.shared.categories 6 pass (orchestrator rerun); src/test/qc 1686 pass; gate 0; parity 0 | succeeded; scope add reject-followup.fixture.ts | #1066 T7 |
| fix fe-1028 F1028-R1 (test) | – | claude:sonnet (orca ctx_d7d5ef89ab51) | `1af5bffd1` | fg-builder-special-test 7 pass (orchestrator rerun); RED 1 fail with :40 removed | succeeded | – |
| review-CODE fe-1028 | r2 | codex:gpt-6-luna medium (orca ctx_0d6e10752943) | `1af5bffd1` | delta 1 file | APPROVED (F1028-R1 closed) | `docs/reviews/2026-12-22-item-s12d-followups-code-fe-1028-r2.md` |
| launch fe-1026 T12+T13+security | – | claude:sonnet (orca ctx_6e6d1a5226e6) | `c9be5835f` `aa9306218` `1dc76cf3a` `456d2bcad` | test:ui qc+rbac 1334, test:logic qc+rbac 1301; typecheck 2 = fe-1028 TS2741 only (expected); check:security PASS | checkpoint; F1 low accepted (stale comments), F2 rejected (detail needs QC key); T13 visual → O7b AC1 | #1067 T12 T13 |
| fix fe-1026 F1 comments + security rerun | – | claude:sonnet (orca ctx_ed8b609f6df8) | `0b2f1e3a8` `3bd7deeca` | check:security PASS; test:ui qc 1258 (1 flake incoming-final-dialog AC35, rerun green); orchestrator rerun test:logic rbac 241 | succeeded | #1067 G1 |
| review-CODE fe-1026 | r1 | codex:gpt-6-luna medium (orca ctx_41a829c194f0) | `3bd7deeca` | 23 files | REVISE: F1026-R1 medium accepted (Batal gate = QC key + Purchase receive) | `docs/reviews/2026-12-22-item-s12d-followups-code-fe-1026-r1.md` |
| fix fe-1026 F1026-R1 | – | claude:sonnet (orca ctx_bdd0db42ebd8) | `d93857b91` `f8065ad2a` | RED 1 fail of 75; test:ui qc 1260, logic qc 1060, check:security PASS; orchestrator rerun incoming-detail ui pass | succeeded (sed -i once on review doc) | – |
| review-CODE fe-1026 | r2 | codex:gpt-6-luna medium (orca ctx_489d1fd80210) | `f8065ad2a` | delta | APPROVED (F1026-R1 closed) | `docs/reviews/2026-12-22-item-s12d-followups-code-fe-1026-r2.md` |
| security be-1028 | – | claude:sonnet (orca ctx_8610b53bb0f6) | `b2ad7a72d` | gate 0, parity 0; item+qc+purchase 4437 pass, 2 expected red (be-736 take cases) | Status OPEN: BE-SEC-01 low accepted (bulk log) , BE-SEC-02 low accepted (CHECK mapping), BE-SEC-03 note accepted → fix dispatch | – |
| launch be-1026 T8+T9 | – | claude:sonnet (orca ctx_4d692110da7f) | `1bfaa8eb4` `16c093424` | category-scope.routes 10 (6 red with key check reverted), migration 4 (4 red without guard); qc+purchase 3514 + 1 expected red (be-736); test:migration 1252 + 1 timeout qc-penyerahan-to-handovers (passes alone); typecheck 0 | succeeded | #1066 T8 T9 |
| security be-1026 | – | claude:sonnet (orca ctx_2ec61be97280) | `2894d0feb` `60839c8d8` | gate 0, parity 0; check:security FAIL only on Status line | F1 low accepted (spacing), F2 low accepted as risk (403 contract in api.md, pre-existing) → close dispatch | – |
| security be-1026 close | – | claude:sonnet (orca ctx_7706c0acf8d1) | `13f65e894` .. `1e4992c46` | check:security PASS (orchestrator rerun, 43 files); 16 pass; typecheck 0 | PASS | #1066 G1 |
| review-CODE be-1026 | r1 | codex:gpt-6-luna medium (orca ctx_097aae220078) | `1e4992c46` | 43 files | APPROVED | `docs/reviews/2026-12-22-item-s12d-followups-code-be-1026-r1.md` |
| fix be-1028 security | – | claude:sonnet (orca ctx_45ffba0c6770) | `39dfb5ec6` `9022576ae` `12f8dcb7d` | RED 2 fail → 16 pass (orchestrator rerun 16); item+qc 2621 + 1 expected red; typecheck 0; check:security PASS (orchestrator rerun, 21 files) | succeeded; scope add fg.controller.ts; import path accepted (import.controller.ts:34 logs batch only); sed -i once on own test | #1063 G1 |
| review-CODE be-1028 | r1 | codex:gpt-6-luna medium (orca ctx_65aef8c2541e) | `12f8dcb7d` | 21 files | APPROVED (matcher question carried to O7 branch review) | `docs/reviews/2026-12-22-item-s12d-followups-code-be-1028-r1.md` |
| O7 integration | – | claude:claude-opus-5-5 | `d015d43a4` → `34bd59ef0` | `git merge --no-ff --no-edit` of be-736, fe-736, be-1028, fe-1028, be-1026, fe-1026; turbo typecheck api+web; web test:logic rbac; web test:ui qc/incoming+item; api fg routes, tracking routes, special-test-required | 0; 0; 241 pass; 1303 pass; 80 pass | no conflict; cross-track reds (TS2741, permission-scopes, take=101) green after merge |
| records a | master T6, T7, T8 | claude:sonnet (orca ctx_6ac066bba88c) | `64af34a4c` → `a1ebf1316`, `f443b6d27` | N1 greps exit 1 with positive controls exit 0; check:workflow 0 | done; T8 no change needed | release README/data/flow/runbook, PRD S12 row, slices-todo |
| records b, c, d | b T14, c T16, d T16 | claude:sonnet (orca ctx_7d892abe5a98) | → `3aa2c6b06`, `c15dce253`, `a7b1a9524` | postman:validate 0; check:workflow 0; d T16 grep 17 hits, each an old-rule line followed by its Changed-by note (N2) | done | ADR 0026 rows cover 12 routes; AC4 text fixed to the log format; build decisions in Clarifications |
| O7 baseline | – | claude:claude-opus-5-5 | `a7b1a9524` | check:bun, api gate, shared gate, api test, test:migration, parity --strict, web gate, web test:ui, check:security | 0, 0, 0, 1 (9 fail), 0 (1252), 0, 0 (6801), 0 (5926), 0 (PASS 200 files) | 8 fails me/notification.routes (be-1026 N1 gap) → fix; 1 candidates timeout under load (27/27 alone) |
| fix be-1026 notification grant | – | claude:sonnet (orca ctx_35ac13d7ac29) | `4de14e282` → merge `a23d0c40a` | test src/test/me 197 pass; typecheck 0 | succeeded | grep outside src/test/qc: 7 hits, none needs a change |
| O7 api test rerun | – | claude:claude-opus-5-5 | `a23d0c40a` | bun run --cwd apps/api test | 0 | 13018 pass, 0 fail |
| review-CODE branch | r1 | codex:gpt-6-luna medium (6 slices + 4 reruns) | `a23d0c40a` | S1 backend, S2 web, S3a release docs, S3b1/2/3 records | S1 REVISE (BR-S1-F1 medium accepted); S2, S3a, S3b1, S3b2 APPROVED; S3b3 REVISE (S3b3-1 rejected with evidence) | /tmp dispositions → docs/reviews/…-code-branch-r1.md |
| fix be-1028 BR-S1-F1 | – | claude:sonnet (orca ctx_b771e2261833) | `2656beb4d`, `8cc292ece` → merge `5826829fa` | RED 3 fail → 22 pass; orchestrator rerun prisma-errors + item-special-test-required 38 pass; gate 0; check:security PASS | succeeded | adapter-pg has no constraint field; whole-word identifier match |
| doc fix S3b3-1 | – | claude:claude-opus-5-5 (ARC) | `be75cf60e` | README host column per list | done | – |
| review-CODE branch | r2 | codex:gpt-6-luna medium (orca ctx_08420b74e1cc) | `5826829fa` | BR-S1-F1 delta, migrations, S1 audit | REVISE: S3b3-1 kept (ambiguous text) | `docs/reviews/2026-12-22-item-s12d-followups-code-branch.md` |
| review-CODE branch | r3 | codex:gpt-6-luna medium (orca ctx_4a6969df7950) | `be75cf60e` | README text, loop and any audit | APPROVED | `docs/reviews/2026-12-22-item-s12d-followups-code-branch.md` |
| QA live check | 1 | claude:haiku (Agent subagent, Orca browser split pane) | `22f029d0c` | Kartu Stok page size, RM panel, Cek Kualitas locked tick, role editor group, FG Builder | 4 PASS; FG Builder FAIL → Q5 (medium) | `.design-board/qa/item-s12d-followups/` (local) |
| QA draft report | – | claude:sonnet (Agent subagent) | `22f029d0c` | BB per AC of plans b, c, d; WB per BR | draft; NO TEST FOUND for AC5 export `Ya` → Q6 (low) | `docs/qa/2026-12-22-item-s12d-followups.md` |
| design fix Q5 | – | claude:claude-opus-5-5 (SA) | `250151be8` | ui.md: checkbox on the Pembelian step | done | lesson L644 |
| fix fe-1028 Q5 | – | claude:sonnet (orca ctx_00ddefcc2b30) | `aaf3cc23b` → merge `9cde9f0b8` | RED 4 fail → 7 pass; test:ui src/test/item 474 pass; test:logic 586 pass; typecheck 0; orchestrator rerun 7 pass | succeeded | – |
| fix be-1028 Q6 | – | claude:sonnet (orca ctx_9fbf799e7451) | `21cf105a6` → merge | RED Yes≠Ya 2 fail → 59 pass; typecheck 0; orchestrator rerun 59 pass | succeeded | – |
| fix fe-1028 Q7 | – | claude:sonnet (orca ctx_cc0355ba02e8) | `2c56846a4` → merge `b5722a7d0`; design `68dc12f92` | RED 2 fail → test:ui src/test/item 474 pass; typecheck 0; orchestrator rerun builder 65 pass | succeeded | – |
| review-CODE QA fixes | r1 | codex:gpt-6-luna medium (orca ctx_dbf78693bf2f) | `68dc12f92` | delta `22f029d0c..68dc12f92` (Q5, Q6, Q7) | APPROVED | `docs/reviews/2026-12-22-item-s12d-followups-code-qa-fix-r1.md` |
| QA live recheck | 2–3 | claude:haiku (Agent subagent) | `9cde9f0b8`, `b5722a7d0` | FG Builder Pembelian step and Tinjau block | PASS | `.design-board/qa/item-s12d-followups/02b-*.png` (local) |
| QA report | – | claude:claude-opus-5-5 (QA) | `144eda3dc`, `5ce4f4612` | BB per AC, WB per BR, Q1–Q7; Q3 corrected (QA fixture unit) | committed | `docs/qa/2026-12-22-item-s12d-followups.md` |
| review-QA final | r1 | codex:gpt-6-luna medium (orca, 3 slices, then 5 slices) | `144eda3dc`, `5ce4f4612` | first 3 slices BLOCKED by the spec (L642); 5 slices: QF1-1, QF2-1, QF2-2, QF5-1 rejected with evidence; QF2-3 accepted | REVISE | dispositions `8a57d5cc2` |
| review-QA final | r2 | codex:gpt-6-luna medium (orca, 6 slices) | `8a57d5cc2` | QF-s1-1..3 accepted (live checks AC3, AC6, AC8); QF-s1-4 rejected (API test cited); QF-s3b-1/2 accepted (route 201 evidence); QF-s4b-1 accepted (WB14 both branches); QF-s6-1 accepted (named AC12 test) | REVISE | this commit |
| QA live check | 4 | claude:haiku (Agent subagent) | `b5722a7d0` | FG list take 500 reload, outlet sales take 9999, safety stock take 0 | PASS; Q8 low pre-existing (URL quoting) | `.design-board/qa/item-s12d-followups/05-07*.png` (local) |
| fix be-1026 QF-s6-1 | – | claude:sonnet (orca ctx_ab93de4c7481) | `3df902616`, `15e923bb9` → merge `1e132b454` | RED SENT≠RECEIVED → 17 pass; typecheck 0; orchestrator rerun 17 pass | succeeded | – |
| review-QA final | r3 | codex:gpt-6-luna medium (3 slices), then fallback agy:gemini-4-neon-high (2 slices) | `b121b2873` | codex: r3a QF-r3a-1 rejected (BB17 is c-AC6; AC7 is BB18), r3b and r3c incomplete; agy r3c APPROVED (all r2 dispositions and the AC12 test); agy r3b QF-r3b-1..4 accepted (citations of existing tests for WB5, WB7, WB8; WB8 line range) | REVISE → fixed | this commit |
| merge staging | – | claude:claude-opus-5-5 | `3b5e7689b` | #1058 (S12f PG16 guard); lessons renumbered L640–L644 (staging took L639); merge-check and check pass; branch migrations hold no `_not_null` name | done | – |
| review-QA final | r3 delta | agy:gemini-4-neon-high (orca ctx_04634dacd56f, after two start failures) | `129a875e7` | WB5, WB7, WB8 citations | APPROVED | `docs/reviews/2026-12-22-item-s12d-followups-qa-final.md` |
| self-review QA | – | claude:claude-opus-5-5 (QA) | `129a875e7` | QA checklist (docs/qa/README.md): every AC of plans b, c, d has a BB row, every BR a WB row; cell counts; 121 test titles resolved; no secret in the evidence | pass | – |
| QA sign-off | – | Mikael (QA) | this commit | Result PASS; Q1–Q8: Q5 medium fixed, Q6 and Q7 fixed, Q1, Q2, Q8 pre-existing notes, Q3 and Q4 no defect | signed | `docs/qa/2026-12-22-item-s12d-followups.md` |
| branch-finish verify | – | claude:claude-opus-5-5 (QA) | `3b5e7689b` (later commits docs only) | check:bun 0; api gate 0; shared gate 0; api test 13025 pass 0 fail; test:migration 1253 pass; parity --strict 0 error; web gate 6801 pass; test:ui 5926 pass; check:security PASS (212 files, 2 scopes) | green | `/tmp/item-s12d-followups/final/` |
| branch-finish gates | – | claude:claude-opus-5-5 (QA) | `73eed06e6` | protected-branch 0; check:positions 0 (91 commits); commit-msg 0; golden 0; postman:validate 0; lessons check 0 (fold due: 84 active); check:plan-gate exit 1 (structural: sub-plans b, c, d have no Execution mode line, plan a stays PENDING by design; approval `2f100779a` precedes the first code commit `eb40f8825`; CI does not run this gate) | plan-gate red, reported | lesson L645 |
