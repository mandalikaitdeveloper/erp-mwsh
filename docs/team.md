# Team

This file sets the team mode. The workflow reads it; the user changes it when the team
changes. One line decides the flow:

```
Mode: solo
```

| Mode | Who | Flow difference |
|---|---|---|
| `solo` | One fullstack developer plus agents | Default flow in `docs/ai-development-flow.md`. Tracks run in parallel only through agents (`orchestrator`) |
| `split` | One backend developer and one frontend developer, each with agents | §Split below: contract first, then one branch per track per developer, cross review, then one PR to `main` |

Change the mode in one commit on a `docs/` branch. `start-feature` step 0 reads the line and
states the mode. A mode change does not change the module docs or the plans already written.

## Split mode

The repo is a monorepo with shared files (`docs/ai-development-flow.md` §6.3). In split mode
the shared files and the contract have one owner: the backend developer. The frontend
developer starts only at the contract SHA. This is the contract-first pattern: the contract is
the bottleneck on purpose, so both tracks build against the same types.

```mermaid
sequenceDiagram
    participant S as shared + contract (BE dev)
    participant BE as BE dev
    participant FE as FE dev
    S->>S: Prisma migration, @erp/shared schemas, permission keys
    S-->>BE: contract SHA
    S-->>FE: contract SHA
    par
        BE->>BE: service, controller, route, jobs, tests
        FE->>FE: services, queries, hooks, routes, forms, tests
    end
    BE->>FE: review PR <branch>-be
    FE->>BE: review PR <branch>-fe
    BE->>S: merge both tracks into <branch>, PR to main
```

Rules that change from `solo`:

| Topic | `solo` | `split` |
|---|---|---|
| Roster (`start-feature` step 4) | Agents per role | Developer per track; agents under each developer. The backend developer is the main executor and the contract owner |
| Design and plan | One author | One author (either developer); the other developer reviews the docs and the plan before approval |
| Worktrees | One per agent track | One per developer: `<branch>-be`, `<branch>-fe`, from the contract SHA (§6.2) |
| Pull requests | One PR per feature | One PR per track into `<branch>`, reviewed by the other developer; then one PR from `<branch>` to `main` |
| Code review gate | Another model family | The other developer, with an agent reviewer of another model family under them |
| Contract change after the lock | Backend owner edits, frontend pauses | Same; the frontend developer rebases on the new SHA, runs the type check, and says so in the track PR |
| GitHub tracking | Optional | Recommended: one issue per track makes the hand-off visible (`github-tracking`) |

Scope is flexible. One plan can cover a full product area with many modules when the design
session produced all module docs at once (`docs/prd/README.md`), or one module at a time. The
contract lock covers every module in the plan before any frontend task starts.
