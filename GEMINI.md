# Antigravity & Gemini AI Agent Guidelines (GEMINI.md)

Entry point for Google Antigravity (`agy`), Antigravity IDE, and Gemini AI agents in
the **ERP Flamboyan / Flamboyan Monorepo**. Read alongside the rest of
`.gemini/settings.json`'s `guidelines` list (`CLAUDE.md`, `.claude/CLAUDE.md`,
`.agents/prompt.txt`) — this file only carries what's Gemini/Antigravity-specific or
not already covered there. Don't restate policy that lives in those files; point to
it instead, or it drifts.

---

## 1. Monorepo Orientation

- **Package manager:** Bun. `bun install` / `bun run <script>` / `bunx <cmd>` — never npm/yarn/pnpm/node.
- **`apps/api`** — Hono + Bun + Prisma backend, PostgreSQL + Redis + BullMQ. Modules: `apps/api/src/modules/**`.
- **`apps/web`** — TanStack Start + React 19 frontend. Routes: `apps/web/src/app/(application)/[module]/`. Feature logic: `apps/web/src/features/[module]/`.
- **`packages/shared`** (`@erp/shared`) — single-source Zod schemas + DTOs + enums, imported by BOTH `apps/api` (re-exported) and `apps/web` (imported directly, no mirror). Unlocks parallel BE/FE work once committed — see `module-documentation` skill.

## 2. Workflow — invoke these skills, don't improvise

Skills live in `.agents/skills/` (`.gemini/settings.json` → `skills.paths`). Load and follow them — this file does not restate their content, because restating drifts.

| When | Skill |
|---|---|
| Starting ANY brainstorm/spec/plan/code session | `start-feature` (branch-first — zero exceptions) |
| Locking a new module's BE↔FE contract before coding | `module-documentation` |
| Backend feature under `apps/api/src/modules/**` | `backend-dev-flow` (→ `backend-database` → `backend-schema-dto` → `backend-service` → `backend-controller-routes` → `backend-testing`; also `backend-type-safety`, `backend-security-review`) |
| Frontend feature under `apps/web/` | `frontend-dev-flow` (→ `frontend-schema-dto` → `frontend-service` → `frontend-query-hooks` → `frontend-ui-design`; also `frontend-testing`) |
| Backend SOP compliance rules | `docs/conventions/sop-design-rules.md` — every backend spec/plan needs a completed SOP Compliance section |
| Frontend SOP compliance rules | `docs/conventions/frontend-sop-design-rules.md` — every frontend spec/plan needs a completed SOP Compliance section |

**BE and FE are not sequential.** Once a feature's shared schema (`packages/shared/src/**`) is committed, `backend-dev-flow` and `frontend-dev-flow` proceed in parallel — FE only needs the schema to compile against, not a running backend. See `module-documentation` skill for the exact gate.

## 3. Token-Optimized Commands & Execution Mode

RTK command prefix and parallel-subagent-dispatch rules are defined once, in
`.claude/CLAUDE.md` (also in this file's guideline list) — follow them as written
there. Gemini/Antigravity subagent dispatch uses `invoke_subagent`; treat any
`Agent tool` / `Task tool` reference in that file as the equivalent.
