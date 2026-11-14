# AGENTS.md

Entry point for every coding agent in this repo (Claude Code, Codex, OpenCode, Antigravity,
Cursor). This file is the source of truth. `CLAUDE.md` imports it and adds Claude-specific
notes. `GEMINI.md` adds Antigravity notes and is loaded through `.gemini/settings.json`.

## Project

ERP is a business operations platform (`docs/product-context.md`). It has no built-in
organization, brand, or tenant. Mandalika, Flamboyan, and Performance are deployments or
organizations that use ERP. They are not the product identity, an authorization scope, or data
to hard-code.

Bun + Turborepo monorepo with a **Hono backend** (`apps/api`, Bun + Hono 4 + Prisma 7 +
PostgreSQL + Redis/BullMQ) and a **TanStack Start frontend** (`apps/web`, React 19 + TanStack
Router + Query). The backend is a **modular monolith organized by feature**. The wire contract
lives in one place and both apps import it:
Prisma model → `@erp/shared` Zod schemas, DTOs, and enums (`packages/shared`) → backend
re-export and `validate(...)` → Hono route types (`apps/api/src/rpc.ts`, `@erp/api/client`) →
React. The frontend never declares a local copy of a wire schema.

## Communication rules

Apply to every reply in this repo.

1. Do not open with agreement or praise. If an idea has a weakness, gap, or risky assumption,
   say it in the first sentence. If it is solid, say so in one line and move on. Never invent
   objections.
2. Label confidence on important claims: **[Certain]**, **[Likely]**, **[Guessing]**. If most
   of an answer is a guess, say so first.
3. No filler: "Great question", "You're absolutely right", "That makes sense", "Of course".
4. When the user is wrong: "I disagree because [reason]. Here is what I will do instead:
   [alternative]. The risk of your approach is [specific impact]."
5. Lead with the uncomfortable truth.
6. No introduction paragraph. Start with the most useful thing.
7. When the user pushes back, keep your position unless they give a new fact or your claim
   was labeled [Guessing].

**Precedence:** this file and the files it names override generic personal agent instructions
(for example a TypeScript module SOP, CHANGELOG, or TODO rules). The root `CHANGELOG.md`,
`RECAP.md`, and `SISA-PEKERJAAN.md` are history; module docs and plans replace them for new work.

**Language:** reply to the user in Indonesian. Write code, identifiers, code comments, docs,
skills, commit messages, and PR text in English. UI text is Indonesian.

## Writing standard (simplified ASD-STE100)

For Explain or Question to me, docs, specs, plans, skills, code comments, API descriptions, commits, and PRs:

- Procedural sentence: max 20 words. Descriptive sentence: max 25 words.
- One instruction per sentence. Command form, active voice.
- One term for one meaning. Use the names from the code and `docs/product-context.md`.
- Do not rewrite code, identifiers, generated files, or approved historical records.

## Coding guidelines

1. **Think before coding.** State assumptions. If a request has several readings, name them
   instead of picking one silently. If something is unclear, stop and ask.
2. **Discover first.** Before a design or plan, read the real code and known practice
   (`docs/conventions/discovery.md`): CodeGraph for the codebase, sourced research for business
   rules and libraries, memory as a hint only. Lead with a recommendation the findings support.
3. **Reuse before you write (DRY).** Use an existing primitive from `apps/api/src/lib/`,
   `apps/api/src/middleware/`, `packages/shared/src/lib/`, `apps/web/src/components/ui/`, or
   `apps/web/src/lib/` when one fits. A pattern that appears a second time moves into the
   shared place; one use stays local. Feature code stays in its feature folder; `src/lib/`
   never imports `src/modules/` (A08, `docs/conventions/discovery.md` §4).
4. **Readable code.** Names say what a thing is in the domain terms of `docs/product-context.md`.
   One responsibility per function and file. Follow the official guidance of each library at the
   version in Stack; the rule catalogs below hold the binding details.
5. **Simplicity first.** Write the minimum code that solves the problem. No speculative
   features, abstractions for single use, or configurability nobody asked for.
