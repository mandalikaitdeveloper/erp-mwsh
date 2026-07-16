# AGENTS.md for OpenCode — Design Spec

- **Date:** 2026-07-16
- **Branch:** `bugfix/monorepo-sop-gate-parity`
- **Status:** Design approved, pending implementation plan
- **Scope:** Sub-project 4 of 4 in the "monorepo SOP/agentic tooling gap" review (2026-07-16). Sub-projects 1-3 are done.

## 1. Problem

OpenCode has no root instruction file. `.opencode/command/*.md` (40 files, one per skill name) already exist and each says "Use the skill tool to load the '<name>' skill" — so OpenCode has a working per-skill invocation mechanism, but nothing tells it *which* skill to reach for first, what the monorepo looks like, or where the SOP lives. `AGENTS.md` is the missing entry point — the convention several non-Claude coding agents (OpenCode, Codex CLI, others) read by default, filling the same role `CLAUDE.md` fills for Claude Code and `GEMINI.md` fills for Gemini/Antigravity.

Two decisions already made (confirmed with the user this session, not re-litigated here):
- `AGENTS.md` is gitignored, same policy as `GEMINI.md`/`.opencode/` (root `.gitignore`'s "external AI tooling ... local, not part of the monorepo source"). Already added to `.gitignore` in the previous commit (`e5caac9`).
- OpenCode's own config mechanism for wiring a skills path (if one exists, analogous to `.gemini/settings.json`'s `skills.paths`) is **not** being fabricated here — no verified ground truth on OpenCode's config schema, unlike `.gemini/settings.json` which was read directly this session. Out of scope; `.opencode/command/*.md` already provides skill invocation, which is enough.

One consequence of the broader `.claude/` + `.agents/` gitignore decision (also this session, commit `e5caac9`): unlike `GEMINI.md`, which could rely on `.gemini/settings.json` externally listing `[GEMINI.md, CLAUDE.md, .claude/CLAUDE.md, .agents/prompt.txt]` as a combined guideline set, **there's no evidence OpenCode has an equivalent external multi-file loader**. `AGENTS.md` has to be self-sufficient: it must explicitly tell the reader to also open root `CLAUDE.md` (tracked, shared) and `.claude/CLAUDE.md` (local, RTK + parallel-dispatch policy) in its own prose, not assume a config file does that wiring for it.

## 2. Goal

Give OpenCode (and any other `AGENTS.md`-reading tool) the same orientation `GEMINI.md` gives Gemini/Antigravity: monorepo shape + a skill-pointer table, explicitly directing the reader to the other guideline files since nothing else will.

## 3. Design

### 3.1 `AGENTS.md` content (new file)

```markdown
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

**BE and FE are not sequential.** Once a feature's shared schema (`packages/shared/src/**`) is committed, `backend-dev-flow` and `frontend-dev-flow` proceed in parallel — FE only needs the schema to compile against, not a running backend. See `module-documentation` skill for the exact gate.

## 3. Token-Optimized Commands & Execution Mode

RTK command prefix and parallel-subagent-dispatch rules are defined in
`.claude/CLAUDE.md` (see the note at the top of this file) — follow them as
written there.
```

### 3.2 Why this mirrors GEMINI.md but isn't identical

- §1 and §2 are near-verbatim to the restructured `GEMINI.md` (sub-project 2) — same monorepo, same skills, no reason for the content to differ. Consistency here means a future fact-correction (like the 3 errors fixed in `GEMINI.md`) only has to happen twice (once per file) instead of drifting into 3 different phrasings.
- The opening paragraph differs deliberately: `GEMINI.md` can say "read alongside the rest of `.gemini/settings.json`'s guidelines list" because that mechanism is verified to exist. `AGENTS.md` cannot make the same claim for OpenCode (no verified equivalent config), so it explicitly names the two companion files to open instead of trusting an unconfirmed auto-load.
- §3 doesn't repeat the `invoke_subagent` / Gemini-specific tool-name note from `GEMINI.md` §3, since that's genuinely Gemini/Antigravity-specific and doesn't apply to OpenCode.

## 4. Out of scope

- OpenCode skill-tool path configuration (`opencode.json` or equivalent, if one exists) — no verified schema, not fabricated here (per §1).
- Any changes to `.opencode/command/*.md` — the 40 existing command files already work as the invocation mechanism; this spec only adds the orientation doc they were missing.
- Auditing whether OpenCode's `skill tool` actually resolves names against `.agents/skills/` (now gitignored but still present on disk, per commit `e5caac9`) — assumed yes based on the command files' own instruction text ("Use the skill tool to load the '<name>' skill"), not independently verified against OpenCode's source/docs.

## 5. Verification plan

- No automated test surface — verification is a read-through confirming: monorepo facts match `GEMINI.md`'s (already-corrected) versions, every skill named in §2's table exists (`ls .agents/skills/<name>` — same check as sub-project 2's plan), and the file is NOT staged for a `git commit` (must fail/be skipped the same way `GEMINI.md` was, confirmed already gitignored via commit `e5caac9`).

## 6. Related

- Sub-project 2 (done): `GEMINI.md` restructure — this file's content pattern and rationale (thin, pointer-based) directly reuses that design.
- Sub-project 3 (done): `start-feature` table extension — referenced in §2's table row for "Starting ANY... session."
- This session also gitignored `.claude/` and `.agents/` entirely (commit `e5caac9`) — the reason §0 (opening paragraph) explicitly names companion files instead of assuming an external loader combines them.
