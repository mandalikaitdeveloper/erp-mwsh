---
name: feature-plan
description: Plan phase. Fast and Bug get a plan mini (1-3 tasks, Plan stop). Standard and Full get one plan in docs/plans/ with the contract lock first, a task table (track, owner position, files, REQUIRED SKILL, rules, Verification), ownership per track, Execution Context with positions, and a ledger. Use after feature-design, or for "bikin plan", "pecah jadi task", "rencana implementasi".
---

# Feature Plan

**Team mode position:** `ARC`, or the path holder for a plan mini. Run `bun run team:whoami` first. Another position's work gets
the refusal of `docs/team.md` → Position guard, even when the user insists.

A plan says **who does what, in which order, checked how**. The layer skills say how to write
the code, so the plan does not repeat it. Templates: `templates/plan.md` (Standard, Full) and
`templates/plan-mini.md` (Fast, Bug).

Plan gate (flow §5): until the plan is approved, change only `docs/plans/`, `docs/modules/`,
`docs/architecture/` (ADR drafts), `docs/reviews/`, `docs/lessons/`, the `docs/prd/README.md` row, `.design-board/`, and `/tmp/<topic>/`. Every
other path waits, on every tier. "Skip the plan" from the user counts as the approval.

Owner (`docs/team.md`): `ARC` writes the plan of Standard and Full. The plan mini author follows
`docs/team.md` → Position boundary → Plan mini author. The holder of every touched path writes it.
`ARC` writes it when the paths belong to two holders. In `solo` mode the one developer holds `ARC`.

## Plan mini (Fast, Bug)

1. Copy `templates/plan-mini.md` to `docs/plans/YYYY-MM-DD-<topic>.md`.
2. Fill `## Brief` and `## Design` (at most 10 lines). Bug: the `bug-fix` capture, the failing
   test that T1 writes, the expected result with its source, and the root cause with
   `path:line`. Fast: the approach, the files, and the reason.
3. Write 1–3 tasks in the same table shape as the full plan, with the `Owner` column, so the
   board draws them. No per-position groups and no `## Per position` table: the last task names
   the hand-off. A fourth task or a Standard trigger means a wrong tier: escalate (flow §2.0
   rule 4). In solo mode a second track also means a wrong tier. In team mode a plan mini may
   hold one `be` and one `fe` track (`docs/team.md` → Plan mini author).
4. Fill `## Execution Context`: mode `1`, `Transport: inline`, `Main executor: PENDING`, the
   reviewer from the step 0 line, the cap, `Team mode`, and `Positions`. Team mode with two
   tracks: `Main executor` becomes `be executor` and `fe executor`, both `PENDING`. A plan mini
   has no other roster field (`templates/plan-mini.md`). `Finish` is `stop before push` unless the user
   named another.
5. Run `design-board` with `--plan <plan>` (no `--open` needed; give the user the path).
   Commit the plan mini alone as `docs(plan): <topic>`.
6. Ask the Plan stop in one message (flow §5): the plan path, the board path, `Setujui plan?
   ya / revisi <apa>`, and `Main executor?` as a choice of the detected `agent:model` values
   (flow §5 → Executor rule). Never pre-fill the executor. Record both answers in
   `## Execution Context`. Team mode: ask the holder choice and the parallel option for each
   track at this stop (`docs/team.md` → Position boundary).
   Commit the approved plan mini alone before the first commit that changes code (L347).
   Then start in mode 1. No doc review.

## Full plan (Standard, Full)

**Gate:**
- Classify escalated fixes touching both `apps/api` and `apps/web` as Full tier (L143).
- Run `start-feature` steps 0–4 before this skill, also when the user starts here (L318). In team
  mode on Standard and Full, the `ARC` holder asks its roster at the phase start (`docs/team.md` →
  Roster per position). In solo mode, and for a single-holder job, the roster comes from step 4.
- `feature-discovery` passed the Ready stop, and `feature-design` wrote the module docs: the
  folder on Full, the delta in the touched files on Standard. A platform change has no module
  folder: its input is the ADR in `docs/architecture/` plus the `## Discovery` section of the
  plan (`feature-design` → platform row). The user approves the docs together with the plan in
  the start bundle (flow §5), not before.
- Keep `## Ledger` the last section of the plan; place `## Discovery` above it (L314).

## Steps