6. **Surgical changes.** Touch only what the task needs. Match the existing style. Do not
   refactor or reformat unrelated code; mention dead code you notice instead of deleting it.
   Remove only what your own change made unused.
7. **Goal-driven execution.** Turn the task into checks: "fix the bug" → "write a failing
   test, make it pass". For multi-step work, write a short plan with a verify step per line.
8. **Scratch stays out of the product.** Probes, fixtures for a script test, and temporary
   output go to `/tmp/<topic>/` or `.design-board/`, never under `apps/`, `packages/`,
   `docs/`, or `.agents/`. Never run a recursive delete on those paths
   (`docs/ai-development-flow.md` §8.1).

## Monorepo orientation

- **Bun** is the package manager and runtime: `bun install`, `bun run`, `bunx`. Never npm,
  yarn, pnpm, or node. The version is pinned in root `package.json` → `packageManager`
  (`bun run check:bun`).
- Use `bun test` for `apps/api` and `packages/shared`. `apps/web` uses Vitest through its
  `package.json` scripts.
- Postgres access goes through Prisma 7 with `@prisma/adapter-pg`. Do not replace it with
  `Bun.sql`. Redis and queues use ioredis + BullMQ. Do not replace them with `Bun.redis`.
- `apps/api` — Hono API (`src/server.ts`) and a separate BullMQ worker process (`src/worker.ts`).
- `apps/web` — TanStack Start app on Vite 8 (`vite dev --port 3001`). File routes in
  `src/app/`, feature logic in `src/features/<module>/`, named like the backend module.
- `packages/shared` (`@erp/shared`) — canonical Zod schemas, DTOs, enums, and the permission
  registry. The backend re-exports them; the frontend imports them directly.

```
.
├─ apps/api/
│  ├─ src/{app,server,worker,rpc}.ts
│  ├─ src/config/             # env.ts (envalid), prisma.ts, redis.ts, queue.ts (QUEUES)
│  ├─ src/middleware/         # auth (authenticate), active, permission (requirePerm), rate.limit, error.handler, ...
│  ├─ src/lib/                # business-agnostic helpers: paseto, errors, api.response, prisma-errors, s3, logger, rbac/, ...
│  ├─ src/modules/auth/       # login, refresh, logout
│  ├─ src/modules/application/<module>/   # <feature>.{schema,service,controller,route}.ts (+ queue/, import/, sheet/)
│  ├─ src/modules/integration/            # server-to-server integration API
│  ├─ src/queues/             # shared BullMQ processors (activity log, exchange rate)
│  ├─ src/test/               # bun test suites, arch/ (archunit), conventions/, migration/
│  ├─ prisma/                 # schema.prisma, migrations/, seed.ts, seed-data/
│  ├─ scripts/                # check-conventions.ts, gen-feature.ts, integration and Postman scripts
│  └─ docs/                   # legacy API docs per module (application/<module>/)
├─ apps/web/
│  ├─ vite.config.ts          # tanstackStart (routesDirectory: app), nitro, tailwind, /api proxy → :3000
│  ├─ src/router.tsx  src/routeTree.gen.ts (generated)
│  ├─ src/app/(application)/<module>/   # thin file routes
│  ├─ src/features/<module>/  # schema (form-only), service, queries, hooks, components
│  ├─ src/components/         # ui/ (shadcn), layout/ (sidebar.config.ts), auth/ (<Can>)
│  ├─ src/lib/                # api.ts (apiFetch), api-client.ts (hc<AppType>), query.ts, ssr.ts
│  └─ src/test/               # vitest: logic, ui, arch/, conventions/
├─ packages/shared/src/       # <module>/ schemas, enums.ts, rbac/permissions.ts, lib/boundary (zQuery*, zDate)
├─ scripts/                   # check-parity, check-workflow, check-security-quality, check-protected-branch, check-commit-msg, check-bun-version
├─ docs/                      # product context, DESIGN.md, conventions, testing, modules/, plans/, reviews/, App/ (legacy)
├─ package.json  turbo.json  tsconfig.base.json
└─ .agents/skills/            # canonical skills (.claude/skills is a symlink)
```

