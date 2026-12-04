# Plan: team flow hand-off

Date: 2026-11-29 · Branch: `docs/team-flow-handoff` (flow §2.0) · Tier: Standard · Job: docs
Modules: `-` (platform change; design: [ADR 0021](../architecture/0021-team-flow-handoff.md)) · Issue: #545

## Change brief

Team mode (active since PR #546) gets a hand-off flow that lets holders work in parallel
(ADR 0021). A holder of several positions is asked at each boundary on Standard and Full, with
a parallel `be`/`fe` option (BR1, BR2, BR13). The path holder writes a Fast or Bug plan mini;
a team plan mini may hold a `be` and an `fe` track (BR3, BR4). Each holder chooses its roster at
its phase start (BR9–BR12). GitHub gets a milestone and phase issues with assignees and
hand-off comments; the PRD stays the source of truth (BR5–BR8). Findings and rules: `## Discovery`.
Non-goals: the CI `positions` check, Path ownership, GitHub Projects, commit signing.

## Per position

Hand-off order: SA → ARC → ARC (records) → QA. `BE` and `FE` are `n/a`: this change has only a
`docs` track, owned by `ARC` (`docs/team.md` → Path ownership: unmatched paths and
`docs/team.md` belong to `ARC`).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (done); SA hand-off note in `## Discovery` → `### Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T11 | Start bundle approved; `self-review ARC` row; T4–T9 committed; records T10 | QA (Mikael Aditya N) |
| QA | Mikael Aditya N | T12–T15 | CODE branch review `APPROVED`; QA report PASS; sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → `## Discovery` | `feature-discovery` | – | Ready stop recorded (done, `b9e984924`, again `bb8ce8bbf`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note in `### Ready`; next ARC (Mikael Aditya N) | T2 |
| T4 | docs | ARC | tooling | `.agents/skills/github-tracking/scripts/gh.ts`, `.agents/skills/github-tracking/scripts/gh.test.ts` | `github-tracking` | – | New tests fail first: `bun test ./.agents/skills/github-tracking/scripts/` (`issue create --assignees`, `issue assign`, `issue comment` call the right path and body with a fake `api`; `issue comment` without `--body-file` fails with no call (AC10, AC11); `labels ensure` lists five `position:*` labels). Then `bun run test:scripts`; `bun run typecheck:scripts` | T3 |
| T5 | docs | ARC | docs | `docs/team.md` (§Position boundary, §Team mode roster rows, §Rules that change from `solo`, §Hand-offs), `docs/ai-development-flow.md` (§2.0 rule 4 and the plan mini sentence at line 174, §5 Executor rule incl. line 304, Position boundary paragraph; see N3), `AGENTS.md` (Workflow → Team mode) | `start-feature` | – | see N1; `rg -n 'continues only into' docs AGENTS.md .agents` prints only the new owner sentence in `docs/team.md`; `rg -n -i 'second track' docs/ai-development-flow.md .agents/skills` shows each hit scoped to solo mode or to the team limits of N3; `bun run check:workflow`; sentence check of `.agents/prompt-review.md` → Workflow docs self-check | T3 |
| T6 | docs | ARC | docs | `.agents/skills/start-feature/SKILL.md` (step 0, step 4), `.agents/skills/feature-discovery/SKILL.md` (step 7), `.agents/skills/feature-design/SKILL.md` (SA hand-off), `.agents/skills/orchestrator/references/roster.md` | `start-feature` | – | Each edited section cites `docs/team.md` §Position boundary and restates no rule (N1); `bun run check:workflow` | T5 |
| T7 | docs | ARC | docs | `.agents/skills/feature-plan/SKILL.md` (Owner line, Plan mini steps, Execution Context step), `.agents/skills/feature-plan/templates/plan.md`, `.agents/skills/feature-plan/templates/plan-mini.md`, `.agents/skills/feature-execute/SKILL.md` (Position check, hand-off, §7), `.agents/skills/branch-finish/SKILL.md`, `.agents/skills/bug-fix/SKILL.md` | `feature-plan` | – | `rg -n 'the plan mini included' .agents docs AGENTS.md` prints nothing; `feature-plan` Plan mini step 3 scopes "a second track" to solo mode (N3); templates hold the per-position fields of ADR 0021 §4; `bun run check:workflow`; `bun run check:plan-gate` | T5 |
| T8 | docs | ARC | docs | `.agents/skills/github-tracking/SKILL.md`, `.agents/skills/github-tracking/templates/issue-track.md`, `.agents/skills/github-tracking/templates/issue-phase.md` (new) | `github-tracking` | – | Moments table has step 4 (milestone, phase issues, assignees), each hand-off (close, comment), and the Fast/Bug `ya` issue; `rg -n 'erp-flamboyan' .agents/skills/github-tracking` prints nothing; `bun run test:scripts` | T4, T5 |
| T9 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: `feature-plan` Checklist; every BR maps to a Verification (N2) | T3 |
| T10 | docs | ARC | docs | `docs/architecture/0021-team-flow-handoff.md` (Status Accepted), `docs/architecture/README.md` row | `module-documentation` | – | Status line and index row say Accepted with the date; links resolve | T4–T8 |
| T11 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael Aditya N); boundary question asked (ADR 0021 §2) | T10 |
| T12 | qa | QA | black box | `docs/qa/2026-11-29-team-flow-handoff.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC (AC1–AC19, AC6b–AC6h, AC8b): a dry run of the edited skill text for the agent cases, the T4 tests for AC10–AC11; every row PASS | T11 |
| T13 | qa | QA | white box | `docs/qa/2026-11-29-team-flow-handoff.md` → White box | `backend-code-review` | – | One WB row per BR (BR1–BR13) with `path:line`; CODE branch review by the Code reviewer `APPROVED` | T11 |
| T14 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status | T12, T13 |
| T15 | qa | QA | hand-off | `docs/qa/2026-11-29-team-flow-handoff.md` → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish`; end stop to the user | T14 |