1. **Read** the module docs that `feature-design` wrote (Full: the folder; Standard: the delta;
   platform: the ADR and the plan's `## Discovery`; the user approves them in the start bundle), the affected code (`docs/conventions/discovery.md`), the rules of each track (`backend-dev-flow/references/rules.md`,
   `frontend-dev-flow/references/rules.md`), and the layer → skill maps in
   `backend-dev-flow` and `frontend-dev-flow`.
2. **Write the change brief** (5–10 lines): what changes, why, links to the module doc sections,
   non-goals. Standard tier links the module docs delta and adds the codebase findings
   (`docs/conventions/discovery.md` §5).
   Check existing module README rule and AC IDs before assigning new IDs (L146).
   - A platform change with no module folder still needs diagrams when it changes structure.
     A platform or architecture change writes an ADR in `docs/architecture/` with Mermaid
     blocks: topology, dependencies, request flow, and an ERD when tables change. A module
     change updates the module's `data.md` or `flow.md` instead. The change brief links them.
3. **Write the tasks** as one table (rules below) in `docs/plans/YYYY-MM-DD-<topic>.md`.
4. **Write the ownership table** for every track (rules below).
5. **Add `## Execution Context`** and an empty `## Ledger`. Copy the run shape and roster answers
   from `start-feature` step 4 (`Transport`, `Orchestrator`, executors, `Doc author`, reviewers,
   cap, finish, `GitHub tracking`, `Team mode`, `Positions`). Team mode: the contract executor
   (`ARC`) and the `be` executor (`BE`) are two fields, also with one holder. In team mode
   `start-feature` step 4 asks only `Positions` and `GitHub tracking`. Each holder fills its own
   fields at its phase start (`docs/team.md` → Position boundary → Roster per position). Keep
   `PENDING` for every field not decided yet. `Execution mode` is always `PENDING` here: the start bundle
   asks it. Every executor field follows the Executor rule (flow §5 →
   Executor rule): never pre-filled, and a `PENDING` executor blocks execution.
6. **Check** the plan against the checklist. Commit it (`docs(plan): <topic>`).
7. **Approval:** load the `design-board` skill and run its render script with `--plan <plan>`
   (add `--module docs/modules/<module>` only when that folder exists, and `--doc <file>` for
   each ADR or design doc the brief links) and `--open`, so the user sees the diagrams and the
   task graph. In a pipeline, the orchestrator runs the PLAN review loop first;
   inline, when `Doc reviewer` is not `none`, run `.agents/prompt-review.md` stage PLAN first
   (Full; its DESIGN review ran in `feature-design`). On Standard, that stage is one combined
   DESIGN+PLAN review of the module docs delta and the plan (flow §7).
   When you ask the start bundle, set the PRD rows to `Next: USER` (status stays `designed`).
   Then ask the start bundle in one message (flow §5): the module docs, the plan, the execution
   mode, and every `PENDING` executor, each as a choice. Record the answers in the plan.
8. **Self-review.** When `ARC` writes the plan, it copies the SA self-review from the SA
   hand-off note as the first ledger row `self-review SA`. Before the start bundle, `ARC` checks
   the plan against the checklist and adds the ledger row `self-review ARC`.
9. **After the approval, before any contract task:** commit the approval first
   (`docs(plan): <topic> approved`). In that commit:
   - Set the module rows in `docs/prd/README.md` to `planned` with the plan link. Change only
     rows that exist. A Standard change without a row skips this.
   - Set `Next: ARC` when the plan has contract tasks. Otherwise set the track positions.
   - Record the execution mode.
   - Replace each `planned (<plan path>)` placeholder in `docs/modules/<module>/` with the plan
     path.
   - With `GitHub tracking: yes`, run `github-tracking` → Plan approved, and add the `## GitHub`
     section with the milestone and issue numbers.
10. **Hand-off (team mode).** `ARC` then commits the contract lock task. That commit is the
    hand-off SHA, and it sets the rows to `contract-locked` with `Next: BE, FE` (the plan's
    tracks). Without contract tasks, the approval commit is the hand-off SHA, and it sets
    `contract-locked` itself. `ARC` hands the SHA to `BE` and `FE` with their holders' names.
    Then `ARC` stops. A holder of the next position gets the boundary question first
    (`docs/team.md` → Position boundary).

## Task rules