## Stack (checked 2026-10-19)

| Part                     | Choice                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime and tooling      | Bun 1.3.14 (pinned), Turborepo 2.x, TypeScript 6                                                                                                               |
| HTTP                     | Hono 4 on Bun (CORS, secure headers, compression, and timeout middleware from `hono/*`); `src/lib/validator.ts` → `validate("json"\|"query"\|"param", schema)` |
| DB                       | PostgreSQL + Prisma 7 (`@prisma/adapter-pg`), migrations in `apps/api/prisma/migrations/`                                                                      |
| Contract                 | `@erp/shared` Zod 4 schemas and DTOs; Hono RPC types through `@erp/api/client` (`src/rpc.ts`)                                                                  |
| Auth                     | PASETO v3.local access and refresh tokens (`src/lib/paseto.ts`), refresh cookie, table-driven RBAC (divisions, positions, roles, permission keys)              |
| Errors                   | `AppError` subclasses (`src/lib/errors.ts`), `errorHandler`, `sendSuccess` envelope (`src/lib/api.response.ts`)                                                |
| Config                   | `envalid` in `src/config/env.ts`                                                                                                                               |
| Background jobs          | Redis (ioredis) + BullMQ workers in `src/worker.ts`; repeatable jobs for cron work                                                                             |
| Storage and integrations | S3-compatible storage through `Bun.S3Client` (`src/lib/s3.ts`); Google Sheets sync (`googleapis`); local outlet JSON storage directory                         |
| Logging                  | winston (`src/lib/logger.ts`)                                                                                                                                  |
| Frontend                 | TanStack Start 1.168 + React 19, TanStack Router 1.170, Vite 8, Nitro (nightly)                                                                                |
| FE data                  | TanStack Query 5.104 (`@tanstack/react-router-ssr-query`); `apiFetch` with refresh-on-401                                                                      |
| FE forms                 | react-hook-form 7 + `@hookform/resolvers` + Zod 4                                                                                                              |
| FE UI                    | shadcn/ui on Radix + Tailwind 4, TanStack Table 8, TanStack Virtual 3, sonner, jotai                                                                           |
| Tests                    | `bun test` (API serial, shared), Vitest 4 (web: logic, ui, arch), archunit, ts-morph convention scripts                                                        |

## Workflow

`docs/ai-development-flow.md` is the authority for the lifecycle: the tiers (Fast, Standard,
Full, Bug), the phases and their skills, the execution mode, parallel work, and evidence. This
section is the short form. The repo does not use the `superpowers` plugin for its workflow.

### Job type first

Before any edit, detect the job type and say it in one line (`start-feature` step 0, flow §2.0):

