# AGENTS.md

Entry point for OpenCode and other `AGENTS.md`-reading coding agents in the
**ERP Flamboyan / Flamboyan Monorepo**. Unlike Gemini/Antigravity (which has
`.gemini/settings.json` externally listing multiple guideline files), nothing
combines guideline files for you here — **also read `CLAUDE.md`** (root,
tracked, Bun/monorepo conventions + Git Workflow + Backend SOP pointer) **and
`.claude/CLAUDE.md`** (RTK command prefix + parallel-subagent-dispatch
policy) before starting work. Don't restate what's in those files here; if
something in this file conflicts with them, they win — this file only fills
the gap of "which skill first."

---

## 1. Monorepo Orientation

- **Package manager:** Bun. `bun install` / `bun run <script>` / `bunx <cmd>` — never npm/yarn/pnpm/node.
- **`apps/api`** — Hono + Bun + Prisma backend, PostgreSQL + Redis + BullMQ. Modules: `apps/api/src/modules/**`.
- **`apps/web`** — TanStack Start + React 19 frontend. Routes: `apps/web/src/app/(application)/[module]/`. Feature logic: `apps/web/src/features/[module]/`.
- **`packages/shared`** (`@erp/shared`) — single-source Zod schemas + DTOs + enums, imported by BOTH `apps/api` (re-exported) and `apps/web` (imported directly, no mirror). Unlocks parallel BE/FE work once committed — see `module-documentation` skill.

## 2. Workflow — invoke these skills, don't improvise

Skills are invocable via the skill tool (see `.opencode/command/*.md` — one command per skill name). Load and follow them; this file does not restate their content.

| When | Skill |
|---|---|
| Starting ANY brainstorm/spec/plan/code session | `start-feature` (branch-first — zero exceptions; its own table covers Design → Contract → Plan → Build → Review → Finish) |
| Locking a new module's BE↔FE contract before coding | `module-documentation` |
| Backend feature under `apps/api/src/modules/**` | `backend-dev-flow` (→ `backend-database` → `backend-schema-dto` → `backend-service` → `backend-controller-routes` → `backend-testing`; also `backend-type-safety`, `backend-security-review`) |
| Frontend feature under `apps/web/` | `frontend-dev-flow` (→ `frontend-schema-dto` → `frontend-service` → `frontend-query-hooks` → `frontend-ui-design`; also `frontend-testing`) |
| Backend SOP compliance rules | `docs/conventions/sop-design-rules.md` — every backend spec/plan needs a completed SOP Compliance section |
| Frontend SOP compliance rules | `docs/conventions/frontend-sop-design-rules.md` — every frontend spec/plan needs a completed SOP Compliance section |

**BE and FE are not sequential.** Once a feature's shared schema (`packages/shared/src/**`) is committed, `backend-dev-flow` and `frontend-dev-flow` proceed in parallel — FE only needs the schema to compile against, not a running backend. See `module-documentation` skill for the exact gate.

## 3. Token-Optimized Commands & Execution Mode

RTK command prefix and parallel-subagent-dispatch rules are defined in
`.claude/CLAUDE.md` (see the note at the top of this file) — follow them as
written there.
