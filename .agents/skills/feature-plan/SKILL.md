---
name: feature-plan
description: Plan phase for Standard and Full tier changes — writes one compact plan in docs/plans/ with a change brief, the contract-lock tasks first, a task table (track, layer, files, REQUIRED SKILL, rule IDs, Verification, depends-on), the file ownership per track for parallel agents, the Execution Context, and an evidence ledger. No pasted code. Use after feature-design is approved, for any Standard-tier change, when the orchestrator reaches the plan phase, or when the user says "bikin plan", "pecah jadi task", "rencana implementasi", "siapkan untuk paralel".
---

# Feature Plan

A plan says **who does what, in which order, checked how**. The layer skills say how to write
the code, so the plan does not repeat it. Template: `templates/plan.md`.

**Gate:**
- Classify escalated fixes touching both `apps/api` and `apps/web` as Full tier (L143).
- Full tier: the module docs are approved (`feature-design`).
- Standard tier: no module docs needed before the plan. The plan starts with a short design
  note. If the change alters module behavior, the last task updates `docs/modules/<module>/`.

## Steps

1. **Read** the approved module docs (Full) or run discovery on the affected code (Standard,
   `docs/conventions/discovery.md`), the rules of each track (`backend-dev-flow/references/rules.md`,
   `frontend-dev-flow/references/rules.md`), and the layer → skill maps in
   `backend-dev-flow` and `frontend-dev-flow`.
2. **Write the change brief** (5–10 lines): what changes, why, links to the module doc sections,
   non-goals. Standard tier adds the design note here: approach, permissions, data change,
   contract change, and the codebase findings (`docs/conventions/discovery.md` §5).
   Check existing module README rule and AC IDs before assigning new IDs (L146).
   - A Standard change without module docs still needs diagrams when it changes structure.
     A platform or architecture change writes an ADR in `docs/architecture/` with Mermaid
     blocks: topology, dependencies, request flow, and an ERD when tables change. A module
     change updates the module's `data.md` or `flow.md` instead. The design note links them.
3. **Write the tasks** as one table (rules below) in `docs/plans/YYYY-MM-DD-<topic>.md`.
4. **Write the ownership table** for every track (rules below).
5. **Add `## Execution Context`** and an empty `## Ledger`. Copy the run shape and roster answers
   from `start-feature` step 4 (`Transport`, `Orchestrator`, executors, `Doc author`, reviewers,
   cap, finish, `GitHub tracking`, `Team mode`). Keep `PENDING`
   for every field not decided yet. `Execution mode` is always `PENDING` here: it is asked after
   the plan approval.
6. **Check** the plan against the checklist. Commit it (`docs(plan): <topic>`).
7. **Approval:** load the `design-board` skill and run its render script with `--plan <plan>`
   (add `--module docs/modules/<module>` only when that folder exists, and `--doc <file>` for
   each ADR or design doc the brief links) and `--open`, so the user sees the diagrams and the
   task graph. In a pipeline, the orchestrator runs the PLAN review loop first;
   inline, when `Doc reviewer` is not `none`, run `.agents/prompt-review.md` stage PLAN first.
   Then the user approves the plan once and chooses the execution mode. Record the mode in the
   plan.
8. **After the approval:** set the module rows in `docs/prd/README.md` to `planned` with the
   plan link (only rows that exist; a Standard change without a row skips this). When
   `Execution Context` says `GitHub tracking: yes`, run `github-tracking` → Plan approved and
   add the `## GitHub` section with the milestone and issue numbers. Commit with the mode
   (`docs(plan): <topic> approved`). In the same commit, replace each `planned (<plan path>)`
   placeholder in `docs/modules/<module>/` with the plan path.

## Task rules