| Job        | Branch                | Entry                                    | Roster                                                                                                                                             |
| ---------- | --------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feature`  | `feature/`            | `start-feature` → design or plan         | Yes (Standard, Full)                                                                                                                               |
| `bugfix`   | `bugfix/`             | `bug-fix`                                | Reviewer only                                                                                                                                      |
| `hotfix`   | `hotfix/` from `main` | `bug-fix`, smallest fix                  | Reviewer only, review cap 2                                                                                                                        |
| `refactor` | `refactor/`           | Layer skill; tests pass before and after | Yes (Standard, Full)                                                                                                                               |
| `chore`    | `chore/`              | Verify skills + `bun audit`              | No                                                                                                                                                 |
| `docs`     | `docs/`               | Edit directly                            | No (reviewer required when the change touches skills, agent docs, agent settings, the flow, `docs/team.md`, `POLICY.md`, or `scripts/`; flow §2.0) |

The current branch prefix wins. A `bugfix` or `refactor` that hits a Standard trigger escalates
its tier, not its branch.

### Fast path

A small, reversible change inside one module with **none** of these triggers: Prisma schema
or migration, `@erp/shared` contract change, new endpoint, new permission key or RBAC/auth
change, transaction or data-integrity change, new BullMQ queue, cross-module behavior,
destructive operation, unclear business rule, or a bug with an unknown root cause.
→ Read the affected code, change it, add or adjust its test, run `backend-verify` (or
`frontend-verify` for `apps/web`). Skip the module docs, the plan, and the execution-mode question.
The frontend triggers are listed in `frontend-dev-flow` (contract change, new route, new form or
action, permission change, and others). A Fast change to production source under
`apps/api/src/` or `apps/web/src/` still needs the Fast security check (flow §2.1): the
security-review checklist on the diff and the evidence file; it stops only for a high or medium finding.

### Standard and Full path

Standard: one track and one module (migration, endpoint, route, form, or permission allowed).
Full: anything bigger. Details in `docs/ai-development-flow.md` §2.

Before product-domain work, read `docs/product-context.md`. Before UI work, read `docs/DESIGN.md`.

1. **Job, branch, and roster.** Run `start-feature`. Step 0 detects the job type (`feature`,
   `bugfix`, `hotfix`, `refactor`, `chore`, `docs`; flow §2.0) and its branch prefix and entry
   skill. Never commit to `main` directly. Parallel agents use separate worktrees.
   Ask the run shape (pipeline or inline) and the roster: orchestrator, BE executor, FE
   executor, reviewers, review cap, finish, and GitHub tracking (yes or no). A builder never
   reviews its own code. Team mode comes from `docs/team.md`.
2. **Design (Full only).** Run `feature-design`. It writes the permanent module docs in
   `docs/modules/<module>/` (`module-documentation`). Their `SOP decisions` table lists every
   rule where the design makes a choice. The user approves the docs once.
3. **Plan.** Run `feature-plan`. It writes `docs/plans/YYYY-MM-DD-<topic>.md` (Standard: with a
   short design note). Every task row has `REQUIRED SKILL`, rule IDs, and `Verification`, so the
   executing agent knows which skill to load and how to check it. Backend contract tasks come
   before the frontend tasks that use them.
4. **Execution mode.** Before execution, ask the user: "1 = Full execution, 2 = Step-by-step".
   A missing mode or a `PENDING` field in the `feature-execute` §1 roster list blocks execution. Details in
   `docs/ai-development-flow.md` §5.
5. **Build** layer by layer with the backend and frontend skills. Run `feature-context-load` once
   per track. On Full with a frontend track, the contract lock comes first (flow §6.2).
6. **Gates.** `backend-security-review` and `frontend-security-review` run in the building
   session. The code review gate is the CODE review by another model family, with the
   `backend-code-review` and `frontend-code-review` checklists (flow §7). The gates always stop
   for the user. Exception: under the `orchestrator`, a
   passing review loop closes these gates (`docs/ai-development-flow.md` §5).
7. **Verify** with `backend-verify` and/or `frontend-verify`, then finish the branch.
8. **Merge** (the user). GitHub Free enforces no check on `main`. Check `POLICY.md` → Manual
   merge rule first: every `SOP Gate` job green on the head commit, the approved commit, no
   open high/medium finding, a merge commit.

Explicit user instructions to skip the module docs or the plan take precedence. Do not recreate those phases.
Without a plan, run the layer skills directly. `feature-execute` and `feature-context-load` need a plan.

Platform bootstrap: not applicable; the platform existed before this flow
(`docs/ai-development-flow.md` §2.3).

### Prompt templates

| File                              | Read and follow when                                                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `.agents/prompt-brainstorming.md` | Starting design (module docs) or a plan with one agent. No execution-mode question before the plan is approved        |
| `.agents/prompt-execution.md`     | Executing an approved plan. The mode is required before implementation                                                |
| `.agents/prompt-review.md`        | Reviewing another agent's module docs, plan, or code (read-only, different model family). Never review code you built |
| `.agents/prompt-pipeline.md`      | Running a change end to end with several agents (`orchestrator` skill)                                                |

## Backend rules (summary)

The binding catalog is `.agents/skills/backend-dev-flow/references/rules.md`. The machine gates
are `apps/api/scripts/check-conventions.ts` (R-rules), `packages/shared/scripts/`, and the
archunit tests in `apps/api/src/test/arch/`. The most important:

- One feature = one folder in `src/modules/application/<module>/`, with
  `<feature>.{schema,service,controller,route}.ts`. Approved suffixes only; no repository layer.
- Layer direction: route → controller → service → schema. Lower layers never import upper
  layers. `src/lib/` never imports `src/modules/`. No cross-feature service import. No import cycles.
- Wire schemas live only in `packages/shared/src/<module>/`. The backend schema file re-exports
  them; it adds only internal schemas (job payloads, CSV sanitizers). No `z.coerce.*`: use
  `zQueryNumber`, `zQueryBool`, and `zDate` from `@erp/shared`.
- Only the service imports `config/prisma`. Two or more writes in one function use
  `prisma.$transaction`. A single write maps P2002/P2025 through `src/lib/prisma-errors.ts`.
- No N+1 (no `await` in a loop over rows), no check-then-act race: catch P2002 or use an atomic
  `update` with a `where` guard. Raw SQL uses tagged templates only, never `$queryRawUnsafe`
  with interpolation.
- Controllers are thin. Every POST/PUT/PATCH/DELETE handler writes the activity log
  (`logActivity`). Responses go through `sendSuccess`, never raw `c.json`.
- Routes `export default` the Hono instance and put `validate(...)` and `requirePerm(...)`
  before each handler. Exception: a self-service route under `modules/application/me/` touches
  only the token's account rows and has no `requirePerm` (S01, S05). Exception: the `GET /` list
  of a global master lookup on the BSEC001 allowlist (unit, size, FG and RM category, exchange
  rates) has no `requirePerm` (S01, global lookup read). Permission keys come from `packages/shared/src/rbac/permissions.ts`.
- No explicit `any`, `as any`, `Record<string, any>`, or bare `Function`.
- Long work (imports, sheet sync, forecast runs) runs in a BullMQ worker registered in
  `src/worker.ts`, with a Redis `SET NX` lock released in `finally`.
- Tests use a real Postgres and Redis (`bun test --serial`); each endpoint tests 401, and 403
  when it checks a permission, and its main error paths. That self-service route tests own-row scope
  instead of 403. A global lookup read tests 200 for a token without a permission instead of 403.

## Frontend rules (summary)

The binding catalog is `.agents/skills/frontend-dev-flow/references/rules.md`. The machine gates
are `apps/web/scripts/check-conventions.ts` (F-rules) and `apps/web/src/test/arch/`. The most
important:

- Feature logic in `src/features/<module>/`; routes in `src/app/(application)/<module>/` are thin.
  Layer direction: schema → service → queries → hooks → components.
- Wire schemas, DTOs, and enums come from `@erp/shared`. No local mirror. Form-only fields use
  `.extend()` in the feature schema file (`<feature>.schema.ts` or `<feature>-form.schema.ts`). No `z.coerce.*`: convert form values before
  `apiFetch`.
- API calls go through `apiFetch` (`src/lib/api.ts`) in `*.service.ts`. Errors are
  `ApiClientError`. No cross-feature `.service.ts` import.
- TanStack Query is the only server-state cache. Hooks that call `useMutation` are named
  `useForm*` or `useAction*` and declare `<ResponseDTO, ApiClientError, RequestDTO>`.
- No explicit `any`, `as any`, `Record<string, any>`, or bare `Function`. Keep components at
  400 lines or less (advisory).
- shadcn/ui components from `src/components/ui/` only: no native `<select>`, raw
  `<button>`/`<input>`, `window.confirm`, `<dialog>`, or `title` tooltips (DS-N01–N04). Colors
  come only from `src/styles.css`. Dark mode is a target, not implemented.
- Screen patterns follow `docs/DESIGN.md` → Screen Patterns (DS-F, DS-G, DS-O, DS-B, DS-M,
  DS-W): one floorplan per screen, at most one primary action, the message channel by situation, the
  standard Indonesian wording. Load `frontend-design` before `frontend-ui` for a new or changed
  screen. The ERP keeps Poppins, its palette, and shadcn/ui; no SAPUI5 control or theme.
- `<Can>` and route guards are UX only. The backend `requirePerm` is the authority.

## Docs

| File                                                              | Owns                                                                                                                                                                                         |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/ai-development-flow.md`                                     | Lifecycle authority: tiers, phases → skills, execution mode, parallel work, contract lock, evidence                                                                                          |
| `docs/product-context.md`                                         | Product identity (ERP, no built-in organization), vocabulary, domain boundaries, verified vs target behavior                                                                                 |
| `docs/prd/README.md`                                              | Product-level feature list with status; one row per module, linked to its module docs                                                                                                        |
| `docs/team.md`                                                    | Team mode (`solo` or `split`) and the split-mode flow: contract first, one track per developer, cross review                                                                                 |
| `docs/architecture/`                                              | Architecture decision records                                                                                                                                                                |
| `docs/DESIGN.md` + `docs/design.rules.json` + `.design-config.ts` | Visual design rules `DS-xxx` and tokens; `apps/web/src/styles.css` holds the values. Only `"enforcement": "gated"` rules are machine-checked (`apps/web/src/test/arch/palette.arch.test.ts`) |
| `docs/conventions/writing-standard.md`                            | ASD-STE100 writing rules (full form of "Writing standard" above)                                                                                                                             |
| `docs/conventions/testing-policy.md`                              | TDD scope and bounded verification (full form of "Testing policy" below)                                                                                                                     |
| `docs/conventions/discovery.md`                                   | Discovery before design and plan: CodeGraph, sourced research, memory as a hint, the "Codebase findings" format                                                                              |
| `docs/testing/`                                                   | Verification playbooks: index, API integration, browser/UI, import/export/queue, CI (`ci.md`)                                                                                                |
| `docs/modules/<module>/`                                          | Permanent module docs, backend and frontend: PRD-lite, ERD, flows, API, UI (`module-documentation`)                                                                                          |
| `docs/App/<module>/`, `apps/api/docs/`                            | Legacy module and API docs; read them as input, write new docs in `docs/modules/<module>/`                                                                                                   |
| `docs/plans/`                                                     | One plan per change: tasks, ownership, Execution Context, ledger (`feature-plan`)                                                                                                            |
| `docs/reviews/`                                                   | Cross-agent review records and the security evidence files that CI reads (`*-security.md`, flow §7)                                                                                          |
| `docs/lessons/`                                                   | Lessons learned: one rule per mistake or incident, with its guard (`lessons-learned`)                                                                                                        |
| `docs/superpowers/`                                               | Legacy plans, specs, and reviews (history, read only)                                                                                                                                        |

