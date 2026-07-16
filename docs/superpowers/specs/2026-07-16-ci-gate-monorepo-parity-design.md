# CI Gate ↔ Local Hook Parity — Design Spec

- **Date:** 2026-07-16
- **Branch:** `bugfix/monorepo-sop-gate-parity`
- **Status:** Design approved, pending implementation plan
- **Scope:** Sub-project 1 of 4 in the "monorepo SOP/agentic tooling gap" review (2026-07-16). Other three (GEMINI.md factual drift, Gemini/Claude skill-version drift, missing AGENTS.md) are separate specs.

## 1. Problem

`.github/workflows/sop-gate.yml` (CI) and `lefthook.yml` (local hooks) both claim to enforce "the SOP gate," but they are two independently hand-maintained definitions that have drifted:

| | Local (`lefthook.yml`, pre-push) | CI (`sop-gate.yml`, current) |
|---|---|---|
| Command | `bunx turbo run gate` (root) | 3 manual steps, `working-directory: apps/api` |
| Scope | `apps/api` (conventions+arch+tsc) + `apps/web` (tsc) + `packages/shared` (tsc+test) — whatever `turbo.json`'s `gate` task fans out to, per package | `apps/api` only |
| Source of truth | `turbo.json` + each package's own `package.json` `gate`/`check` script | Copy-pasted into the workflow YAML |

Concretely, CI never runs `apps/web`'s or `packages/shared`'s check/test — confirmed by reading `apps/web/package.json` (`"check": "tsc --noEmit"`, no CI step exists for it) and `packages/shared/package.json` (`"gate": "tsc --noEmit && bun test"`, same). A PR can merge with a broken frontend typecheck or a failing shared-package test as long as the (bypassable, `--no-verify`) local pre-push hook wasn't the only thing standing in the way — CI, which is supposed to be the non-bypassable backstop, doesn't check.

This is pure drift, not a deliberate BE-only policy: `lefthook.yml`'s own header comment says "Unified monorepo gate" (file dated 2026-07-15) — the local hook was already unified when the workflow file was last touched, but the workflow was never updated to match.

A second-order effect: `docs/conventions/check-conventions.md`'s "Auto-gates (wired)" table documents the *old*, pre-unification shape of pre-commit/pre-push/CI (i.e. it also predates the monorepo unification and never got its own refresh) — so today it's inaccurate on all three rows, not just the CI one.

## 2. Goal

Make the CI job invoke the exact same command as the local pre-push hook, so there is one place (`turbo.json` + per-package `package.json`) that defines what "the gate" checks — not two.

## 3. Design

### 3.1 `sop-gate.yml` — replace hand-rolled BE steps with the shared command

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

Changes from current file:
- Drop job-level `defaults.run.working-directory: apps/api` — steps now run from repo root, matching how `lefthook.yml` invokes them.
- Drop the 3 separate "Convention linter" / "Architecture tests" / "Typecheck" steps — folded into the single `bunx turbo run gate` step, which is the same command `lefthook.yml`'s `pre-push.gate` job runs.
- Keep "Generate Prisma client" as its own explicit step (not folded into `turbo run gate`). `apps/api`'s own `build` script (`prisma generate && tsc -p tsconfig.build.json`) is what would generate the client, and while `turbo run gate`'s `dependsOn: ["^build"]` may trigger it transitively (observed empirically once during a local `turbo run check` invocation this session), that behavior isn't something to depend on silently in a CI gate — keeping the step explicit costs one cheap, idempotent command and removes any doubt.
- Keep `DATABASE_URL` — move from a step-scoped `env:` (previously only under the old "Generate Prisma client" step) to job-level `env:`, since more than one step now runs code that reads it (Prisma generate, and potentially `turbo run gate` if it re-triggers `@erp/api`'s build).
- Keep "BE-FE parity gate" as its own step, unchanged — it's a standalone root script (`scripts/check-parity.ts`), not a turbo task, so it isn't absorbed by `turbo run gate`. This matches `lefthook.yml`, where `parity` and `gate` are also two separate jobs.
- Trigger conditions (`on: push/pull_request` to `dev`/`staging`/`main`) unchanged.

### 3.2 `docs/conventions/check-conventions.md` — refresh the stale "Auto-gates" table

Current table describes pre-unification pre-commit/pre-push/CI shape. Replace with:

| Stage | Hook / job | Runs |
|-------|-----------|------|
| **pre-commit** | lefthook | `scripts/check-parity.ts --strict` + `turbo run check --filter=...[HEAD]` (affected packages only) |
| **commit-msg** | lefthook → `scripts/check-commit-msg.ts` | Conventional Commits format (block on bad type/format) |
| **pre-push** | lefthook | `scripts/check-parity.ts --strict` + `bunx turbo run gate` (all packages: BE conventions+arch+tsc, FE tsc, shared tsc+test) |
| **CI** | GitHub Actions `.github/workflows/sop-gate.yml` | Same two commands as pre-push (`turbo run gate` + `check-parity.ts --strict`) on push/PR to dev/staging/main (hard gate, can't bypass) |

Also update the paragraph below the table — "CI does not run the full `bun test` suite (tracked separately)" is still true for `apps/api`'s own `bun test` (turbo's `gate` task doesn't include `apps/api`'s full test suite, only `packages/shared`'s `bun test` via its own `gate` script) — keep this line, but clarify it's specifically `apps/api`'s test suite that's excluded, since after this change `packages/shared`'s tests DO run in CI.

## 4. Out of scope

- Splitting CI into a per-package matrix job (faster feedback, clearer per-package failure isolation in the Actions UI) — not requested, and reintroduces a second place that has to stay in sync with `turbo.json`'s package list.
- Adding an FE-side semantic/architecture linter equivalent to `apps/api`'s R002-R007 / ArchUnitTS suite (the "FE has only `tsc`, no code-quality gate" gap identified in this session's review) — real gap, but a separate, larger design (needs an actual rule set + tool choice for `apps/web`), tracked as its own future sub-project, not bundled here.
- Changing what `apps/web`'s or `packages/shared`'s own `check`/`gate` scripts do — this spec only makes CI call the existing scripts, it doesn't change their content.

## 5. Verification plan

Can't execute GitHub Actions from this environment. Verification happens at PR time:
1. `bunx turbo run gate` and `bun scripts/check-parity.ts --strict` already run successfully locally (proven by this session's own pre-commit/pre-push hook runs) — the CI change is invoking the same commands in a clean environment (fresh checkout, `bun install --frozen-lockfile`), so the main residual risk is environment differences (missing env var, cache behavior), not the commands themselves.
2. First CI run after this change may surface previously-invisible failures in `apps/web` typecheck or `packages/shared` tests (since CI never checked them before). That is expected and correct behavior, not a bug in this change — if it happens, those failures need fixing in their own right, not by reverting this workflow change.
3. Rollback: revert to the previous 3-step BE-only form if `turbo run gate` proves meaningfully slower or flakier in CI than the explicit steps (not expected — it's the same work, just invoked through turbo instead of hand-listed).

## 6. Related

- `docs/conventions/check-conventions.md` — updated as part of this spec (§3.2)
- `lefthook.yml` — source of truth this change mirrors, unchanged by this spec
- `turbo.json` — defines what `gate`/`check` do per package, unchanged by this spec
- Follow-up specs (separate, not part of this one): GEMINI.md factual corrections, Gemini/Claude skill-version drift (`.agents/skills` vs `superpowers:` plugin), `AGENTS.md` for OpenCode