| Column | Rule |
|---|---|
| `#` | `T1`, `T2`, … Numbers are labels, not order. `Depends` sets the order |
| `Track` | `contract`, `be`, `fe`, `be-<module>` (a second backend module), or `docs` |
| `Layer` | The layer name from the dev-flow map: migration, shared contract, module scaffold, endpoint, auth, jobs, api-client, route, form, ui, tests, docs |
| `Files` | Exact paths or folders. Tests the task writes are listed too |
| `REQUIRED SKILL` | One or more skill names from the dev-flow maps. Never empty. Add the cross-track feature skill (`import-pipeline`, `export-csv`, `print-report`, `sheet-sync`, `file-upload`) to every task of that feature, on both tracks. That skill lists example task rows (`import-pipeline/references/plan-rows.md`, `export-csv/references/plan-rows.md`, or its Plan task rows section) |
| `Rules` | Rule IDs that the reviewer checks for this task |
| `Verification` | A command, or `visual: <screen>` for presentation-only UI. A web `.test.ts` file and a hook `use.*.test.tsx` file run with `test:logic`; any other `.test.tsx` file runs with `test:ui` (L102, `apps/web/vitest.logic.config.ts`) |
| `Depends` | Task IDs separated by commas (`T1, T2`), or `–`. The board also expands a range (`T1–T7`) and warns on any other token (L037) |

1. **One task = one commit** in one layer and one track. Split a task that needs two skills
   from different tracks.
2. **Contract first.** Plan the contract lock as one task with one commit: migrations, enums, shared schemas (L111).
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
5. **Docs last.** The last task updates `docs/modules/<module>/` (status `implemented`). A task
   that adds or changes endpoints also updates the Postman collection and, for UI scope, the
   UIT document (`module-documentation` → ERP records).
6. **Gates are not tasks.** The security gate runs per track after its last task. The code review
   gate runs per track on Full, and once for the whole branch on Standard (flow §7). Do not list them as tasks. The `orchestrator` calls this point the track's "security
   checkpoint".
7. Before you write a test path into a Verification, check the glob of the package script that runs it (L120).

## Ownership rules

Before extending a shared constant object, find exact-object assertions and list each affected test file (L148).

One row per track. A worker writes only its `May write` paths.

- Files in `docs/ai-development-flow.md` §6.3 have exactly one owner in the plan.
- `contract` owns `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`,
  `packages/shared/src/<module>/`, `packages/shared/src/enums.ts`, the permission registry
  (`packages/shared/src/rbac/permissions.ts`) until the contract SHA exists. After that, `be` owns
  them. A contract change after the lock goes through `be` and pauses `fe`.
- `be` owns `apps/api/src/modules/application/<module>/` (the route registration in
  `<module>.route.ts` included), `apps/api/src/modules/application/app.routes.ts`, and
  `apps/api/src/test/<module>/`. The contract track never writes a route (flow §6.2).
  `fe` owns its feature folder, its routes under `apps/web/src/app/(application)/<module>/`,
  its tests under `apps/web/src/test/<module>/`, and the generated
  `apps/web/src/routeTree.gen.ts`. When the plan adds a permission key, `fe` also owns
  `apps/web/src/features/rbac/permission/permission-scopes.ts`: each new key needs a scope
  there, or `apps/web/src/test/rbac/permission-scopes.test.ts` fails (`frontend-auth`
  Checklist A).
- `docs` belongs to the plan owner on `<branch>`. Its tasks run after the tracks merge and
  before the last CODE review (flow §7), so the approved commit holds the status edits.
- Two tracks never share a file. If they must, merge the two tasks into one track.
- Before you write the table, grep tests and screens outside the module for each renamed label or
  removed symbol. Give each hit an owner row (L055).
- Before you list a component file, check that the component has a caller: `codegraph callers <symbol>` (L103).
- Before the plan adds a member to an `@erp/shared` union or enum, grep `apps/web` for its narrowings. Put each web fix in the contract-lock task (L115).
- Before a task makes a field required or not null, grep every caller and literal fixture; list each file (L121).
- Name a new FE feature folder by the BE module path; put `check-parity --strict` in the last `fe` task (L135).
- When you map tests to tasks by their imports, also grep the tests for `Bun.file` or `readFileSync` of a source file (L168).

## Checklist

- [ ] Every task has `REQUIRED SKILL`, `Rules`, and `Verification`.
- [ ] No `fe` task can start before the contract SHA (Full with a frontend track).
- [ ] Every file in §6.3 that the plan touches has one owner.
- [ ] No two tracks list the same path.
- [ ] Every acceptance criterion and every business rule from the module docs maps to a task's `Verification` (L007).
- [ ] The last task updates the module docs.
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
| Ask for the mode while planning | Ask after the plan is approved |
| Save the plan in `docs/superpowers/plans/` | That folder is history; new plans go in `docs/plans/` |
