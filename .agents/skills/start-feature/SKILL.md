---
name: start-feature
description: Use when starting any new feature, design session, brainstorming, or planning work in this project, or when unsure of the end-to-end development workflow / order of steps (with or without AI). MUST be invoked before brainstorming or any spec/plan creation begins. Triggers on phrases like "mulai fitur", "rancang ulang", "brainstorm", "desain baru", "buat modul baru", "kita akan bangun", "workflow development", "alur development", "mulai dari mana".
---

# Start Feature — Branch First

**Iron Law:** No design or code before an active `feature/*` branch.

Design commits directly on `main` get tangled on PR merge. Branch first, then design.
Branch model is trunk-based: `main` only. If a task explicitly names a different base
(e.g. a future `dev` branch once one exists), follow that instruction instead — see
`docs/ai-development-flow.md` §2.

## Flowchart

```dot
digraph start_feature {
    "Check current branch" [shape=box];
    "Already on feature/*, bugfix/*, hotfix/*?" [shape=diamond];
    "Proceed to brainstorming" [shape=box];
    "BLOCK — create branch first" [shape=box];
    "main up-to-date?" [shape=diamond];
    "git pull origin main" [shape=box];
    "Create feature branch" [shape=box];
    "Confirm branch to user" [shape=box];

    "Check current branch" -> "Already on feature/*, bugfix/*, hotfix/*?";
    "Already on feature/*, bugfix/*, hotfix/*?" -> "Proceed to brainstorming" [label="yes"];
    "Already on feature/*, bugfix/*, hotfix/*?" -> "BLOCK — create branch first" [label="no"];
    "BLOCK — create branch first" -> "main up-to-date?";
    "main up-to-date?" -> "git pull origin main" [label="no"];
    "main up-to-date?" -> "Create feature branch" [label="yes"];
    "git pull origin main" -> "Create feature branch";
    "Create feature branch" -> "Confirm branch to user";
    "Confirm branch to user" -> "Proceed to brainstorming";
}
```

## Required Steps

**Step 1 — Check active branch:**
```bash
git symbolic-ref HEAD --short
```

**Step 2A — Already on `feature/*`, `bugfix/*`, or `hotfix/*`:**
Proceed directly to brainstorming. No new branch needed.

**Step 2B — On `main` or any other branch:**

BLOCK. Run:
```bash
git checkout main
git pull origin main
git checkout -b feature/<short-kebab-case-name>
```

**Step 3 — Confirm to user:**
```
Active branch: feature/<name>
Ready to start design.
```

Then invoke `superpowers:brainstorming`.

## After the Branch — Full Dev Flow

The branch is step 0. The rest of the flow, run **with AI** (skills) or **manually**:

| Phase | With AI (skill) | Manual |
|-------|-----------------|--------|
| Design | `superpowers:brainstorming` → spec in `docs/superpowers/specs/` | write the spec yourself |
| Contract *(new module touching both `apps/api` and `apps/web`)* | `module-documentation` → locks the BE↔FE contract in `@erp/shared` before either side writes code | write the contract doc yourself |
| Plan | `superpowers:writing-plans` → plan in `docs/superpowers/plans/` | break into bite-sized tasks |
| Build | `superpowers:subagent-driven-development` — **`backend-dev-flow` and `frontend-dev-flow` run in parallel once the Contract step (or the shared schema, if no separate contract doc was needed) is committed — not sequentially** | code each layer, commit per unit |
| Review | `superpowers:requesting-code-review` | self-review + `backend-code-review` / `frontend-code-review` |
| Finish | `superpowers:finishing-a-development-branch` → PR to `main` | PR to `main` |

**Layer order + per-layer skills are NOT repeated here** — they live in `backend-dev-flow`
(Database → Schema → Service → Controller/Routes → Testing) and `frontend-dev-flow`
(Schema/DTO → Service → Query-hooks → UI). For BE/FE parallel execution and shared types,
follow those dev-flow skills as written.

Not a feature? Pick the right entry instead of brainstorming:
- **Bug** → `superpowers:systematic-debugging` (root cause first, then fix).
- **Fast-path change** (`docs/ai-development-flow.md` §3.1) → this skill does not apply; edit
  directly on the current branch. On `main`, branch before committing.

The commit gate is automatic (lefthook): commit-msg = Conventional Commits; pre-commit =
`turbo run check` on affected packages; pre-push = `turbo run gate` + protected-branch block.

## Naming Rules

| Type | Prefix | Example |
|------|--------|---------|
| New feature | `feature/` | `feature/inventory-fg` |
| Non-urgent bug | `bugfix/` | `bugfix/sheet-sync-retry` |
| Production emergency | `hotfix/` | `hotfix/auth-token-null` |

- Lowercase kebab-case, 2–4 words
- No personal names or dates

## Rationalizations — All Wrong

| Excuse | Reality |
|--------|---------|
| "It's just brainstorming, no code yet" | Spec + plan commits land on the branch. On `main` they pollute the PR. |
| "I'll switch branch after designing" | Commits already on `main`. Switching branch doesn't move old commits. |
| "Only 1 file changed" | 1 file directly on `main` = bypass workflow. Create the branch. |
| "Feature is small, no branch needed" | No exceptions by size. Branches are free. |
| "I'll create the branch later" | Later = never. Branch now, before design. |

## Red Flags — STOP

These mean you're on `main` and need to create a branch first:
- "OK, let's start..."
- "First, we'll design..."
- Calling brainstorming directly without checking branch

**Check branch. Always.**

## Cross-references

- `superpowers:brainstorming` — invoke AFTER branch is active (design → spec)
- `superpowers:writing-plans` — spec → implementation plan
- `superpowers:subagent-driven-development` — execute the plan task-by-task
- `superpowers:requesting-code-review` — whole-branch review before finishing
- `superpowers:finishing-a-development-branch` — when feature is done, PR to `main`
- `superpowers:systematic-debugging` — entry point for bugs (not brainstorming)
- `backend-dev-flow` / `frontend-dev-flow` — per-layer build order + skills
- `scripts/check-protected-branch.ts` — hook blocking direct push to `main`
- `docs/ai-development-flow.md` — canonical lifecycle, branch/base resolution, execution mode
