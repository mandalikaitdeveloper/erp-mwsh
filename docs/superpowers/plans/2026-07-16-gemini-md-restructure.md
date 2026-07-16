# GEMINI.md Restructure — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `GEMINI.md`'s duplicated, partly-wrong content with a thin file that only carries what's genuinely Gemini/Antigravity-specific, pointing everything else at `CLAUDE.md` / `.claude/CLAUDE.md` / the skills in `.agents/skills/`.

**Architecture:** Single-file full replacement — one task, no code, no test framework. Verification is: (a) the 3 previously-wrong facts read correctly in the new file, (b) every skill named in the new file's pointer table actually exists in `.agents/skills/`.

**Tech Stack:** Markdown only.

## Global Constraints

- The new file content is exactly what's in the design spec §3.1 (`docs/superpowers/specs/2026-07-16-gemini-md-restructure-design.md`) — do not paraphrase or "improve" wording while transcribing; if something in it looks wrong, stop and flag it rather than silently changing it (spec review already happened; this is transcription, not a second design pass).
- Do not edit `CLAUDE.md`, `.claude/CLAUDE.md`, or any file under `.agents/skills/` as part of this plan (per spec §4, out of scope).
- Every skill name that appears in the new file's §2 table must correspond to a real directory under `.agents/skills/` — verify, don't assume.

---

## File Map

| File | Action |
|------|--------|
| `GEMINI.md` | Modify — full content replacement |

---

## Tasks

### Task 1: Replace GEMINI.md content

**Files:**
- Modify: `GEMINI.md`

**Interfaces:** N/A — single-task plan, no later task consumes anything from this one.

- [ ] **Step 1: Confirm current (wrong) content is still present**

```bash
grep -n "@shared/\*\|must mirror backend Zod schemas 1:1\|app/src/app/(application)" GEMINI.md
```
Expected: 3 matches (one per known error — `@shared/*` package alias, the mirror-1:1 claim, the stale `app/src/...` path). If any of these no longer matches, stop and re-check whether someone already fixed it, rather than blindly overwriting — read the current full file first.

- [ ] **Step 2: Replace the full file content**

Replace the entire contents of `GEMINI.md` with:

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

- [ ] **Step 3: Verify the corrected facts**

```bash
grep -n "@erp/shared\|no mirror\|apps/web/src/app/(application)" GEMINI.md
```
Expected: all 3 present. Then confirm the old wrong strings are gone:
```bash
grep -n "@shared/\*\|must mirror backend Zod schemas 1:1\|app/src/app/(application)" GEMINI.md
```
Expected: no matches (empty output).

- [ ] **Step 4: Verify every named skill exists**

```bash
for s in start-feature module-documentation backend-dev-flow backend-database backend-schema-dto backend-service backend-controller-routes backend-testing backend-type-safety backend-security-review frontend-dev-flow frontend-schema-dto frontend-service frontend-query-hooks frontend-ui-design frontend-testing; do
  [ -d ".agents/skills/$s" ] && echo "OK  $s" || echo "MISSING  $s"
done
```
Expected: every line says `OK` — a `MISSING` line means the new file points at a skill that doesn't exist, which must be fixed before committing (either the skill name is wrong, or that row should be removed).

- [ ] **Step 5: Diff review (working-tree diff, not git)**

`GEMINI.md` is listed in the root `.gitignore` ("External AI tooling ... local, not part of the monorepo source. Managed by those tools, kept out of git") — it is deliberately untracked. `git diff GEMINI.md` will show nothing and `git add GEMINI.md` will fail with an ignored-file warning; that is expected, not a bug. Review the change by reading the file directly instead:

```bash
cat GEMINI.md
```
Confirm it matches Step 2's content exactly (no leftover old sections, no accidental partial edit).

**There is no commit step for this task.** The edit lives only in the local working tree, same as before this plan — that is the file's intended lifecycle, not an oversight to fix.

---

## Self-Review Checklist

**1. Spec coverage:** Spec §3.1 (new content) → Task 1 Step 2, verbatim. Spec §3.2/§3.3 (what's removed/kept and why) → not a separate task, it's the rationale already baked into Step 2's content; nothing further to implement. Spec §5 (verification: corrected facts + skill existence) → Task 1 Steps 3-4. ✅

**2. Placeholder scan:** No TBD/TODO. Full file content given verbatim in Step 2, not referenced-elsewhere. ✅

**3. Type consistency:** N/A — no code, no cross-task interfaces (single task). ✅
