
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
   `frontend-testing`, and `frontend-code-review` when relevant).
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