## Testing policy

`docs/conventions/testing-policy.md` owns it. Recipes: `docs/testing/README.md`. The short form:

- Backend services and endpoints, `@erp/shared` contracts, frontend logic (service, queries,
  hooks), and every bug fix are test-first.
- Presentation-only UI needs visual evidence, not a new test. Browser/E2E only after the user says yes.
- Documentation-only or skill-only changes run no build or tests.
- Never skip, `.skip`, `.only`, or weaken a test or a gate to get green.
- Destructive backend tests run only against a `_test` database and an isolated `REDIS_DB`
  (flow §6.4).

## Definition of done (backend)

All green, run from the repo root, with output seen in this session:

```bash
bun run check:bun                                   # Bun matches the pin
NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate   # conventions + arch + typecheck (L067)
bun run --cwd packages/shared gate                  # when the contract changed
bun run --cwd apps/api test                         # serial bun test, needs apps/api/.env.test
bun run --cwd apps/api test:migration               # when a migration changed (disposable _test DB)
bun scripts/check-parity.ts --strict                # Prisma enums ↔ @erp/shared, BE ↔ FE modules (as CI)
git fetch origin main
bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD  # security scan + evidence file
bun audit                                           # when dependencies changed
```

If a step cannot run (Postgres or Redis down, no `.env.test`), say which step and why. Do not
call the work done.

