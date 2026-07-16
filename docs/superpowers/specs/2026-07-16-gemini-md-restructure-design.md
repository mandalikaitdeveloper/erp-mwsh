# GEMINI.md Restructure — Design Spec

- **Date:** 2026-07-16
- **Branch:** `bugfix/monorepo-sop-gate-parity`
- **Status:** Design approved, pending implementation plan
- **Scope:** Sub-project 2 of 4 in the "monorepo SOP/agentic tooling gap" review (2026-07-16). Sub-project 1 (CI gate ↔ local hook parity) is done. Remaining two (Gemini/Claude skill-version drift, missing `AGENTS.md`) are separate specs.

## 1. Problem

`GEMINI.md` is the root instruction entry point for Google Antigravity / Gemini agents (wired via `.gemini/settings.json`'s `guidelines` list). It currently has two distinct problems, both stemming from the same cause — it restates policy that lives elsewhere instead of pointing to it:

**A. Three confirmed factual errors** (verified against the actual current codebase this session):

1. §1 states `packages/shared` is imported as `@shared/*`. The real package name (`packages/shared/package.json`) is `@erp/shared`. Following GEMINI.md's own text produces a non-resolving import.
2. §2.C states `frontend-schema-dto` "must mirror backend Zod schemas 1:1". The actual, current rule (read from the `frontend-schema-dto` skill this session) is the opposite: FE imports the shared schema directly from `@erp/shared`, no local mirror — mirroring is explicitly the pattern R005's "Iron Law" and the skill's own "Red Flags" section forbid.
3. §2.C gives the FE route path as `app/src/app/(application)/[module]/`. The actual current path (post monorepo-setup, confirmed via this session's own spec/plan work and the `frontend-dev-flow` skill) is `apps/web/src/app/(application)/[module]/`.

**B. Structural duplication with no single source of truth.** `.gemini/settings.json`'s own `guidelines` list already loads `GEMINI.md` **and** `CLAUDE.md` **and** `.claude/CLAUDE.md` **and** `.agents/prompt.txt` together, every session. Despite that, `GEMINI.md` independently restates:
   - The full RTK command reference (already fully present, and *machine-managed* — bracketed by `<!-- rtk-instructions v2 -->` markers that the `rtk init` CLI tool owns — in `.claude/CLAUDE.md`).
   - The "Parallel by Default" subagent dispatch policy (already fully present in `.claude/CLAUDE.md` under "Execution Mode: Parallel by Default").
   - The Git Workflow / Backend SOP pointers (already present, in more detail, in root `CLAUDE.md`'s "Git Workflow — Feature Branch First" and "Backend SOP — design-time enforcement" sections).

   Every one of these is a second, independently-editable copy of something Gemini/Antigravity already receives from another file in the same guideline load. Error A.2 and A.3 above are exactly what happens when a restated copy isn't touched during a refactor that *does* update the source of truth (the monorepo path convention changed; `frontend-schema-dto`'s mirror rule was explicitly reversed at some point) — this is the same failure mode as the CI-gate-vs-lefthook drift fixed in sub-project 1, just in documentation instead of a workflow file.

## 2. Goal

Make `GEMINI.md` carry only what's genuinely Gemini/Antigravity-specific or not already covered by the other files in its own `guidelines` list — everything else becomes a one-line pointer. This doesn't just fix the 3 known errors; it removes the mechanism that produced them, matching the DRY fix applied to the CI workflow in sub-project 1.

## 3. Design

### 3.1 New `GEMINI.md` content (full replacement)

```markdown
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

**BE and FE are not sequential.** Once a feature's shared schema (`packages/shared/src/**`) is committed, `backend-dev-flow` and `frontend-dev-flow` proceed in parallel — FE only needs the schema to compile against, not a running backend. See `module-documentation` skill for the exact gate.

## 3. Token-Optimized Commands & Execution Mode

RTK command prefix and parallel-subagent-dispatch rules are defined once, in
`.claude/CLAUDE.md` (also in this file's guideline list) — follow them as written
there. Gemini/Antigravity subagent dispatch uses `invoke_subagent`; treat any
`Agent tool` / `Task tool` reference in that file as the equivalent.
```

### 3.2 What's removed and why

| Removed | Why safe to remove |
|---|---|
| Full RTK command table (§3, old) | Verbatim available in `.claude/CLAUDE.md`, which Gemini/Antigravity already loads; that copy is the one `rtk init` manages, this one wasn't |
| "Parallel by Default" full rule text (§4, old) | Verbatim available in `.claude/CLAUDE.md` under "Execution Mode: Parallel by Default"; kept a 1-line pointer + the Gemini-specific tool-name note (`invoke_subagent`) since that mapping doesn't exist anywhere else |
| Git Workflow prose (§2.A, old) | Covered by root `CLAUDE.md`'s "Git Workflow — Feature Branch First"; reduced to a table row pointing at `start-feature` (the skill both files ultimately point to) |
| Per-skill descriptions inline (§2.B/C, old) | Each skill (`backend-dev-flow`, `frontend-dev-flow`, etc.) is the actual source of truth and is directly invocable by Gemini/Antigravity via `.agents/skills/`; restating a summary is exactly what went stale (errors A.2, A.3) |

### 3.3 What's kept, and why it's not duplication

- **§1 Monorepo Orientation** — corrected, kept. Neither `CLAUDE.md` nor `.claude/CLAUDE.md` contains an equivalent "what lives where" orientation section, so this isn't removing a duplicate — it's the one place this exists at all, now with the 3 errors fixed (`@erp/shared`, `apps/web/src/...`, and the mirror rule reversed to "no mirror").
- **§2 skill-pointer table** — new structure, not present before in this compact form, but it replaces prose that *was* duplicative (restating skill content) with pointers (naming skills, not summarizing them) — matching how root `CLAUDE.md` itself refers to backend skills ("Apply the relevant `backend-*` skills") rather than re-describing what each one does.

## 4. Out of scope

- Editing `CLAUDE.md`, `.claude/CLAUDE.md`, or any skill file as part of this spec — those are the sources of truth this spec points `GEMINI.md` at; they're correct as-is (per this session's earlier review) and not being changed here.
- Creating a shared, tool-agnostic "monorepo orientation" doc that all of `CLAUDE.md`/`GEMINI.md`/a future `AGENTS.md` could point to instead of each carrying their own copy of §1. Real idea (raised in the original gap analysis — "no central `packages/shared` primer exists"), but a bigger change than restructuring one file; consider it during the `AGENTS.md` sub-project (sub-project 4) or as a later follow-up.
- Auditing `.gemini/settings.json` / `.gemini/config.json` / `.gemini/config.yaml` for their own drift (`config.json` and `settings.json` currently duplicate each other's `guidelines`/`guidelinesPaths` keys) — noted, not fixed here; out of this spec's scope.

## 5. Verification plan

- Read the new file back and confirm the 3 corrected facts render correctly: `@erp/shared` (not `@shared/*`), `apps/web/src/app/(application)/[module]/` (not `app/src/...`), and no "must mirror... 1:1" claim anywhere.
- Confirm every skill named in §2's table exists (`ls .agents/skills/<name>`) — a pointer to a skill that doesn't exist is a new, worse version of the same failure mode this spec fixes.
- No automated test surface for a Markdown instruction file — verification is a read-through + the skill-existence check above.
- **`GEMINI.md` is listed in the root `.gitignore`** (deliberately, per the file's own comment: "External AI tooling ... local, not part of the monorepo source. Managed by those tools, kept out of git" — same policy covers `.opencode/` and `.gemini/config.json`/`.gemini/settings.json`). This spec edits the local working-tree file only; there is no commit step, and `git add -f` is not warranted here — the exclusion is intentional, not an oversight this spec should fight.

## 6. Related

- Sub-project 1 (done): `docs/superpowers/specs/2026-07-16-ci-gate-monorepo-parity-design.md` — same root-cause pattern (two hand-maintained copies of one policy), different file type.
- Follow-up specs (separate, not part of this one): Gemini/Claude skill-version drift (`.agents/skills` local copies vs `superpowers:` plugin), `AGENTS.md` for OpenCode.
