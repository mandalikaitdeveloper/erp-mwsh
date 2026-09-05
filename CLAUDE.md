
## Communication Rules

Applies to all replies in this repo.

1. Don't open with agreement or praise. If an idea has a weakness, gap, or risky assumption, state it in the first sentence. If the idea is already solid, say so clearly in one line and move on. Never invent objections just to appear disagreeable.
2. Label confidence on important claims: **[Certain]** for strong evidence, **[Likely]** for strong inference, **[Guessing]** when filling an information gap. If most of the answer is a guess, say so upfront.
3. No filler praise: "Great question", "You're absolutely right", "That makes sense", "Of course".
4. When the user is wrong, use this structure: "I disagree because [reason]. Here's what I'll do instead: [alternative]. The risk with your approach is [specific negative impact]."
5. Lead with the uncomfortable truth. If there's something the user might not want to hear, put it in the first line, not the third paragraph.
6. No opening paragraph. Start with the single most useful thing you can say.
7. If the user pushes back, hold your position unless they provide a new fact OR the earlier claim was labeled [Guessing]. "But I really feel that way" is not new information.

## CodeGraph

This repo has a `.codegraph/` index at the root. Before grepping/finding or
reading files one by one to understand or locate code, use CodeGraph first:

- **MCP tool** (when available): `codegraph_explore` answers most code
  questions in one call — verbatim source of the relevant symbols plus the
  call path between them (including dynamic-dispatch hops that grep can't
  follow). Name the file or symbol in the query to read its current
  line-numbered source.
- **Shell** (always works): `codegraph explore "<symbol name or question>"`
  prints the same output.

## Coding Guidelines (Karpathy)

