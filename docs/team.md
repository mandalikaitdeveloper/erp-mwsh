# Team

This file sets the team mode and the position holders. The workflow reads it; the user changes
it when the team changes. One line decides the flow:

```
Mode: solo
```

| Mode | Who | Flow difference |
|---|---|---|
| `solo` | One fullstack developer plus agents. This person holds every position | Default flow in `docs/ai-development-flow.md`. Tracks run in parallel only through agents (`orchestrator`) |
| `team` | Several people. Each person holds one or more positions from the table below, each with agents | §Team mode below: each position owns its phase output, self-reviews it, and hands it off. QA reviews all work last |

Change the mode or a holder in one commit on a `docs/` branch. `start-feature` step 0 reads the
`Mode:` line and the holders and states them. A change here does not change the module docs or
the plans already written.

## Positions

| Code | Position | Holder |
|---|---|---|
| `SA` | System Analyst | - |
| `ARC` | System Architect | - |
| `BE` | Backend developer | - |
| `FE` | Frontend developer | - |
| `QA` | QA Security | - |

- One person can hold several positions, for example `ARC` and `BE`.
- In `team` mode, write the person's name in `Holder`. `-` means "not set in this file". The
  plan then asks the holder per job.
- A position that a job does not need is `n/a` in the plan, for example `FE=n/a` for a
  backend-only change.
- Every needed position has a holder before design starts. A missing holder is `PENDING` and
  blocks the job (`start-feature` step 4).
- In `solo` mode the one developer holds every position. The plan still records
  `Positions: SA=<name>; ARC=<name>; BE=<name>; FE=<name>; QA=<name>`.

## Team mode

Each position owns one part of the lifecycle. Every position self-reviews its own output before
the hand-off. QA reviews all work last, before the end stop.

```mermaid
sequenceDiagram
    participant SA as SA (System Analyst)
    participant ARC as ARC (System Architect)
    participant BE as BE dev
    participant FE as FE dev
    participant QA as QA Security
    participant U as User
    SA->>SA: feature-discovery, README (BR, AC, abuse cases), ui.md Screen flow + Elements
    SA->>U: Ready stop
    SA-->>ARC: hand-off (Ready passed, self-review SA)
    ARC->>ARC: api.md, data.md, flow.md, ADR, plan
    ARC->>U: start bundle (docs + plan + execution mode)
    ARC->>ARC: contract lock commit (Prisma, @erp/shared, permission keys)
    ARC-->>BE: hand-off SHA (contract or plan commit)
    ARC-->>FE: hand-off SHA (contract or plan commit)
    par
        BE->>BE: service, controller, route, jobs, tests, affected tests + type check
        FE->>FE: services, queries, hooks, routes, forms, tests, affected tests + type check
    end
    BE->>FE: peer CODE review of PR <branch>-be
    FE->>BE: peer CODE review of PR <branch>-fe
    BE-->>ARC: hand-off (track checks green, track PR merged into <branch>)
    FE-->>ARC: hand-off (track checks green, track PR merged into <branch>)
    ARC->>ARC: records: module docs status, PRD row, Postman
    ARC-->>QA: hand-off (records commit)
    QA->>QA: full verify once, CODE branch review, final security review, black box, white box, QA report
    QA->>U: end stop with QA sign-off
    U->>U: merge <branch> to main
```

### Ownership per position

| Position | Owns | Done when | Self-review |
|---|---|---|---|
| `SA` | `feature-discovery`: the problem, the BR and AC rows (Example Mapping). Module `README.md`: purpose, actors, business rules, acceptance criteria, abuse cases. `ui.md` Screen flow and Elements (UI-first) | The Ready stop passed, and the SA hand-off note records the SA self-review (`feature-design` step 6 part A). No plan exists yet, so `ARC` copies it into the plan ledger as the first `self-review SA` row when it writes the plan | Every BR has at least one AC, every AC has a negative or boundary case, every screen element names its data source |
| `ARC` | `api.md`, `data.md`, `flow.md` (states, jobs), ADRs, the plan (`feature-plan`), and the contract lock commit: Prisma schema and migration, `@erp/shared` schemas, DTOs, and enums, permission keys | The start bundle is approved, the `self-review ARC` ledger row exists, and the hand-off SHA exists. With contract tasks in the plan, the hand-off SHA is the contract commit with `bun run --cwd packages/shared gate` green (a contract lock on Full with a frontend track, flow §6.2). Without contract tasks, it is the commit that holds the approved plan | Every endpoint has a consumer, every field has a source, every task names its skill, rule IDs, and Verification |
| `BE` | The `be` track tasks of the plan | Every `be` task has a ledger row, the affected tests and the API type check are green, the `backend-security-review` checklist ran as a self-review, and the track PR is open. The full gate runs once on the final commit (flow §1.8), not per track | `backend-security-review` checklist on the own diff, `self-review BE` ledger row |
| `FE` | The `fe` track tasks of the plan | Every `fe` task has a ledger row, the affected tests and the web type check are green, the `frontend-security-review` checklist ran as a self-review, and the track PR is open. The full gate runs once on the final commit (flow §1.8), not per track | `frontend-security-review` checklist on the own diff, `self-review FE` ledger row |
| `QA` | The final review of all work: the final backend and frontend security review, the CODE review by another model family (QA starts it and tracks it), black box testing, white box testing, and the QA report `docs/qa/<YYYY-MM-DD>-<topic>.md` | The QA report result is PASS, no high or medium finding is open, and the QA sign-off is in the report | Every AC row has a black box case, every BR has a white box row, every finding has a status |

