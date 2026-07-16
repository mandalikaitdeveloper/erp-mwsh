# Dev-Flow Skill Clarity — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `start-feature`'s dev-flow table include the contract-lock step and say "parallel" instead of "sequencing"; document why `.agents/.gitignore`'s vendored-skill pattern exists so it stops being a silent trap.

**Architecture:** Two independent file edits, no code, no test framework. `start-feature` is tracked and committable; `.agents/.gitignore` is tracked and committable (unlike `GEMINI.md` from sub-project 2 — verify tracked status is different before assuming either way).

**Tech Stack:** Markdown (skill file), gitignore pattern syntax.

## Global Constraints

- `.agents/.gitignore`'s edit must be a pure comment addition — the pattern lines (`/skills/*` and every `!/skills/...` allow-list entry) must be byte-identical before and after. Verify with a tracked-file-set diff, not just eyeballing.
- `start-feature`'s table edit must not change any of the 5 existing skill names or their column meaning — only add the new "Contract" row and reword the footnote's "sequencing" → "parallel execution".
- Do not touch `backend-dev-flow`, `frontend-dev-flow`, or `module-documentation` — per spec §4, they're correct as-is.
- Do not attempt to sync/reconcile the 13 drifted `.agents/skills/` directories — per spec §4, out of scope, deferred as a named follow-up.

---

## File Map

| File | Action |
|------|--------|
| `.agents/skills/start-feature/SKILL.md` | Modify — add Contract row, reword footnote |
| `.agents/.gitignore` | Modify — add explanatory comment above `/skills/*` |

---

## Tasks

### Task 1: Extend start-feature's dev-flow table

**Files:**
- Modify: `.agents/skills/start-feature/SKILL.md:68-79`

**Interfaces:** N/A — Markdown table edit, no code interfaces.

- [ ] **Step 1: Confirm current table text matches expected baseline**

```bash
sed -n '64,80p' .agents/skills/start-feature/SKILL.md
```
Expected output:
```markdown
## After the Branch — Full Dev Flow

The branch is step 0. The rest of the flow, run **with AI** (skills) or **manually**:

| Phase | With AI (skill) | Manual |
|-------|-----------------|--------|
| Design | `superpowers:brainstorming` → spec in `docs/superpowers/specs/` | write the spec yourself |
| Plan | `superpowers:writing-plans` → plan in `docs/superpowers/plans/` | break into bite-sized tasks |
| Build | `superpowers:subagent-driven-development` (task → test → commit → review) | code each layer, commit per unit |
| Review | `superpowers:requesting-code-review` | self-review + `backend-code-review` / `frontend-code-review` |
| Finish | `superpowers:finishing-a-development-branch` → PR to `dev` | PR to `dev` |

**Layer order + per-layer skills are NOT repeated here** — they live in `backend-dev-flow`
(Database → Schema → Service → Controller/Routes → Testing) and `frontend-dev-flow`
(Schema/DTO → Service → Query-hooks → UI). For BE↔FE sequencing and shared types, follow
those dev-flow skills as written.
```
If it doesn't match exactly, stop and re-read the full file before editing — something else may have changed it since the spec was written.

- [ ] **Step 2: Replace the table + footnote**

Find this exact block:

```markdown
| Phase | With AI (skill) | Manual |
|-------|-----------------|--------|
| Design | `superpowers:brainstorming` → spec in `docs/superpowers/specs/` | write the spec yourself |
| Plan | `superpowers:writing-plans` → plan in `docs/superpowers/plans/` | break into bite-sized tasks |
| Build | `superpowers:subagent-driven-development` (task → test → commit → review) | code each layer, commit per unit |
| Review | `superpowers:requesting-code-review` | self-review + `backend-code-review` / `frontend-code-review` |
| Finish | `superpowers:finishing-a-development-branch` → PR to `dev` | PR to `dev` |

**Layer order + per-layer skills are NOT repeated here** — they live in `backend-dev-flow`
(Database → Schema → Service → Controller/Routes → Testing) and `frontend-dev-flow`
(Schema/DTO → Service → Query-hooks → UI). For BE↔FE sequencing and shared types, follow
those dev-flow skills as written.
```

Replace with:

```markdown
| Phase | With AI (skill) | Manual |
|-------|-----------------|--------|
| Design | `superpowers:brainstorming` → spec in `docs/superpowers/specs/` | write the spec yourself |
| Contract *(new module touching both `apps/api` and `apps/web`)* | `module-documentation` → locks the BE↔FE contract in `@erp/shared` before either side writes code | write the contract doc yourself |
| Plan | `superpowers:writing-plans` → plan in `docs/superpowers/plans/` | break into bite-sized tasks |
| Build | `superpowers:subagent-driven-development` — **`backend-dev-flow` and `frontend-dev-flow` run in parallel once the Contract step (or the shared schema, if no separate contract doc was needed) is committed — not sequentially** | code each layer, commit per unit |
| Review | `superpowers:requesting-code-review` | self-review + `backend-code-review` / `frontend-code-review` |
| Finish | `superpowers:finishing-a-development-branch` → PR to `dev` | PR to `dev` |

**Layer order + per-layer skills are NOT repeated here** — they live in `backend-dev-flow`
(Database → Schema → Service → Controller/Routes → Testing) and `frontend-dev-flow`
(Schema/DTO → Service → Query-hooks → UI). For BE/FE parallel execution and shared types,
follow those dev-flow skills as written.
```

