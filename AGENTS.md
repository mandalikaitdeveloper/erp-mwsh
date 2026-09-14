# AGENTS.md

Entry point for OpenCode and other `AGENTS.md`-reading agents in the ERP
Flamboyan monorepo. Read `CLAUDE.md`, `.claude/CLAUDE.md`, and
`docs/ai-development-flow.md` before feature, bug, spec, plan, or
implementation work — `CLAUDE.md` owns Communication Rules, CodeGraph
guidance, and Coding Guidelines; `.claude/CLAUDE.md` owns RTK and
parallel-dispatch mechanics; `docs/ai-development-flow.md` owns lifecycle.
This file only fills the gap of "which skill first" — if something here
conflicts with those files, they win.

## Monorepo orientation

- Bun is the package manager/runtime: `bun install`, `bun run <script>`, `bunx <cmd>`; never substitute npm/yarn/pnpm/node.
- `apps/api`: Hono + Bun + Prisma, PostgreSQL, Redis and BullMQ; modules under `apps/api/src/modules/**`.
- `apps/web`: TanStack Start + React 19; routes under `apps/web/src/app/(application)/[module]/`, feature logic under `apps/web/src/features/[module]/`.
- `packages/shared` (`@erp/shared`): canonical Zod schemas, DTOs and enums consumed by BE re-exports and direct FE imports; no FE wire mirror.

## Workflow entry

Use `using-superpowers` to select skills and `start-feature` for the branch gate
as directed by `docs/ai-development-flow.md`. That guide owns lifecycle order,
branch/base/PR resolution, inherited execution mode, prerequisite evidence,
parallel tracks, per-layer skill loading, reviews, and verification. Read its
workflow contract and the full applicable layer skills (`backend-dev-flow`,
`frontend-dev-flow`) directly — do not substitute this entry summary or a
skill description for their instructions. Fresh workers inherit approved
context and mode; they do not restart completed phases.

Hosting-platform instructions, permissions, and actual tool capabilities take
priority over repository guidance. Use native skill invocation when available,
otherwise read full skill files and applicable references through supported
tools. Missing required skill content blocks dependent work. RTK command
prefix and parallel-dispatch constraints live in `.claude/CLAUDE.md`.

`.agents/skills/` is canonical; update it first, then maintain byte-identical
`.claude/skills/` SKILL.md mirrors and their required support references.

## Technical and testing policy

Keep backend/frontend SOP rules in `docs/conventions/sop-design-rules.md` and
`docs/conventions/frontend-sop-design-rules.md`; root `CLAUDE.md` retains
design-time SOP enforcement and Plan Task Skill Annotations.

Apply `docs/conventions/testing-policy.md` before generic TDD. Backend/shared
contracts/FE logic require their scoped tests; presentation uses visual/browser
verification without mandatory component TDD or additional omission approval.
Existing tests, reviews and quality gates remain required.
