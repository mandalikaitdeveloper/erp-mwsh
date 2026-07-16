# Dev-Flow Skill Clarity — Design Spec

- **Date:** 2026-07-16
- **Branch:** `bugfix/monorepo-sop-gate-parity`
- **Status:** Design approved, pending implementation plan
- **Scope:** Sub-project 3 of 4 in the "monorepo SOP/agentic tooling gap" review (2026-07-16). Sub-projects 1 (CI gate) and 2 (GEMINI.md) are done. Sub-project 4 (`AGENTS.md`) is separate.

## 1. Problem

Two distinct gaps, combined into one sub-project because both are about the dev-flow skill graph being unclear about where to start and what's authoritative:

**A. `start-feature` doesn't fully live up to its own description.** Its frontmatter claims it's the skill to use "when unsure of the end-to-end development workflow / order of steps," and its "After the Branch — Full Dev Flow" table lists Design → Plan → Build → Review → Finish. But:
- `module-documentation` — the skill that locks the BE↔FE contract in `@erp/shared` before either side starts coding — isn't mentioned anywhere in that table. This is exactly the gap that led to a real mistake earlier in this session: without an explicit "contract-lock" step called out in the one skill that's supposed to describe the whole flow, it's easy to assume backend work has to finish before frontend starts.
- The table's only nod to BE/FE ordering is a footnote — "For BE↔FE sequencing... follow those dev-flow skills as written" — which uses the word "sequencing" for something that (per `backend-dev-flow`, `frontend-dev-flow`, and now `module-documentation`) is actually meant to be **parallel** once the contract is locked. The footnote itself doesn't say that.

**B. The `.agents/skills/` vendored-copy pattern has no documented rationale, and is bigger than initially assumed.** `.agents/.gitignore` deliberately tracks only ~15 skill directories (an explicit allow-list) and blanket-ignores everything else under `skills/*` — including all skills the `superpowers` Claude Code plugin also covers (`brainstorming`, `writing-plans`, `subagent-driven-development`, `executing-plans`, `systematic-debugging`, `test-driven-development`, `using-git-worktrees`, `verification-before-completion`, `writing-skills`, `dispatching-parallel-agents`, `finishing-a-development-branch`, `receiving-code-review`, `requesting-code-review`, `using-superpowers`). This pattern is consistent and clearly deliberate, but **has zero comment explaining why** — unlike root `.gitignore`, which explains its own external-tooling exclusions in a comment.

Diffing all 14 of those directories against the installed plugin (`~/.claude/plugins/cache/claude-plugins-official/superpowers/6.1.1/skills/`) found **13 of 14 differ in content** (only `verification-before-completion` is byte-identical) — this is much larger drift than the single file (`subagent-driven-development`) found earlier in this session's review. Critically, the drift isn't one-directional: `using-superpowers/references/` has `gemini-tools.md` and `copilot-tools.md` present only in the local copy (project-added), while the plugin has `antigravity-tools.md` and `pi-tools.md` present only upstream (Anthropic-added). **Blindly overwriting local copies with the plugin's current content would destroy real, project-specific additions.**

Why this matters: Gemini/Antigravity and OpenCode have no plugin mechanism — `.gemini/settings.json`'s `skills.paths: [".agents/skills"]` is genuinely their only way to invoke a skill named e.g. `brainstorming`. Claude Code, meanwhile, resolves `superpowers:brainstorming` to the plugin version and never reads the local copy at all (confirmed this session — the plugin-prefixed skill is what actually loads). So today, two different agents invoking "the same" skill name run measurably different instructions, silently, with no documentation anywhere explaining that this is expected.

## 2. Goal

- Make `start-feature`'s table match what it claims to be: the accurate, complete entry point for the end-to-end flow, including the contract-lock step and explicit BE∥FE parallelism.
- Make the `.agents/skills/` vendoring pattern legible: document *what's* tracked vs vendored and *why*, and make explicit that local copies drift by design and must not be blindly overwritten.
- **Do not** attempt a full content reconciliation of the 13 drifted directories in this spec — diffing gemini-tools.md-style local additions against upstream additions file-by-file is real work with real judgment calls, sized as its own follow-up, not bundled here.