## Definition of done (frontend)

All green, with output seen in this session (details in `frontend-verify`):

```bash
NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate   # conventions + arch + typecheck + logic tests (L067)
bun run --cwd apps/web test:ui     # component tests (CI job frontend-ui)
bun run --cwd apps/web build       # when routes, config, or dependencies changed
git fetch origin main
bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD
bun audit                          # when dependencies changed
```

## Local setup

PostgreSQL (14 or later) and Redis (7 or later) run on the host. The repo has no Docker
setup for local work.

| Service  | Local value                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Postgres | Development database in `apps/api/.env` → `DATABASE_URL`. Test database `flamboyan_test` in `apps/api/.env.test` (the name must contain `_test`) |
| Redis    | `REDIS_HOST`, `REDIS_PORT`, `REDIS_DB` in `apps/api/.env`. `.env.test` uses a different `REDIS_DB` (for example 2)                               |

```bash
bun run check:bun
bun install
cp apps/api/.env.example apps/api/.env          # fill DATABASE_URL, REDIS_*, PASETO_LOCAL_KEY (64 hex chars)
# create apps/api/.env.test: NODE_ENV=test, DATABASE_URL=.../flamboyan_test, REDIS_DB=2 (gitignored)
(cd apps/api && bunx prisma migrate deploy && bunx prisma generate)   # also after every pull that changes the schema
SEED_TARGET_DB=<dev database name> bun run --cwd apps/api seed   # must match DATABASE_URL
bun run --cwd apps/api test:setup               # migrate flamboyan_test
cp apps/web/.env.example apps/web/.env
bun run dev                                     # turbo: API + worker (apps/api) and web on :3001
```