Black box and white box testing are manual. The format is in `docs/qa/README.md`.

### Review rules

1. Every position self-reviews its own output before the hand-off. Record a ledger row
   `self-review <code>`, for example `self-review ARC`. `SA` works before the plan exists: it
   records its self-review in its hand-off note, and `ARC` copies it into the ledger as the
   `self-review SA` row when it writes the plan.
2. CODE review: on Full, BE and FE review each other's track PR. On Standard (one track), the
   peer position runs the one whole-branch CODE review (flow §7). An agent reviewer of another
   model family reviews under them (`.agents/prompt-review.md`). When the peer position is `n/a`, or
   its holder built the track under review, the agent reviewer of another model family is the
   CODE reviewer alone. QA still reviews last.
3. QA reviews last, on the integrated `<branch>`.
4. A builder never reviews its own code. When the QA holder also built a track, the final review
   of that track goes to another holder or to the agent reviewer.

### Position boundary

A position stops when its own work is done: the self-review row exists, and its commit and its
PR or hand-off are made. It never continues with the work of another position, even when it
could.

1. An agent session acts only for the positions that the plan's `Execution Context` records
   for its holder.
2. A task whose `Owner` position this session does not hold is out of scope. Stop and report.
3. A holder with several positions continues only into the positions it holds, in the hand-off
   order below (`SA` → `ARC` → `BE`/`FE` → `ARC` records → `QA`). Example: `ARC` after the contract lock starts no `be` task unless the same
   holder also holds `BE`.
4. `BE` after its track PR starts no `fe` task and no QA testing. `FE` after its track PR starts
   no `be` task and no QA testing.
5. The hand-off message names the next position and its holder. The next holder starts its own
   session.

### Hand-offs

| From | To | Gate |
|---|---|---|
| `SA` | `ARC` | Ready stop passed |
| `ARC` | `BE`, `FE` | Start bundle approved, hand-off SHA (the contract commit, or the plan commit without contract tasks) |
| `BE`, `FE` | `ARC` (records) | Affected tests, type check, and security gate green; on Full also the track peer CODE review `APPROVED`. Track PR merged into `<branch>` |
| `ARC` (records) | `QA` | Module docs status, PRD row, and Postman committed on `<branch>`. Then `QA` runs the full gate once (`orchestrator` O7 baseline) and coordinates the CODE branch review, then the QA report. No other position runs the full gate |
| `QA` | User | QA sign-off in the end stop |
| User | `main` | The user merges (`POLICY.md` → Manual merge rule) |

### Rules that change from `solo`

The repo is a monorepo with shared files (`docs/ai-development-flow.md` §6.3). In team mode
the contract files (§6.3 → Backend data and Contract rows) have one owner: `ARC`. The other
§6.3 files keep the one-writer rule: the plan names the position that writes each one, for
example `BE` for backend wiring and `FE` for frontend wiring. BE and FE start only at the
hand-off SHA. This is the contract-first pattern: the contract is the bottleneck on purpose, so both
tracks build against the same types.

| Topic | `solo` | `team` |
|---|---|---|
| Roster (`start-feature` step 4) | Agents per role | A holder per position; agents under each holder. One executor per track, asked as a choice |
| Discovery and design | One author | `SA` writes discovery, README, and `ui.md` Screen flow and Elements. `ARC` writes `api.md`, `data.md`, `flow.md`, and ADRs |
| Plan | One author | `ARC`. Every task row names its owner position |
| Contract lock | Backend executor | `ARC` commits it. `BE` and `FE` start at the hand-off SHA |
| Worktrees | One per agent track | `SA` and `ARC` work on `<branch>`. `BE` uses `<branch>-be` and `FE` uses `<branch>-fe`. Both start from the hand-off SHA. That is the contract SHA, or the Fork SHA (the approved plan commit) without a contract lock (§6.2, `orchestrator` O5). `QA` reads the integrated `<branch>` and writes only `docs/qa/`, its review records in `docs/reviews/`, and its rows in the plan ledger |
| Pull requests | One PR per feature | One PR per track into `<branch>`, reviewed by the peer developer; then one PR from `<branch>` to `main` |
| Code review gate | Another model family | Peer developer, with an agent reviewer of another model family under them. QA final review last |
| QA report | Required on Standard and Full when an endpoint, screen, or form changes. The agent fills white box; the user signs black box | Required on Standard and Full. `QA` fills both parts and signs off |
| Contract change after the lock | Backend executor edits, frontend pauses | `ARC` edits. `FE` rebases on the new SHA, runs the type check, and says so in the track PR |
| GitHub tracking | Optional | Recommended: one issue per track makes the hand-off visible (`github-tracking`) |

Scope is flexible. One plan can cover a full product area with many modules when the design
session produced all module docs at once (`docs/prd/README.md`), or one module at a time. The
contract lock covers every module in the plan before any frontend task starts.