Notes:
- N1: `docs/team.md` §Position boundary owns the boundary question, the parallel choice, and
  the per-position roster (ADR 0021 §1). Present text: `docs/team.md:142-144`,
  `docs/ai-development-flow.md:323-324`, `feature-execute` SKILL.md:50 restate "continues only
  into". T5 rewrites the owner; T6 and T7 replace each restatement with a citation.
- N3: Present text: `docs/ai-development-flow.md:174` "A plan mini with a fourth task or a second track escalates the tier", `:304` "a second track escalates the tier", `feature-plan` SKILL.md:30 "A fourth task, a second track, or a Standard trigger means a wrong tier". Change (T5, T7): in solo mode keep the rule; in team mode a plan mini may hold one `be` and one `fe` track with at most 3 tasks and no Standard trigger (BR4, ADR 0021 §3). `github-tracking` SKILL.md:46 (T8) follows ADR 0021 §5 for Fast and Bug. Review F1, r1.
- N2: BR → task: BR1, BR2, BR13 → T5, T6, T7; BR3, BR4 → T5, T7; BR5, BR6, BR7 → T8;
  BR8 → T4; BR9–BR12 → T5, T6, T7.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| docs | Main executor (ARC holder Mikael Aditya N) | `docs/team-flow-handoff` | the files of T4–T8 and T10, the plan ledger | `apps/`, `packages/`, `scripts/`, `.github/` |
| qa | QA holder (Mikael Aditya N) | `docs/team-flow-handoff`, after T11 | `docs/qa/2026-11-29-team-flow-handoff.md`, its review records in `docs/reviews/`, the plan ledger | everything else |

## Execution Context