| Column | Rule |
|---|---|
| `#` | `T1`, `T2`, … Numbers are labels, not order. `Depends` sets the order |
| `Track` | `contract`, `be`, `fe`, `be-<module>` (a second backend module), `docs`, or `qa` |
| `Owner` | Exact header `Owner` (`design-board` reads it). One position code: `SA`, `ARC`, `BE`, `FE`, or `QA` (`docs/team.md` → Positions). `ARC` for `contract`, `BE` for `be` and `be-<module>`, `FE` for `fe`, `SA` for discovery docs and `ARC` for the records task in `docs`, `QA` for `qa`. An executor session runs only the tasks whose owner position its holder holds (`docs/team.md` → Position boundary) |
| `Layer` | The layer name from the dev-flow map: migration, shared contract, module scaffold, endpoint, auth, jobs, api-client, route, form, ui, tests, docs |
| `Files` | Exact paths or folders. Tests the task writes are listed too |
| `REQUIRED SKILL` | One or more skill names from the dev-flow maps. Never empty. A `self-review` row names the skill whose checklist it runs; the `QA` self-review row writes `none (QA checklist: docs/qa/README.md)`, because no skill owns that checklist. A `hand-off` row writes `none (hand-off)`: it loads no skill, and `docs/team.md` → Hand-offs governs it. The holder's session runs `self-review` and `hand-off` rows; a worker never gets them. Add the cross-track feature skill (`import-pipeline`, `export-csv`, `print-report`, `sheet-sync`, `file-upload`) to every task of that feature, on both tracks. That skill lists example task rows (`import-pipeline/references/plan-rows.md`, `export-csv/references/plan-rows.md`, or its Plan task rows section) |
| `Rules` | Rule IDs that the reviewer checks for this task |
| `Verification` | A command, or `visual: <screen>` for presentation-only UI. A web `.test.ts` file and a hook `use.*.test.tsx` file run with `test:logic`; any other `.test.tsx` file runs with `test:ui` (L102, `apps/web/vitest.logic.config.ts`). A UI or asset task also gets a visual or browser check, not only a test command (L331) |
| `Depends` | Task IDs separated by commas (`T1, T2`), or `–`. The board also expands a range (`T1–T7`) and warns on any other token (L037) |

0. **Group by position.** Write one table. Order the rows by position in hand-off order:
   `SA` → `ARC` → `BE` / `FE` → `ARC` (records) → `QA`. Leave out the group of an `n/a`
   position. Each group ends with two rows (the `ARC` records group has only its `hand-off` row;
   `self-review ARC` is written once):
   - a `self-review` row (Layer `self-review`): the checklist the position runs, recorded as
     the ledger row `self-review <code>`;
   - a `hand-off` row (Layer `hand-off`): the commit or PR, the next position and its holder,
     and the stop (`docs/team.md` → Position boundary).
   The `QA` group always has the QA report tasks: black box, white box, self-review, and the
   hand-off row with the sign-off (`docs/qa/README.md`). Exception: a `solo` Standard or Full
   change with no endpoint, screen, or form change records `QA report: n/a — <reason>` in
   `Execution Context` and keeps only the QA self-review and hand-off rows.
   Above the table, write the `## Per position` table: position, holder, tasks, done when,
   hand-off to.
1. **One task = one commit** in one layer and one track. Self-review and hand-off rows add no
   code commit. Split a task that needs two skills
   from different tracks.
