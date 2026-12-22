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
- Fork SHA (track worktrees start here): the ARC hand-off commit after `b2f0c4e43` (PRD rows `contract-locked`)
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