## 3. Design

### 3.1 `start-feature` — extend the dev-flow table

Current table (`.agents/skills/start-feature/SKILL.md`):

```markdown
| Phase | With AI (skill) | Manual |
|-------|-----------------|--------|
| Design | `superpowers:brainstorming` → spec in `docs/superpowers/specs/` | write the spec yourself |
| Plan | `superpowers:writing-plans` → plan in `docs/superpowers/plans/` | break into bite-sized tasks |
| Build | `superpowers:subagent-driven-development` (task → test → commit → review) | code each layer, commit per unit |
| Review | `superpowers:requesting-code-review` | self-review + `backend-code-review` / `frontend-code-review` |
| Finish | `superpowers:finishing-a-development-branch` | PR to `dev` |
```

New table — adds a conditional "Contract" row between Design and Plan, and makes Build's parallelism explicit:

```markdown
| Phase | With AI (skill) | Manual |
|-------|-----------------|--------|
| Design | `superpowers:brainstorming` → spec in `docs/superpowers/specs/` | write the spec yourself |
| Contract *(new module touching both `apps/api` and `apps/web`)* | `module-documentation` → locks the BE↔FE contract in `@erp/shared` before either side writes code | write the contract doc yourself |
| Plan | `superpowers:writing-plans` → plan in `docs/superpowers/plans/` | break into bite-sized tasks |
| Build | `superpowers:subagent-driven-development` — **`backend-dev-flow` and `frontend-dev-flow` run in parallel once the Contract step (or the shared schema, if no separate contract doc was needed) is committed — not sequentially** | code each layer, commit per unit |
| Review | `superpowers:requesting-code-review` | self-review + `backend-code-review` / `frontend-code-review` |
| Finish | `superpowers:finishing-a-development-branch` | PR to `dev` |
```

The existing footnote below the table ("Layer order + per-layer skills are NOT repeated here...") gets one wording fix: replace "For BE↔FE sequencing and shared types, follow those dev-flow skills as written" with "For BE/FE parallel execution and shared types, follow those dev-flow skills as written" — removing the word "sequencing," which is exactly backwards.

### 3.2 `.agents/.gitignore` — document the vendoring pattern

Add a comment block above the existing `/skills/*` line (pattern itself unchanged):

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
/skills/*
!/skills/backend-code-review
!/skills/backend-code-review/**
[... rest of the allow-list, unchanged ...]
```

## 4. Out of scope

- Reconciling the 13 drifted skill directories' content against the plugin (real, file-by-file merge work — tracked as a named follow-up, not started here).
- Creating a new orchestrator skill (`turbo-dev-flow` or similar) — considered and rejected during brainstorming: `start-feature` already claims this role in its own description; a second skill claiming the same role would recreate the exact duplication problem fixed in sub-projects 1 and 2 (two places describing one flow, drifting independently).
- Changes to `backend-dev-flow`, `frontend-dev-flow`, or `module-documentation` themselves — they're accurate as of this session's earlier review; only the pointer *into* them (`start-feature`'s table) was incomplete.

## 5. Verification plan

- `start-feature`: read the new table back, confirm the Contract row and the reworded footnote are present, confirm `module-documentation` is named correctly (matches the actual skill directory name).
- `.agents/.gitignore`: confirm the pattern lines (`/skills/*` and all `!/skills/...` allow-list entries) are byte-identical to before the comment was added — this change must not alter what's tracked, only explain it. Confirm with `git status` that no previously-ignored file suddenly becomes tracked (or vice versa) as a side effect.
- No automated test surface for either file — verification is read-through + `git status` diff-of-tracked-set check.

## 6. Related

- Sub-project 1 (done): CI gate ↔ local hook parity.
- Sub-project 2 (done): GEMINI.md restructure — same root cause (restated policy drifting from its source), same fix pattern (point instead of restate).
- Follow-up (not part of this spec): reconcile the 13 drifted `.agents/skills/` directories against the current plugin, file by file, preserving local-only additions.
- Sub-project 4 (separate spec): `AGENTS.md` for OpenCode.