2. **Contract first.** Plan the contract lock as one task with one commit: migrations, enums, shared schemas (L111).
   When the lock refines a request schema, also export its unrefined base for the FF02 form (L397).
   Check each contract-lock path against flow §6.2; never copy contract rows from an earlier plan (L338).
   When the plan adds permission keys, list `permission-dependencies.ts` and `permission-levels.ts` in the contract row (L339).
   Keep the lock additive for `apps/api`: no nullable column change, no new required response field. The lock adds response fields as optional. A `be` task fills them and makes any nullable change with its readers (L212).
   Every contract lock Verification runs `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247).
   On Full with a frontend track, the `contract` task comes first:
   Prisma model and migration in `apps/api/prisma/` (only when the schema changes; else record
   the inspected model, flow §6.2 step 1). A worker cannot run `bunx prisma migrate dev`, so a
   migration task that a worker owns has two phases (`orchestrator` O4): the worker edits
   `schema.prisma` and stops (`Outcome: checkpoint`); the main session runs
   `bunx prisma migrate dev --create-only --name <name>` (user-approved, `ask` list); the
   worker reviews the SQL, removes unintended `DROP` statements (`backend-database`), applies
   it, runs `test:migration`, and commits. A later `be` migration uses the same phases.
   Then → `@erp/shared` schemas
   (`packages/shared/src/<module>/<scope>/<scope>.schema.ts` with its `.schema.test.ts`), enums
   in `packages/shared/src/enums.ts`, permission keys in
   `packages/shared/src/rbac/permissions.ts` (flow §6.2). The contract
   lock registers no placeholder route and no stub handler: routes come in `be` tasks with a real
   handler, `validate(...)`, and `requirePerm(...)`. The `fe` track types against the
   `@erp/shared` DTOs. Until the `be` track merges, a new frontend feature folder has no backend
   `*.route.ts`, so `check:parity --strict` fails (exit 1) in the `fe` worktree; that is expected.
   Run `bun run check:parity` (warnings only) there. The
   strict parity check runs after the merge (`orchestrator` O7, `branch-finish`). Every `fe` task
   depends on the last contract task.
3. **Test-first is visible.** Where `docs/conventions/testing-policy.md` requires TDD, the
   `Verification` names the test that fails first.
4. **No code** in the plan. Add a short note under the table only for a decision the skill
   template cannot show, for example a query shape or a lock order. Link it from the task:
   `see N3`.
   In a note, write the present code with `path:line` first, then the change and its task ID (L227).
   When a note fixes a shared hook gap, run `codegraph callers` on the hook; list every caller in the note (L229).
5. **Docs last.** The records task (`ARC`) sets the module docs in `docs/modules/<module>/` to
   `implemented`. It sets the PRD row to `qa` with `Next: QA`. In solo mode, `branch-finish` step 3
   later sets `implemented` (`docs/prd/README.md` → Status values). When endpoints change, it also
   updates the Postman collection (`module-documentation` → ERP records). It runs after the tracks merge and before the CODE
   branch review. UI scope gets black box cases in the QA report (`QA` group), not a new UIT
   document; a running scope whose plan already names a UIT document keeps it.
6. **Gates are not tasks.** The security gate runs per track after its last task. The code review
   gate runs per track on Full, and once for the whole branch on Standard (flow §7). Do not list them as tasks. The QA final
   review is the exception: it is the `QA` group of tasks (rule 0). The `orchestrator` calls this point the track's "security
   checkpoint".
7. Before you write a test path into a Verification, check the glob of the package script that runs it (L120).
   Copy each ui.md list loading mode value, staleTime included, into the api-client task Verification (L396).
8. Never put a pipe character in a task cell; write rg alternatives with -e flags (L159).
9. Make the last `fe` task Verification check each `ui.md` `Elements` row and permission matrix line against the component (L230).
10. Name the app typecheck in the Verification of every test task: `bun test` does not type-check (L319).
11. Plan one held-lock race test for each write path that takes a mode gate, not one per feature (L381).

## Ownership rules

Before extending a shared constant object or a request converter, find exact-object assertions and list each affected test file (L148).
Before adding a named DB constraint, find exact-list assertions of constraint names and list each test file (L148).
Before adding a golden fixture set, list `golden-fixtures.arch.test.ts` and its exact folder list in the task files (L148).

One row per track. A worker writes only its `May write` paths.

- Files in `docs/ai-development-flow.md` §6.3 have exactly one owner in the plan.
- `contract` owns `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`,
  `packages/shared/src/<module>/`, `packages/shared/src/enums.ts`, the permission registry
  (`packages/shared/src/rbac/permissions.ts`) until the contract SHA exists. After that, `be` owns
  them. A contract change after the lock goes through `be` and pauses `fe`. In `team` mode `ARC`
  owns the contract files also after the lock: a contract change goes through `ARC` and pauses
  `fe` (`docs/team.md` → Rules that change from `solo`).
- `be` owns `apps/api/src/modules/application/<module>/` (the route registration in
  `<module>.route.ts` included), `apps/api/src/modules/application/app.routes.ts`, and
  `apps/api/src/test/<module>/`. The contract track never writes a route (flow §6.2).
  `fe` owns its feature folder, its routes under `apps/web/src/app/(application)/<module>/`,
  its tests under `apps/web/src/test/<module>/`, and the generated
  `apps/web/src/routeTree.gen.ts`. When the plan adds a permission key, `fe` also owns
  `apps/web/src/features/rbac/permission/permission-scopes.ts`: each new key needs a scope
  there, or `apps/web/src/test/rbac/permission-scopes.test.ts` fails (`frontend-auth`
  Checklist A).
- `docs/qa/<date>-<topic>.md` belongs to `QA` on `<branch>`, after the records commit. No other
  track writes it.
- Team mode: `ARC` owns only the §6.3 Backend data and Contract rows. Each other §6.3 file has
  one writing position in the plan: `BE` for backend wiring (`app.routes.ts`), `FE` for frontend
  wiring (`routeTree.gen.ts`, `permission-scopes.ts`).
- `docs` belongs to the plan owner on `<branch>`. Its tasks run after the tracks merge and
  before the last CODE review (flow §7), so the approved commit holds the status edits.
- Two tracks never share a file. If they must, merge the two tasks into one track.
- Before the plan commit, grep each file named in one ownership row against the folder rows of the other tracks (L228).
- Before you write the table, grep tests and screens outside the module for each renamed label or
  removed symbol. Give each hit an owner row (L055).
- Before a plan changes a read value, grep tests outside the module that assert it; give each an owner row (L174).
- Before a plan bounds a shared query field, grep `apps/api/src/test` for values above the new bound; list each file (L287).
- Before you list a component file, check that the component has a caller: `codegraph callers <symbol>` (L103).
- Before the plan adds a member to an `@erp/shared` union or enum, grep `apps/web` for its narrowings (L115). Solo mode: put each web fix in the contract-lock task. Team mode: `ARC` cannot write the BE- or FE-owned paths of `apps/api` and `apps/web`. `ARC` keeps its own paths there, such as `apps/api/prisma/**` and `apps/api/src/rpc.ts` (`docs/team.md` → Path ownership). List each caller fix in the hand-off with its type error. Make it the first task of the owning track (`fe` or `be`). The lock's Verification is the `packages/shared` gate plus the app type checks, with errors only in the listed callers (flow §6.2 step 4). The first track task's Verification is the type check of its app, green.
- Before a task makes a field required or not null, grep every caller and literal fixture; list each file (L121).
- Remove a shared schema that both tracks consume only after both tracks merge (L246). Give the removal its own contract-owner task: `ARC` in team mode, the `be` owner in solo mode.
- Name a new FE feature folder by the BE module path; put `check-parity --strict` in the last `fe` task (L135).
  Give each BE route folder its own FE folder; one FE folder for two BE folders fails parity (L135).
- Before a plan hooks a side effect onto a write, grep that write repo-wide; list every call site (L167).
- When a command becomes a field's only writer, remove that field from every other request schema and service (L216).
- Before a plan replaces a package script, grep every caller that passes it arguments; keep their meaning (L278).

## Checklist

- [ ] Every task has `Owner`, `REQUIRED SKILL`, `Rules`, and `Verification`.
- [ ] Rows are grouped in hand-off order; each group ends with a `self-review` and a `hand-off`
      row; the `QA` group has black box, white box, and sign-off rows.
- [ ] `## Per position` lists every position with its holder, tasks, done when, and hand-off.
- [ ] `QA report` in `Execution Context` copies the QA scope of the module README
      (`## Acceptance criteria`). A platform change without a module folder copies it from the
      plan's Discovery section. Otherwise record `n/a — <reason>` where `docs/qa/README.md` allows it.
- [ ] `Positions` names a holder or `n/a` for every position; no needed position is `PENDING`
      (team mode).
- [ ] No `fe` task can start before the contract SHA (Full with a frontend track).
- [ ] Every file in §6.3 that the plan touches has one owner.
- [ ] No two tracks list the same path.
- [ ] Every acceptance criterion and every business rule from the module docs maps to a task's `Verification` (L007).
- [ ] Each screen AC maps to a UI test of its rendered value; an API test alone misses the screen (L217).
- [ ] Each clause of a multi-clause acceptance criterion maps to its own test case (L268).
- [ ] When a rework removes tests, list each rule they proved; name its new test in a task Verification (L234).
- [ ] The records task updates the module docs, the PRD row, and Postman; no new UIT document.
- [ ] `Execution Context` exists. Roster answers are copied; undecided fields and
      `Execution mode` are `PENDING`.
- [ ] No pasted code beyond short notes.

## Anti-patterns

| Do not | Do instead |
|---|---|
| Paste full code for each step | Name the skill; it holds the template |
| One task per file | One task per commit-sized layer change |
| "Write tests" as a final task | Tests go with the task they verify |
| Shared files in two tracks | One owner; merge the tasks |
| Ask for the mode while planning | Ask it in the start bundle, with the plan approval |
| Let one session run tasks of a position its holder does not hold | Stop at the hand-off; the next holder starts its own session |
| Save the plan in `docs/superpowers/plans/` | That folder is history; new plans go in `docs/plans/` |