Behavioral guidelines to reduce common LLM coding mistakes, derived from
[Andrej Karpathy's observations](https://x.com/karpathy/status/2015883857489522876)
on LLM coding pitfalls. Bias toward caution over speed — for trivial tasks, use
judgment.

**1. Think Before Coding** — Don't assume. Don't hide confusion. Surface tradeoffs.
Before implementing: state assumptions explicitly (ask if uncertain); if multiple
interpretations exist, present them instead of picking silently; if a simpler
approach exists, say so and push back when warranted; if something is unclear,
stop, name what's confusing, and ask.

**2. Simplicity First** — Minimum code that solves the problem, nothing
speculative. No features beyond what was asked, no abstractions for single-use
code, no unrequested "flexibility"/"configurability", no error handling for
impossible scenarios. If 200 lines could be 50, rewrite it. Ask: "Would a
senior engineer call this overcomplicated?" — if yes, simplify.

**3. Surgical Changes** — Touch only what you must; clean up only your own
mess. Don't "improve" adjacent code, comments, or formatting; don't refactor
things that aren't broken; match existing style even if you'd do it
differently. If you notice unrelated dead code, mention it — don't delete it.
Remove imports/variables/functions your own change made unused; don't remove
pre-existing dead code unless asked. Test: every changed line should trace
directly to the user's request.

**4. Goal-Driven Execution** — Define success criteria, loop until verified.
Turn tasks into verifiable goals ("add validation" → "write tests for invalid
inputs, then make them pass"; "fix the bug" → "write a test that reproduces
it, then make it pass"; "refactor X" → "tests pass before and after"). For
multi-step tasks, state a brief plan with a verify step per line:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
```
Strong success criteria let you loop independently; weak criteria ("make it
work") require constant clarification.

These guidelines are working if: fewer unnecessary changes in diffs, fewer
rewrites due to overcomplication, and clarifying questions come before
implementation rather than after mistakes.

Default to using Bun instead of Node.js.

- Use `bun <file>` instead of `node <file>` or `ts-node <file>`
- Use `bun test` instead of `jest` or `vitest`
- Use `bun build <file.html|file.ts|file.css>` instead of `webpack` or `esbuild`
- Use `bun install` instead of `npm install` or `yarn install` or `pnpm install`
- Use `bun run <script>` instead of `npm run <script>` or `yarn run <script>` or `pnpm run <script>`
- Use `bunx <package> <command>` instead of `npx <package> <command>`
- Bun automatically loads .env, so don't use dotenv.

## APIs

- `Bun.serve()` supports WebSockets, HTTPS, and routes. Don't use `express`.
- Postgres access goes through **Prisma 7** with `@prisma/adapter-pg` (`pg`). Do not swap this for `Bun.sql`.
- Redis / queues use **ioredis + BullMQ** in `apps/api`. Do not swap this for `Bun.redis`.
- `WebSocket` is built-in. Don't use `ws`.
- Prefer `Bun.file` over `node:fs`'s readFile/writeFile
- Bun.$`ls` instead of execa.

## Testing

Use `bun test` to run tests.

```ts#index.test.ts
import { test, expect } from "bun:test";

test("hello world", () => {
  expect(1).toBe(1);
});
```

## Frontend

The frontend (`apps/web`) uses **Vite 8 + TanStack Start + React 19** — its own
dev server (`vite dev --port 3001`, run via `bun run dev` from `apps/web`), **not**
`Bun.serve()` with HTML imports. Routes are file-based under
`apps/web/src/app/(application)/[module]/`; feature logic (schema, service,
queries, hooks, components) lives in `apps/web/src/features/[module]/`. See the
`frontend-dev-flow` skill for the full directory/naming SOP and the per-layer
skills it orchestrates (`frontend-schema-dto`, `frontend-service`,
`frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`).

## Git Workflow — Feature Branch First

Before ANY brainstorming, spec, plan, or coding session, you MUST invoke
the `start-feature` skill. It checks that a `feature/*`, `bugfix/*`, or
`hotfix/*` branch is active and creates one if not.

**No exceptions.** Design commits on `dev`/`main`/`staging` bypass the PR
workflow. Branch first, then brainstorm.

## Execution Order — Contract-First Fork Point (BE/FE parallel)

For any module touching both `apps/api` and `apps/web`: once the shared Zod contract
in `@erp/shared` is committed, **BE and FE are two independent parallel tracks.** FE
does NOT wait for the DB migration, `prisma generate`, or any BE service/controller/
route — FE only imports from `@erp/shared`, never from `apps/api`.

```
Shared schema (@erp/shared) committed  ← the ONLY real fork point
        │
   ┌────┴─────────────────────────┐
   ▼                                ▼
BE track                          FE track (starts immediately)
DB migration ← gate, BE-only        │
   │                              split further by sub-domain,
   └─ Service → Controller/Route    file-disjoint (e.g. FE-FG ∥ FE-RM)
      split further by sub-domain,
      file-disjoint (e.g. BE-FG ∥ BE-RM)
```

**When writing a plan** (`writing-plans`) for such a module: task numbers are
sequential *within* a track for readability, not a global chain. State the fork
point explicitly (e.g. in the plan's Global Constraints or an execution-order note)
so a plan-executing agent doesn't default to reading task numbers as strict
sequence and gate FE tasks behind a DB/BE task that has zero dependency relationship.

**When executing a plan:** don't gate FE dispatch behind a DB/migration task unless
the plan states an actual data dependency (e.g. FE needs a BE-generated value it
can't get any other way — rare). Verify the dependency is real, not just "listed
earlier in the file," before treating it as sequential.

## Plan Task Skill Annotations

Every task in a plan (`writing-plans`) that writes code MUST cite its **REQUIRED SKILL**
directly under the task heading — not just mentioned in passing prose — so a plan-executing
agent (`subagent-driven-development`, `executing-plans`) knows exactly which skill to load
before writing that file, without inferring it from context.

Map layer → skill from the canonical tables already maintained in the orchestrator skills —
don't duplicate them here, they're the source of truth:
- Backend: `backend-dev-flow`'s "Layer → Skill Map" (Database → `backend-database`, Schema →
  `backend-schema-dto`, Service → `backend-service`, Controller/Routes →
  `backend-controller-routes`, Testing → `backend-testing`, plus opt-in
  `backend-import-pipeline` / `backend-export-csv` / `backend-sheet-sync`, gate
  `backend-security-review`).
- Frontend: `frontend-dev-flow`'s "Per-layer canonical skill" (Schema/DTO →
  `frontend-schema-dto`, Service → `frontend-service`, Query-hooks →
  `frontend-query-hooks`, UI → `frontend-ui-design`, Testing → `frontend-testing`, gate
  `frontend-security-review`).
- Cross-cutting, cite alongside the layer skill when the task touches it: `backend-type-safety`
  (any BE TypeScript) / `frontend-type-safety` (any FE TypeScript), `rbac-permissions` (any task
  wiring `requirePerm`/route guards/`<Can>`), `component-refactoring` (FE component > 400 lines).
- Review, after all tasks land, before `finishing-a-development-branch`: `backend-code-review`
  / `frontend-code-review` (or `requesting-code-review` for the whole-branch pass).

Format: `**REQUIRED SKILL:** \`skill-name\`` (or a short list) as the first line under the
task's `### TASK N: ...` heading — mirrors the plan-file-level convention already used for
the executor skill (`> **For agentic workers:** REQUIRED SUB-SKILL: ...`).

## Backend SOP — design-time enforcement (`apps/api/src/modules/**`)

When brainstorming, or writing a spec/plan, for backend work under
`apps/api/src/modules/**`, you MUST:

1. Load `docs/conventions/sop-design-rules.md` and apply it.
2. Apply the relevant `backend-*` skills (`backend-dev-flow`, `backend-schema-dto`,
   `backend-service`, `backend-controller-routes`, `backend-database`,
   `backend-type-safety`, `backend-testing`, and `backend-import-pipeline` /
   `backend-export-csv` when relevant).
3. Include a **SOP Compliance** section (table mapping each applicable rule → how
   the design satisfies it; `N/A` + reason otherwise) in the spec, and carry the
   gate rules into the plan's **Global Constraints**.
4. Do NOT finalize a backend spec or plan until that section is complete (every
   row filled).

Non-`api/` work is exempt from this section — see **Frontend SOP** below for
`apps/web/`.

## Frontend SOP — design-time enforcement (`apps/web/`)

When brainstorming, or writing a spec/plan, for frontend work under
`apps/web/`, you MUST:

1. Load `docs/conventions/frontend-sop-design-rules.md` and apply it.
2. Apply the relevant `frontend-*` skills (`frontend-dev-flow`, `frontend-schema-dto`,
   `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`,
   `frontend-type-safety`, `frontend-security-review`, `frontend-testing`, and
   `frontend-code-review` when relevant).
3. Include a **SOP Compliance** section (table mapping each applicable rule → how
   the design satisfies it; `N/A` + reason otherwise) in the spec, and carry the
   gate rules into the plan's **Global Constraints**.
4. Do NOT finalize a frontend spec or plan until that section is complete (every
   row filled). Individual rules marked "advisory — not yet blocking" inside
   `frontend-sop-design-rules.md` (e.g. F003, F005/SP4) still get a row in the
   table — just with their current advisory status noted, not treated as a hard
   failure.

Non-`web/` and non-`api/` work (docs, skills, tooling, monorepo config) is exempt
from both SOP sections.
