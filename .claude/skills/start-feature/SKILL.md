---
name: start-feature
description: Use when starting any new feature, design session, brainstorming, or planning work in this project. MUST be invoked before brainstorming or any spec/plan creation begins. Triggers on phrases like "mulai fitur", "rancang ulang", "brainstorm", "desain baru", "buat modul baru", "kita akan bangun".
---

# Start Feature — Branch First

**Iron Law:** No design or code before an active `feature/*` branch.

Design commits on `dev`/`main`/`staging` get tangled on PR merge. Branch first, then design.

## Flowchart

```dot
digraph start_feature {
    "Check current branch" [shape=box];
    "Already on feature/*, bugfix/*, hotfix/*?" [shape=diamond];
    "Proceed to brainstorming" [shape=box];
    "BLOCK — create branch first" [shape=box];
    "dev up-to-date?" [shape=diamond];
    "git pull origin dev" [shape=box];
    "Create feature branch" [shape=box];
    "Confirm branch to user" [shape=box];

    "Check current branch" -> "Already on feature/*, bugfix/*, hotfix/*?";
    "Already on feature/*, bugfix/*, hotfix/*?" -> "Proceed to brainstorming" [label="yes"];
    "Already on feature/*, bugfix/*, hotfix/*?" -> "BLOCK — create branch first" [label="no"];
    "BLOCK — create branch first" -> "dev up-to-date?";
    "dev up-to-date?" -> "git pull origin dev" [label="no"];
    "dev up-to-date?" -> "Create feature branch" [label="yes"];
    "git pull origin dev" -> "Create feature branch";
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

**Step 2B — On `dev`, `main`, `staging`, or any other branch:**

BLOCK. Run:
```bash
git checkout dev
git pull origin dev
git checkout -b feature/<short-kebab-case-name>
```

**Step 3 — Confirm to user:**
```
Active branch: feature/<name>
Ready to start design.
```

Then invoke `superpowers:brainstorming`.

## Naming Rules

| Type | Prefix | Example |
|------|--------|---------|
| New feature | `feature/` | `feature/inventory-fg` |
| Bug in dev/staging | `bugfix/` | `bugfix/sheet-sync-retry` |
| Production emergency | `hotfix/` | `hotfix/auth-token-null` |

- Lowercase kebab-case, 2–4 words
- No personal names or dates

## Rationalizations — All Wrong

| Excuse | Reality |
|--------|---------|
| "It's just brainstorming, no code yet" | Spec + plan commits land on the branch. On `dev` they pollute the PR. |
| "I'll switch branch after designing" | Commits already on `dev`. Switching branch doesn't move old commits. |
| "Only 1 file changed" | 1 file directly on `dev` = bypass workflow. Create the branch. |
| "Feature is small, no branch needed" | No exceptions by size. Branches are free. |
| "I'll create the branch later" | Later = never. Branch now, before design. |

## Red Flags — STOP

These mean you're on `dev` and need to create a branch first:
- "OK, let's start..."
- "First, we'll design..."
- Calling brainstorming directly without checking branch

**Check branch. Always.**

## Cross-references

- `superpowers:brainstorming` — invoke AFTER branch is active
- `superpowers:finishing-a-development-branch` — when feature is done, PR to `dev`
- `scripts/check-protected-branch.ts` — hook blocking direct push to `dev`/`staging`/`main`
