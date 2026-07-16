# CI Gate ↔ Local Hook Parity — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make CI (`.github/workflows/sop-gate.yml`) run the exact same commands as the local pre-push hook (`lefthook.yml`), so `apps/web` and `packages/shared` are actually gated in CI instead of only `apps/api`.

**Architecture:** Replace the 3 hand-rolled `apps/api`-only steps in the CI workflow with a single `bunx turbo run gate` call (root-level, same as lefthook's `pre-push.gate` job) plus the existing `check-parity.ts` step (unchanged, already root-level). Refresh `docs/conventions/check-conventions.md`'s stale "Auto-gates" table to describe the resulting (and actual current local) shape.

**Tech Stack:** GitHub Actions, Turborepo (`turbo.json` `gate` task), Bun, Markdown docs.

## Global Constraints

- CI must invoke `bunx turbo run gate` and `bun scripts/check-parity.ts --strict` as two separate steps — these are the same two commands `lefthook.yml`'s `pre-push` block runs (`parity` then `gate`), and are the two commands this whole change is trying to make CI mirror. Do not re-introduce package-specific hand-rolled steps for `apps/api`.
- `DATABASE_URL` must be available (job-level `env:`) before any step that runs `prisma generate`, including transitively via `turbo run gate`.
- No `working-directory: apps/api` job default — steps run from repo root (matches how `lefthook.yml` invokes `turbo`/`bun scripts/*`).
- Trigger conditions (`on: push/pull_request` → `dev`, `staging`, `main`) do not change.
- Do not change what `apps/web`'s or `packages/shared`'s own `check`/`gate` npm scripts do — this plan only makes CI call them, not alter their content.

---

## File Map

| File | Action |
|------|--------|
| `.github/workflows/sop-gate.yml` | Modify — replace hand-rolled BE steps with `bunx turbo run gate` |
| `docs/conventions/check-conventions.md` | Modify — refresh "Auto-gates (wired)" table + adjust the `bun test` caveat paragraph |

---

## Tasks

### Task 1: Unify CI workflow with the local pre-push gate

**Files:**
- Modify: `.github/workflows/sop-gate.yml`

**Interfaces:**
- Consumes: `turbo.json`'s `gate` task (already defined, unchanged by this plan) and `scripts/check-parity.ts` (already exists, unchanged by this plan).
- Produces: nothing consumed by Task 2's file edit — Task 2 only needs to know the resulting *behavior* (documented in Step 1 below), not any code interface.

- [ ] **Step 1: Confirm current behavior gap (baseline, before editing)**

Read the current file and confirm it matches this known-stale shape:

```bash
cat .github/workflows/sop-gate.yml
```

Expected: `jobs.sop-gate.defaults.run.working-directory: apps/api`, and 3 separate steps named "Convention linter (R002-R007)", "Architecture tests (structural)", "Typecheck" — each running an `apps/api`-local script. No step anywhere runs anything under `apps/web` or `packages/shared`. This confirms the gap described in `docs/superpowers/specs/2026-07-16-ci-gate-monorepo-parity-design.md` §1 is still present (i.e. no one has fixed it since the spec was written).

- [ ] **Step 2: Replace the workflow file content**

Replace the full contents of `.github/workflows/sop-gate.yml` with:

```yaml
name: SOP Gate

# Enforces the monorepo gate automatically on every push / PR to the main lines.
# Runs the exact same commands as the local pre-push hook (lefthook.yml) — turbo
# fans `gate` out per package (BE: conventions+arch+tsc, FE: tsc, shared: tsc+test).

on:
  push:
    branches: [dev, staging, main]
  pull_request:
    branches: [dev, staging, main]

jobs:
  sop-gate:
    runs-on: ubuntu-latest
    env:
      DATABASE_URL: postgresql://user:pass@localhost:5432/db
    steps:
      - uses: actions/checkout@v5

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: latest

      - name: Install dependencies
        run: bun install --frozen-lockfile

      - name: Generate Prisma client
        run: bunx prisma generate
        working-directory: apps/api

      - name: Monorepo gate (BE conventions+arch+tsc, FE tsc, shared tsc+test)
        run: bunx turbo run gate

      - name: BE-FE parity gate
        run: bun scripts/check-parity.ts --strict
```

- [ ] **Step 3: Verify the two gate commands succeed locally, from repo root**

The workflow can't be run here, but the two commands it invokes can — this is the closest available substitute for "run the test" on a CI YAML change:

```bash
bunx turbo run gate
```
Expected: exit code 0. Output shows `@erp/api:check`, `@erp/web:check`, `@erp/shared:check` (or `@erp/shared:gate`, matching whatever task name `packages/shared/package.json` maps `gate` to) all passing — not just `@erp/api`.

```bash
bun scripts/check-parity.ts --strict
```
Expected: `enum-parity: 0 error`, `module-parity: 0 error` (or whatever the current real counts are — the point is exit code 0, i.e. `--strict` doesn't turn any existing warning into a failure).

If either command fails locally, do not proceed to Step 4 — the workflow change would just make CI red for a pre-existing reason unrelated to this plan. Report the failure instead (see plan's parent conversation for how this repo's owner wants failures handled — do not silently "fix" unrelated failing checks as part of this task).

- [ ] **Step 4: Diff review**

```bash
git diff .github/workflows/sop-gate.yml
```
Confirm: no `working-directory: apps/api` default remains at the job level; exactly 6 steps (checkout, setup-bun, install, prisma generate, turbo gate, parity); `DATABASE_URL` present under `jobs.sop-gate.env`, not under any individual step.

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/sop-gate.yml
git commit -m "fix(ci): run monorepo-wide turbo gate instead of BE-only steps"
```

---

### Task 2: Refresh the stale Auto-gates table in check-conventions.md

**Files:**
- Modify: `docs/conventions/check-conventions.md`

**Interfaces:**
- Consumes: the resulting CI behavior from Task 1 (this task documents what Task 1 produced — run Task 1 first).
- Produces: nothing consumed by later tasks (this plan has only 2 tasks).

- [ ] **Step 1: Confirm current (stale) table content**

```bash
grep -n -A6 "## Auto-gates" docs/conventions/check-conventions.md
```

Expected: table's **pre-commit** row says `check:conventions` + `check:arch` (implying `apps/api`-only, and omitting that pre-commit is actually `check-affected` across whichever packages changed); **pre-push** row says `bun run gate (conventions + arch + typecheck)` (this is literally `apps/api`'s own local `gate` npm script name, not the root `turbo run gate` lefthook actually invokes); **CI** row says `check:conventions + check:arch + typecheck` on `apps/api` only. All three are now inaccurate relative to `lefthook.yml` (already unified) and Task 1's change (CI now unified too).

- [ ] **Step 2: Replace the table and the paragraph below it**

Find this exact block:

```markdown
| Stage | Hook / job | Runs |
|-------|-----------|------|
| **pre-commit** | lefthook | `check:conventions` + `check:arch` |
| **commit-msg** | lefthook → `scripts/check-commit-msg.ts` | Conventional Commits format (block on bad type/format) |
| **pre-push** | lefthook | `bun run gate` (conventions + arch + typecheck) |
| **CI** | GitHub Actions `.github/workflows/sop-gate.yml` | `check:conventions` + `check:arch` + `typecheck` on push/PR to dev/staging/main (hard gate, can't bypass) |

CI does not run the full `bun test` suite (tracked separately). One local
hook manager only — **do not add Husky**; it would fight lefthook over
`.git/hooks`.
```

Replace with:

```markdown
| Stage | Hook / job | Runs |
|-------|-----------|------|
| **pre-commit** | lefthook | `scripts/check-parity.ts --strict` + `turbo run check --filter=...[HEAD]` (affected packages only) |
| **commit-msg** | lefthook → `scripts/check-commit-msg.ts` | Conventional Commits format (block on bad type/format) |
| **pre-push** | lefthook | `scripts/check-parity.ts --strict` + `bunx turbo run gate` (all packages: BE conventions+arch+tsc, FE tsc, shared tsc+test) |
| **CI** | GitHub Actions `.github/workflows/sop-gate.yml` | Same two commands as pre-push (`turbo run gate` + `check-parity.ts --strict`) on push/PR to dev/staging/main (hard gate, can't bypass) |

CI does not run `apps/api`'s own full `bun test` suite (tracked separately) —
`turbo run gate` only runs `apps/api`'s `check:conventions`+`check:arch`+`typecheck`,
not its `test` script. `packages/shared`'s tests DO run in CI as of this change
(its `gate` script is `tsc --noEmit && bun test`). One local hook manager only —
**do not add Husky**; it would fight lefthook over `.git/hooks`.
```

- [ ] **Step 3: Verify the edit**

```bash
grep -n -A8 "## Auto-gates" docs/conventions/check-conventions.md
```
Expected: table and paragraph match Step 2's replacement exactly — no leftover references to `check:conventions` / `check:arch` / `typecheck` as standalone CI or pre-commit commands.

- [ ] **Step 4: Commit**

```bash
git add docs/conventions/check-conventions.md
git commit -m "docs(conventions): sync auto-gates table with unified turbo gate"
```

---

## Self-Review Checklist

**1. Spec coverage:** Spec §3.1 (workflow YAML) → Task 1. Spec §3.2 (check-conventions.md table refresh) → Task 2. Spec §4 (out of scope: matrix split, FE semantic linter, changing per-package scripts) → correctly not present as tasks here. Spec §5 (verification plan: can't run GH Actions, verify commands locally, expect first-run may surface new failures) → covered by Task 1 Step 3 + its explicit "don't silently fix unrelated failures" guard. ✅

**2. Placeholder scan:** No TBD/TODO. Every code/YAML block is the complete, final content (not a diff fragment or "similar to above"). ✅

**3. Type consistency:** N/A — no functions/types cross task boundaries in this plan (YAML + Markdown only, no shared code interfaces). Command names (`bunx turbo run gate`, `bun scripts/check-parity.ts --strict`) are copied verbatim identically in the spec, Task 1, and Task 2 — no drift between them. ✅