- Execution mode: 1 = Full execution (start bundle approved by the user, 2026-11-29)
- Transport: orca (Main executor runs as an Orca worker in this checkout; this session coordinates)
- Orchestrator: none (docs job; `orchestrator` is not for docs jobs)
- Doc author: claude:opus-5-5
- Doc reviewer: codex:gpt-6-luna high (one DESIGN+PLAN review, Standard)
- Main executor: claude:sonnet-5-5
- Parallel executors: none (one `docs` track)
- Code reviewer: codex:gpt-6-luna high
- Review cap: 2 (Standard, flow §7)
- Finish: stop before push
- GitHub tracking: yes (#545 decision 3; milestone and issues after the approval)
- Team mode: team (`origin/staging`)
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=Mikael Aditya N
- QA report: `docs/qa/2026-11-29-team-flow-handoff.md` (team mode: required on Standard)
- Contract SHA: n/a (no contract lock)
- Fork SHA: n/a (one track on the job branch)
- Base commit: `PENDING`
- Environment per track: n/a (no database, Redis, or ports; `test:scripts` only)

## GitHub

- Milestone: #48 (`team-flow-handoff`)
- Issues: docs #547 (assignee `mikaeladityan`); request #545 moved into milestone #48
- Branch cleanup: ask after merge (`delete_branch_on_merge` off)

## Discovery

### Problem and impact

- Problem: team mode is active on `staging` since PR #546. Four people hold positions: Mikael
  (every position), Epheyy (`SA`), Kujangga (`FE`), Ragel Listiyono (`QA`). Three gaps block
  parallel work:
  1. A holder of several positions continues into the next position without a question
     (`docs/team.md:142`). Mikael cannot stop at a boundary and let another session continue.
  2. `ARC` writes every plan, the plan mini included (`.agents/skills/feature-plan/SKILL.md:19`).
     A Fast screen fix by Kujangga waits for Mikael.
  3. The hand-off is visible only in `docs/prd/README.md` and `bun run team:queue`. Nobody gets
     a notification, and the SA phase has no GitHub issue.
- Actors: the holders in `docs/team.md` §Positions and their agent sessions.
- Outcome: each holder works in their own scope, stops at the boundary, and hands off with a
  visible GitHub notification. Mikael chooses at each boundary. A path holder runs Fast and Bug
  work alone.
- Success signal: on a Full job, Epheyy finishes discovery and pushes. Mikael gets a GitHub
  notification. Kujangga fixes a screen bug from plan mini to PR without Mikael's plan.
- Non-goals: a change to the CI `positions` check or to Path ownership. GitHub Projects (the
  token has no `read:project` scope). Commit signing. Organization isolation (S09).
- Affected: `docs/team.md`, `docs/ai-development-flow.md`, skills `start-feature`,
  `feature-discovery`, `feature-design`, `feature-plan`, `feature-execute`, `branch-finish`,
  `bug-fix`, `github-tracking` (with `scripts/gh.ts` and its test).

### Codebase findings

- Boundary rule: `docs/team.md:142-144` and `docs/ai-development-flow.md:323-324` say a holder
  of several positions "continues only into the positions it holds". `feature-execute`
  SKILL.md:50 repeats it. No skill asks the user at the boundary.
- Hand-off points per skill: SA → ARC `feature-discovery` step 7 and `feature-design` SKILL.md:38;
  ARC → BE/FE `feature-plan` step 10; BE/FE → ARC `feature-execute` SKILL.md:183-188;
  ARC records → QA `feature-execute` §6; QA → user `branch-finish`; end of build `feature-execute` §7 (SKILL.md:242-245).
- Plan author: `feature-plan` SKILL.md:19 (`ARC` writes the plan mini too). Path ownership gives
  `docs/plans/**` to all positions (`docs/team.md` §Path ownership), so CI allows any holder to
  commit a plan mini. The rule lives only in the skill.
- Fast tier forbids a contract, schema, permission, or cross-module change (`AGENTS.md` →
  Fast path). A Fast change therefore never needs an `ARC` path except `docs/plans/**`.
- GitHub tracking: `github-tracking` SKILL.md "Moments" creates the milestone and one issue per
  track only at plan approval. Its gate is the plan approval, so the SA phase has no issue.
  Bug tier: "no plan and no milestone" (stale: `bug-fix` now writes a plan mini).
- `gh.ts` commands (`.agents/skills/github-tracking/scripts/gh.ts:192-309`): labels, milestone
  create/close, issue create/tick/close, pr create/checks/view, branch restore, setting
  auto-delete. No assign and no comment. `issue create` takes no assignees. Labels are `track:*`
  and `job:*` only.
- Stale text: `github-tracking` SKILL.md says origin `mandalikaitdeveloper/erp-flamboyan`; the
  repo is `erp-mwsh` (`git remote get-url origin`).
- Collaborators with write access: `mikaeladityan`, `kujangga`, `ragellistiyono`, `Epheyy`,
  `mandalikaitdeveloper` (admin) (`GET /repos/{repo}/collaborators`, 2026-11-29).
- Practice: GitHub REST adds assignees with `POST /repos/{owner}/{repo}/issues/{n}/assignees`
  and comments with `POST /repos/{owner}/{repo}/issues/{n}/comments`
  (https://docs.github.com/en/rest/issues/assignees, https://docs.github.com/en/rest/issues/comments).
  [Likely] An assignee must have access to the repository; the four holders are collaborators.
- Practice: an `@login` in an issue comment notifies that user by their notification settings
  (https://docs.github.com/en/account-and-profile/managing-subscriptions-and-notifications-on-github).
- The token has scopes `repo`, `read:org`, `workflow`, `gist`; `projectsV2` is refused without
  `read:project` (GraphQL error, 2026-11-29).

### Weak points

1. More prompts for Mikael. A question at every boundary adds up to four stops on a Full job
   that Mikael runs alone. Evidence: the hand-off order has five positions (`docs/team.md:142`).
2. Two boards can drift. The PRD row and the GitHub issue state can disagree when a step fails
   after one write. Evidence: `github-tracking` already says the plan stays the source of truth.
3. A path holder can misjudge the tier. Kujangga could start a Fast fix that needs an API change.
   CI then fails on `apps/api/**` (`docs/team.md` §Path ownership), late.
4. Notification depends on each person's GitHub settings. [Guessing] Some members may not read
   GitHub email.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | In team mode on Standard and Full, when a session finishes the phase of one position and its holder also holds the next position, the agent asks: continue into the next position, or stop. Fast and Bug ask nothing | user, 2026-11-29 (#545, Q1) |
| BR2 | On "stop", the session commits, pushes the branch, writes the hand-off, and ends | user, 2026-11-29 ("langsung push git") |
| BR3 | In team mode, when one holder owns every path that a Fast or Bug change touches, that holder writes its plan mini and runs it alone | user, 2026-11-29 (#545) |
| BR4 | When a Fast or Bug change touches paths of two holders, `ARC` writes the plan mini and gives each task the owner position of its paths. In team mode such a plan mini may hold a `be` and an `fe` track (at most 3 tasks, no Standard trigger); each track gets its own executor question | user, 2026-11-29 (Q3, design D1) |
| BR13 | When the next position has several holders and this session's holder is one of them, the agent asks who takes it: this holder continues, or the other holder takes it in parallel. When this holder holds both `BE` and `FE`, one option runs both tracks in parallel (Orca or CLI workers, one worktree per track). Tracks start in parallel after the contract lock on Standard and Full (flow §6.2), and after the Plan stop on Fast and Bug. Standard and Full ask it at the boundary; Fast and Bug ask it at the Plan stop | user, 2026-11-29 (design D1, D2) |
| BR5 | `docs/prd/README.md` and `team:queue` stay the source of truth; GitHub mirrors them | user, 2026-11-29 (#545) |
| BR6 | A Standard or Full job gets one milestone and one issue per position phase at `start-feature` step 4, each assigned to the phase holder from the `Positions` answer. A Fast or Bug job gets one issue without a milestone only when the user says yes to the tracking question | user, 2026-11-29 (#545, Q4, Q5) |
| BR7 | A hand-off closes the phase issue and comments on the next phase issue with the next holder's login | user, 2026-11-29 (#545) |
| BR8 | `gh.ts` adds `issue assign` and `issue comment`; `issue create` takes assignees | Codebase findings (`gh.ts:192-309`) |
| BR9 | In team mode on Standard and Full, `start-feature` step 4 asks only the holders and GitHub tracking. Each position holder chooses its own roster at the start of its phase: `SA` the discovery executor; `ARC` the contract executor and the DESIGN and PLAN reviewer; `BE` and `FE` the track executor; `QA` the CODE branch reviewer and the QA final reviewer | user, 2026-11-29 (Q5, R2-Q1) |
| BR11 | Each holder records its roster answers in the plan's `Execution Context` and commits them at the start of its phase. Fields stay `PENDING` until then. `SA` writes its answer in the SA hand-off note; `ARC` copies it into the plan | user, 2026-11-29 (R2-Q2) |
| BR12 | Each holder chooses the run shape of its own phase (inline, or Orca or CLI workers for its own tasks). The cross-track `orchestrator` runs only when one holder holds every track of the job, for example Mikael with `be` and `fe` | user, 2026-11-29 (R2-Q3) |
| BR10 | When one holder holds every position a job needs (Fast, Bug, hotfix, or a Standard job run by Mikael alone), `start-feature` step 4 asks the whole roster at the start, as today | user, 2026-11-29 (Q5) |

### Acceptance criteria

| ID | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1 | Given team mode and Mikael holds `SA` and `ARC`, when the Ready stop passes, then the agent asks "Lanjutkan ke scope ARC?" with the options continue and stop |
| AC2 | BR1 | Given team mode and Epheyy holds only `SA`, when the Ready stop passes, then the agent asks no continue question and ends with the hand-off |
| AC3 | BR1 | Given solo mode, when a phase ends, then the agent asks nothing and continues (today's flow) |
| AC4 | BR2 | Given Mikael answers "stop" after the contract lock, when the session ends, then the branch is pushed, the PRD row is `contract-locked` with `Next: BE, FE`, and the hand-off comment exists |
| AC5 | BR3 | Given team mode and a Fast fix in `apps/web/**` only, when Kujangga starts it, then Kujangga writes and commits the plan mini and runs the Plan stop |
| AC6 | BR4 | Given a Fast fix that touches `apps/web/**` and `apps/api/**`, when Kujangga starts it, then the agent stops, names `ARC` (Mikael) as the plan mini author, and writes no plan |
| AC6b | BR4 | Given that plan mini from `ARC`, when it is approved, then T-rows in `apps/api/**` have `Owner: BE` and T-rows in `apps/web/**` have `Owner: FE` |
| AC6c | BR4 | Given a Fast fix with a `be` and an `fe` task and a change in `packages/shared/**`, when `ARC` writes the plan, then the agent escalates it to Standard (Fast trigger: contract change) |
| AC6d | BR13 | Given that plan mini with `FE` holders Kujangga and Mikael, when Mikael reaches the Plan stop, then the agent asks the `fe` holder: Mikael continues, or Kujangga takes it in parallel |
| AC6e | BR13 | Given `FE=Kujangga` is chosen, when the plan is approved, then Mikael runs only the `be` task, and the `fe` issue or hand-off names `@kujangga` |
| AC6f | BR13 | Given a Full job with `BE=Mikael` and `FE=Mikael`, when the contract lock ends, then the agent asks: run `be` and `fe` in parallel (workers, one worktree per track), continue into `be` only, continue into `fe` only, or stop |
| AC6g | BR13 | Given a Full job before the contract lock, when Mikael asks to start `fe`, then the agent refuses and names the missing contract SHA (flow §6.2) |
| AC6h | BR13 | Given an approved Fast plan mini with one `be` and one `fe` task and Mikael as both holders, when the Plan stop ends, then the agent offers parallel workers for the two tasks |
| AC7 | BR5 | Given a GitHub step fails after the PRD commit, when the session reports, then it names the failed GitHub step and the PRD row stays as committed |
| AC8 | BR6 | Given a Full job with roster `SA=Epheyy; ARC=Mikael; BE=Mikael; FE=Kujangga; QA=Ragel`, when step 4 ends, then a milestone and five phase issues exist with those assignees |
| AC8b | BR6 | Given a Fast job, when the user answers `tidak` to the tracking question, then no issue and no milestone exist; on `ya`, one issue with the holder as assignee and label `job:<type>` exists, and no milestone |
| AC9 | BR7 | Given the SA hand-off, when Epheyy stops, then the SA issue is closed and the ARC issue has a comment that names `@mikaeladityan` |
| AC10 | BR8 | Given `gh.ts issue assign --number 9 --logins kujangga`, when it runs, then it calls `POST /repos/{repo}/issues/9/assignees` with `["kujangga"]` (unit test with a fake `api`) |
| AC11 | BR8 | Given `gh.ts issue comment --number 9` without `--body-file`, when it runs, then it fails with a usage error and calls no API |
| AC12 | BR9 | Given a Full job with Kujangga as `FE` holder, when step 4 ends, then the plan's `fe` executor is `PENDING`, and Kujangga's session asks the `fe` executor at its phase start |
| AC13 | BR9 | Given a `PENDING` `fe` executor, when an `fe` task would start, then `feature-execute` blocks until the `FE` holder answers (flow §5 → Executor rule) |
| AC14 | BR10 | Given a Bug job that Mikael runs alone, when step 0 ends, then the agent asks the reviewer and the executor at once, as today |
| AC15 | BR9 | Given a Full job with `QA=Ragel`, when the ARC records hand-off reaches Ragel, then Ragel's session asks the CODE branch reviewer and the QA final reviewer (`agent:model` + effort) before any review starts |
| AC16 | BR11 | Given Kujangga answers the `fe` executor, when Kujangga's first `fe` commit lands, then the plan's `Execution Context` holds `fe executor: <agent:model>` in that commit, and no other field changed |
| AC17 | BR11 | Given Epheyy answers the discovery executor, when the SA hand-off is written, then the note names it, and `ARC` copies it into `Execution Context` when the plan is written |
| AC18 | BR12 | Given `FE=Kujangga` and `BE=Mikael`, when step 4 runs, then the agent does not ask the cross-track pipeline question, and Kujangga may start Orca workers for `fe` tasks only |
| AC19 | BR12 | Given Mikael holds every track of a Full job, when step 4 runs, then the agent asks the run shape (pipeline or inline) as today |

### Abuse cases

- A holder edits `docs/team.md` to grant themselves a position: blocked; `team:whoami` reads the
  policy ref, and CI accepts a `docs/team.md` change only from an `ARC` login (`docs/team.md`
  §Position guard). This job changes neither.
- A holder runs a Fast change outside their paths by claiming the Fast tier: CI `positions`
  fails on the paths (AC6 catches it earlier in the agent).

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user, #545 |
| C2 | Actors, permissions, scope | Clear | `docs/team.md` §Positions, §Path ownership |
| C3 | Scope and non-goals | Clear | user, #545; findings |
| C4 | Rules and examples | Clear | user, rounds 1–2 |
| C5 | Data, lifecycle, delete strategy | N/A | no data model; GitHub issues are closed, never deleted |
| C6 | States and transitions | Clear | `docs/prd/README.md` → Status values |
| C7 | UX flow and list mode | N/A | no screen; CLI prompts only |
| C8 | Edge, failure, and abuse cases | Clear | AC7 (ASSUMPTION), AC6, AC13, Abuse cases |
| C9 | Integrations and background work | Clear | GitHub REST (findings); AC7 failure path |
| C10 | Non-functional, privacy, compliance | Clear | no personal data beyond GitHub logins already in `docs/team.md` |
| C11 | Impact on modules and the contract | Clear | findings; no `@erp/shared` change |
| C12 | Terminology | Clear | `docs/team.md` terms (position, holder, hand-off, phase) |
| C13 | Completion signal | Clear | AC1–AC11 |

### Clarifications

#### Session 2026-11-29

- Multi-role boundary → ask each time (user, AskUserQuestion).
- Plan mini author in team mode → the holder of the touched paths (user).
- Communication → PRD + GitHub milestone and issues (user).
- Start → after `chore/whoami-base-branch` merged (PR #546, merged `51990ccdc`).
- Q1: Where does the boundary question apply? → Standard and Full only (user).
- Q3: A Fast or Bug change touches paths of two holders? → `ARC` writes the plan mini; tasks split by owner (user).
- Q4: GitHub issue for Fast and Bug? → optional: one issue without a milestone only on `ya` (user: "Optional saja").
- Q5: When are the milestone and phase issues created? → all at `start-feature` step 4; but each position holder chooses its own roster (executor, model) at its phase start; a single-holder job (hotfix, Bug, plan mini, urgent) sets the roster at the start (user).
- R2-Q1: What does each holder choose? → the executor and the reviewers that its position starts (user).
- R2-Q2: Where are the answers recorded? → the plan's `Execution Context`, `PENDING` until the holder commits; SA via its hand-off note (user).
- R2-Q3: Who chooses the run shape? → each holder for its own phase; the cross-track orchestrator only when one holder holds every track (user).
- D1 (design, conflict with flow §5 Executor rule "a plan mini has one track" and L143): may a team plan mini hold a `be` and an `fe` track? → yes, at most 3 tasks and no Standard trigger; and because Mikael also holds `FE`, ask whether Mikael continues `FE` or Kujangga takes it in parallel (user). Reopened BR4, added BR13; Ready asked again.
- D2: Mikael holds `BE` and `FE`; BE and FE run in parallel with Orca or CLI workers (user). BR13 gains the parallel option; AC6f–AC6h.
- ASSUMPTION: a failed GitHub step after the PRD commit is reported, and the PRD row stays as committed (AC7; default, not asked).

### Ready

Ready: 2026-11-29, user (Mikael Aditya N) — the Definition of Ready holds (`feature-discovery` step 7).
Ready again: 2026-11-29, user, after design D1–D2 reopened BR4 and added BR13.

SA hand-off note (SA → ARC, both Mikael Aditya N):
- Self-review SA: every BR has at least one AC; BR1, BR4, BR6, BR9, BR12 have a negative or
  boundary case (AC2, AC3, AC6, AC8b, AC13, AC18); no screen, so no `ui.md`; no organization scope.
- SA roster: discovery executor `claude:opus-5-5` (this session).
- Open for ARC: the twin-file list for the boundary rule (`docs/team.md`, flow, `feature-execute`);
  the stale origin name in `github-tracking`; the size split option (one branch, user preference).

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T2 | claude:opus-5-5 | bb8ce8bbf | `feature-discovery` Definition of Ready | – | copied from the SA hand-off note: every BR has an AC; negative or boundary cases AC2, AC3, AC6, AC6c, AC6g, AC8b, AC13, AC18; no screen; no organization scope |
| self-review ARC | T9 | claude:opus-5-5 | 87b01809f | `feature-plan` Checklist | – | every task has Owner, REQUIRED SKILL, Verification; groups SA → ARC → QA end with self-review and hand-off rows; QA group has BB, WB, sign-off; N2 maps BR1–BR13 to tasks; one track, no shared path; Execution mode PENDING |
| review | – | codex:gpt-6-luna high | 87b01809f | DESIGN+PLAN r1 | 0 | `REVISE`: F1 medium (second-track twins) accepted, fixed in `b0f0708a0`; `docs/reviews/2026-11-29-team-flow-handoff-plan-r1.md` |
| review | – | codex:gpt-6-luna high | b0f0708a0 | DESIGN+PLAN r2 (delta) | 0 | `APPROVED`, no findings; `docs/reviews/2026-11-29-team-flow-handoff-plan-r2.md` |
| build | T4 | claude:sonnet-5-5 | ecfc1a796 → 6fbf1481c | `bun test ./.agents/skills/github-tracking/scripts/`; `bun run test:scripts`; `bun run typecheck:scripts` | 0 | RED: import error `Export named 'LABELS' not found` (0 pass, 1 fail); GREEN: 16 pass, 0 fail; `test:scripts` 297 pass; typecheck clean. Added: `issue assign`, `issue comment`, `--assignees`, optional `--milestone`, five `position:*` labels. No lesson |
| build | T5 | claude:sonnet-5-5 | 6fbf1481c → d604203fb | `rg -n 'continues only into' docs AGENTS.md .agents`; `rg -n -i 'second track' docs/ai-development-flow.md .agents/skills`; `bun run check:workflow`; self-check | 0 | owner `docs/team.md` §Position boundary (boundary question, holder choice, parallel `be`/`fe`, plan mini author, roster); `continues only into` prints only `docs/team.md:143` (the `feature-execute` twin wraps lines, T7 fixes it); flow hits scoped to solo or team limits (N3); `feature-plan` SKILL.md:30 is T7; check:workflow 0 error; no lesson |
| build | T6 | claude:sonnet-5-5 | d604203fb → dc291fe5c | `bun run check:workflow`; self-check | 0 | `start-feature` step 0 and step 4 (team: ask only `Positions` and `GitHub tracking`; milestone and phase issues at step 4), `feature-discovery` step 7 and `feature-design` (SA roster in the SA hand-off note; boundary question cites `docs/team.md`), `orchestrator/references/roster.md` (cross-track only when one holder holds every track); check:workflow 0 error; sentence pass clean; no lesson |
| build | T7 | claude:sonnet-5-5 | dc291fe5c → 6a0532494 | `rg -n 'the plan mini included' .agents docs AGENTS.md`; `bun run check:workflow`; `bun run check:plan-gate`; self-check | 0 | plan mini author, Plan mini step 3 scoped to solo (N3), per-position fields in `templates/plan.md` and `plan-mini.md`, `feature-execute` Position check, hand-off, §7 cite the boundary question; `bug-fix`, `branch-finish` updated; `continues only into` twin removed from `feature-execute` and flow; check:workflow 0 error; check:plan-gate ok; one remaining `the plan mini included` hit: `design-board/SKILL.md:50` (render rule, different meaning, file outside T7 Files, left unchanged); no lesson |
| build | T8 | claude:sonnet-5-5 | 6a0532494 → 59aa64623 | `rg -n 'erp-flamboyan' .agents/skills/github-tracking`; `bun run test:scripts`; `bun run check:workflow`; self-check | 0 | Moments table has job start (milestone, phase issues, assignees), Plan stop Fast/Bug (`ya` only, no milestone), hand-off (PRD first, close, comment with `@<login>`); origin `erp-mwsh`; `test:scripts` covers `./.agents/skills`; new `templates/issue-phase.md`; rg prints nothing (exit 1) after the `User-Agent` value in `gh.ts` changed to `erp-workflow` (T4 file, inside the docs ownership row); test:scripts 297 pass; typecheck clean; no lesson |
| build | T10 | claude:sonnet-5-5 | 59aa64623 → cdc173743 | `grep` of the Status line and index row | 0 | ADR 0021 Status `Accepted (2026-11-29, T10; proposed 2026-11-29, ...)`; `docs/architecture/README.md` row `Accepted (2026-11-29)`; plan link resolves; no lesson |
| hand-off | T11 | claude:opus-5-5 | cdc173743 | – | – | ARC → QA (both Mikael Aditya N); boundary question asked (ADR 0021 §2); deviations of T4–T8 accepted: optional `--milestone`, `--logins`, generic User-Agent, plan-mini tracking line; design-board "the plan mini included" is another meaning (render rule), kept |
| fix | F1 | claude:sonnet-5-5 | 78ecf9fa4 → (this commit) | `bun run check:workflow`; `bun run test:scripts`; `rg -n "roster included" .agents docs AGENTS.md` | 0 | QA finding F1 (medium): the gates of `feature-discovery`, `feature-design`, and `feature-plan` say step 4 asks the whole roster. Each gate now says: in team mode on Standard and Full the holder asks the phase roster at the phase start (`docs/team.md` → Roster per position); solo and single-holder jobs use step 4. check:workflow 0 error; test:scripts 297 pass; remaining `roster included` hits are history only (lesson L318 title, an old plan, the review record); no lesson |
| review | T13 | codex:gpt-6-luna high | 9e3efd3b1 | CODE branch r1 | 0 | `REVISE`: F1 medium (gates asked the whole roster) accepted; `docs/reviews/2026-11-29-team-flow-handoff-code-branch-r1.md` |
| review | T13 | codex:gpt-6-luna high | 44af798ab | CODE branch r2 (delta) | 0 | `APPROVED`, no findings; `docs/reviews/2026-11-29-team-flow-handoff-code-branch-r2.md` |
| qa | T12, T13 | claude:opus-5-5 | 44af798ab | QA report | – | 27 BB rows and 13 WB rows PASS; Q1 fixed in `44af798ab`; `docs/qa/2026-11-29-team-flow-handoff.md` |
| self-review QA | T14 | claude:opus-5-5 | 44af798ab | `docs/qa/README.md` checklist | – | every AC has a BB case, every BR a WB row, every finding a status; no secret in the evidence; lesson L350 |
| hand-off | T15 | claude:opus-5-5 | 44af798ab | – | – | QA sign-off Mikael Aditya N; next `branch-finish`, end stop to the user; Finish: stop before push |
