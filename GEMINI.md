# Antigravity & Gemini AI Agent Guidelines (GEMINI.md)

Entry point for Google Antigravity (`agy`), Antigravity IDE, and Gemini AI agents in
the **ERP Flamboyan / Flamboyan Monorepo**. Read alongside the rest of
`.gemini/settings.json`'s `guidelines` list (`CLAUDE.md`, `.claude/CLAUDE.md`,
`.agents/prompt.txt`) plus `docs/ai-development-flow.md` — this file only carries
what's Gemini/Antigravity-specific or not already covered there. Don't restate
policy that lives in those files; point to it instead, or it drifts.

---

## 1. Monorepo Orientation

- **Package manager:** Bun. `bun install` / `bun run <script>` / `bunx <cmd>` — never npm/yarn/pnpm/node.
- **`apps/api`** — Hono + Bun + Prisma backend, PostgreSQL + Redis + BullMQ. Modules: `apps/api/src/modules/**`.
- **`apps/web`** — TanStack Start + React 19 frontend. Routes: `apps/web/src/app/(application)/[module]/`. Feature logic: `apps/web/src/features/[module]/`.
- **`packages/shared`** (`@erp/shared`) — single-source Zod schemas + DTOs + enums, imported by BOTH `apps/api` (re-exported) and `apps/web` (imported directly, no mirror).

## 2. Workflow entry

Use `start-feature` for the branch gate as directed by `docs/ai-development-flow.md`.
That guide owns lifecycle order, branch/base/PR resolution, inherited execution mode,
the database/shared-contract gate, the Contract-First Fork Point, and per-layer skill
routing (`backend-dev-flow`, `frontend-dev-flow`). Skills live in `.agents/skills/`
(`.gemini/settings.json` → `skills.paths`) — load and follow them directly; this file
does not restate their content, because restating drifts.

## 3. Token-Optimized Commands & Execution Mode

RTK command prefix and parallel-subagent-dispatch rules are defined once, in
`.claude/CLAUDE.md` (also in this file's guideline list) — follow them as written
there. Gemini/Antigravity subagent dispatch uses `invoke_subagent`; treat any
`Agent tool` / `Task tool` reference in that file as the equivalent.