- [ ] **Step 3: Verify the edit**

```bash
sed -n '64,81p' .agents/skills/start-feature/SKILL.md
```
Expected: new "Contract" row present between Design and Plan; Build row contains "run in parallel ... not sequentially"; footnote's last sentence starts "For BE/FE parallel execution" (not "For BE↔FE sequencing").

- [ ] **Step 4: Confirm the file is tracked (unlike GEMINI.md in sub-project 2)**

```bash
git ls-files .agents/skills/start-feature/SKILL.md
```
Expected: the path prints (confirms it's tracked — `start-feature` is in `.agents/.gitignore`'s allow-list). If this prints nothing, stop — do not force-add; re-check the gitignore allow-list first (same mistake as GEMINI.md in sub-project 2).

- [ ] **Step 5: Commit**

```bash
git add .agents/skills/start-feature/SKILL.md
git commit -m "docs(start-feature): add contract-lock step, fix sequencing→parallel wording"
```

---

### Task 2: Document the `.agents/.gitignore` vendored-skill pattern

**Files:**
- Modify: `.agents/.gitignore:1` (insert comment block before the existing first line)

**Interfaces:** N/A.

- [ ] **Step 1: Snapshot the current tracked-file set (for Step 4's before/after check)**

```bash
git ls-files .agents/skills | sort > /tmp/agents-skills-tracked-before.txt
wc -l /tmp/agents-skills-tracked-before.txt
```

- [ ] **Step 2: Confirm current file content matches expected baseline**

```bash
head -5 .agents/.gitignore
```
Expected:
```
/skills/*
!/skills/backend-code-review
!/skills/backend-code-review/**
!/skills/backend-controller-routes
!/skills/backend-controller-routes/**
```
If different, stop and read the full file before editing.

- [ ] **Step 3: Insert the comment block above the existing first line**

Read the full current file first (`cat .agents/.gitignore`) so the exact allow-list content is in hand, then write the file back with this comment block prepended, followed by the **unchanged, verbatim** existing content:

```gitignore
# Skills tracked below (explicit allow-list) are this project's own — authored
# here, mirrored into .claude/skills/ via symlink for Claude Code.
#
# Everything else under skills/ — brainstorming, writing-plans,
# subagent-driven-development, executing-plans, systematic-debugging,
# test-driven-development, using-git-worktrees, verification-before-completion,
# writing-skills, dispatching-parallel-agents, finishing-a-development-branch,
# receiving-code-review, requesting-code-review, using-superpowers — is a
# LOCAL VENDORED SNAPSHOT of the `superpowers` Claude Code plugin, kept only
# so Gemini/Antigravity and OpenCode (no plugin mechanism, see
# .gemini/settings.json's skills.paths) can invoke a skill of the same name.
# Claude Code itself resolves these via the `superpowers:` plugin instead
# and never reads these copies.
#
# These copies are NOT auto-synced and WILL drift from the plugin — that's
# expected, not a bug. Before "fixing" a drifted copy, diff it against the
# installed plugin (~/.claude/plugins/cache/claude-plugins-official/superpowers/<version>/skills/<name>)
# and reconcile by hand: some copies have project-local additions the plugin
# doesn't have (e.g. using-superpowers/references/gemini-tools.md,
# copilot-tools.md) — a blind overwrite would delete those.
```

Then append the file's original content (from Step 2/`cat` output) unchanged after this block.

- [ ] **Step 4: Verify the pattern lines are unchanged and the tracked set is identical**

```bash
git ls-files .agents/skills | sort > /tmp/agents-skills-tracked-after.txt
diff /tmp/agents-skills-tracked-before.txt /tmp/agents-skills-tracked-after.txt
```
Expected: no output (empty diff) — the comment addition must not change which files git tracks. If this shows any difference, the pattern lines were altered by mistake — revert and redo Step 3 more carefully (comment lines only, don't touch the `/skills/*` or `!/skills/...` lines).

```bash
grep -c "^!/skills/" .agents/.gitignore
```
Expected: same count as before the edit (count the allow-list lines in the Step 2 `cat` output to compare).

- [ ] **Step 5: Commit**

```bash
git add .agents/.gitignore
git commit -m "docs(agents): document vendored-skill gitignore pattern"
```

---

## Self-Review Checklist

**1. Spec coverage:** Spec §3.1 (start-feature table) → Task 1. Spec §3.2 (.gitignore comment) → Task 2. Spec §5 (verification: table content check, pattern-unchanged check) → both tasks' Step 3-4. ✅

**2. Placeholder scan:** No TBD/TODO. Both replacement blocks given verbatim, not "similar to above." ✅

**3. Type consistency:** N/A — no code, no cross-task interfaces (two independent single-file tasks, neither depends on the other's output). ✅