## Skills

`.agents/skills/` is canonical. `.claude/skills` is a symlink to it. Edit skills only in
`.agents/skills/`. Skills are written in English. Keep each `SKILL.md` short and move details
to `references/` or `templates/` so agents load only what the task needs.

After an edit to `.agents/skills/`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, or
`docs/ai-development-flow.md`, start a new agent session before you use the changed text. A
running session keeps the text it loaded first (the 2026-10-20 flow trial ran a stale
`feature-design`). This applies to workers and reviewers too: launch them after the commit (L013).

| Skill                      | Use for                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `start-feature`            | Branch gate before any design or plan; worktree for parallel agents                                                           |
| `feature-design`           | Full-tier design: one question batch, module docs in one pass, one approval                                                   |
| `module-documentation`     | Templates and rules for `docs/modules/<module>/` (README, data, flow, api, ui)                                                |
| `design-board`             | Local HTML viewer: option cards with diagrams or wireframes, rendered module docs, plan task graph                            |
| `github-tracking`          | Optional: milestone per plan, issue per track, ticks per task, close at finish, branch cleanup choice                         |
| `feature-plan`             | Plan for Standard and Full: task table, ownership per track, Execution Context                                                |
| `feature-execute`          | Run an approved plan task by task: skill, RED, GREEN, Verification, commit, ledger, gates                                     |
| `bug-fix`                  | Root cause first: failing test, one hypothesis at a time, smallest fix, escalate tier when needed                             |
| `branch-finish`            | Fresh verify, docs current, readiness level, push and PR only on go-ahead                                                     |
| `lessons-learned`          | Record a mistake or incident as one rule in `docs/lessons/`, and read the lessons before work starts (`find`, `new`, `check`) |
| `orchestrator`             | Multi-agent run: roster, Orca or CLI transport, worktree per track, review loops, report                                      |
| `feature-context-load`     | Context primer per track: module docs, plan tasks, contract, neighbor module, anti-patterns                                   |
| `backend-dev-flow`         | Entry point for all backend work: fast/full path, preflight, layer → skill map, rule catalog                                  |
| `backend-module`           | New feature module (templates per layer; copy a neighbor module, `gen:feature` is a stub)                                     |
| `backend-endpoint`         | New or changed endpoint in an existing module                                                                                 |
| `backend-database`         | Prisma schema, migrations, queries, transactions, indexes, performance                                                        |
| `backend-auth`             | Permission keys, `requirePerm`, PASETO, RBAC, scope checks, 401/403 tests                                                     |
| `backend-jobs`             | Redis + BullMQ queues, worker, locks, retries, repeatable jobs, long-running runs                                             |
| `backend-testing`          | `bun test` service and route tests, real Postgres and Redis, fakes for external IO                                            |
| `backend-security-review`  | Security gate (stops for the user; orchestrator exception in flow §5)                                                         |
| `backend-code-review`      | Review against rule IDs (stops for the user; orchestrator exception in flow §5)                                               |
| `backend-verify`           | Quality gate before "done"                                                                                                    |
| `frontend-dev-flow`        | Entry point for all frontend work: path choice, layer → skill map, architecture, rule catalog                                 |
| `frontend-api-client`      | `@erp/shared` DTOs, `apiFetch` services, `ApiClientError`, query options and hooks                                            |
| `frontend-route`           | File routes under `src/app/`, search params, loaders, invalidation                                                            |
| `frontend-forms`           | react-hook-form + Zod 4, mutations, server validation, error mapping, dialogs                                                 |
| `frontend-design`           | Screen design before `frontend-ui`: floorplan, dialog or page, action placement, messages, Indonesian UI wording              |
| `frontend-ui`              | shadcn/ui on Radix, design tokens, layout, TanStack Table/Virtual, a11y, component splitting                                  |
| `frontend-auth`            | Session, refresh, `<Can>`, permission gating, navigation gating, 401/403 tests                                                |
| `frontend-testing`         | Vitest logic and UI projects, fakes, browser checks                                                                           |
| `frontend-security-review` | Frontend security gate (stops for the user; orchestrator exception in flow §5)                                                |
| `frontend-code-review`     | Review against `F*` rule IDs (stops for the user; orchestrator exception in flow §5)                                          |
| `frontend-verify`          | Frontend quality gate before "done"                                                                                           |
| `import-pipeline`          | Cross-track: file import (upload, preview, worker execute, status) in the API and the web app                                 |
| `export-csv`               | Cross-track: CSV export of lists and report datasets                                                                          |
| `print-report`             | Cross-track: table report and document print output                                                                           |
| `sheet-sync`               | Cross-track: Google Sheets link and mirror sync                                                                               |
| `file-upload`              | Cross-track: file and document upload, storage, download                                                                      |

## Open decisions

These block the parts that depend on them. Ask the user; do not choose silently.

| Decision                         | Blocks                                                                                                         | Options                                                                                                                                                                     |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Organization or tenant isolation | Any change that adds an organization boundary, data ownership per deployment, or isolation between deployments | `docs/product-context.md`: lock the model and the authorization mechanism in their own approved design first. Until then, do not claim data isolation between organizations |
| List loading mode per screen     | Every new list screen                                                                                          | Ask the user for each screen (paged or infinite); record it in the module's `ui.md`                                                                                         |
| Dark mode                        | Any dark-mode UI work                                                                                          | A documented target in `docs/DESIGN.md`, not implemented. The UI stays light-only until an approved task updates `styles.css` and `frontend-ui`                             |

Decided: the wire contract is `@erp/shared` Zod schemas imported by both apps; the frontend
keeps no local wire mirror (`docs/architecture/0001-stack.md`).

Decided: background jobs use **Redis + BullMQ** in a separate worker process
(`docs/architecture/0003-jobs.md`).

Decided: trunk-based branching, `main` only. `dev` and `staging` branches do not exist. If one
is added later, extend `docs/ai-development-flow.md` §2.0 and `scripts/check-protected-branch.ts`
first.
