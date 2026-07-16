# Monorepo Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the two standalone projects (`api/`, `app/`) into one Bun + Turborepo monorepo with a shared zod/type package, an end-to-end Hono RPC type surface, a single unified git-hook gate, and consolidated docs/config/skills.

**Architecture:** Bun workspaces (`apps/*`, `packages/*`) orchestrated by Turborepo. `packages/shared` holds pure zod schemas consumed by both sides (no build step — source `.ts` exports). `apps/api` exposes a type-only `@erp/api/client` entry (`AppType`) that `apps/web` consumes via `hc<AppType>`. One root `lefthook.yml` runs affected-only `turbo run check/gate`; backend SOP checks are preserved verbatim and stay backend-scoped.

**Tech Stack:** Bun, Turborepo, TypeScript 6, zod 4.4.3, Hono 4 (RPC `hono/client`), Prisma 7, Vite 8 + React 19 + TanStack, Lefthook 2, ts-morph (backend convention engine), archunit (backend arch tests).

## Global Constraints

- Package manager: **Bun**, single root `bun.lock`. Delete per-app lockfiles + `node_modules` before the root install.
- Workspace deps use the `workspace:*` protocol.
- Versions copied verbatim from existing manifests: `zod ^4.4.3`, `typescript ^6.0.3`, `hono ^4.12.25`, `lefthook ^2.1.9`, `turbo ^2`.
- `packages/shared` is **runtime-agnostic**: zod only. **No Prisma client types, no Hono values** may be imported into it.
- Backend SOP is unchanged: `apps/api` keeps `check:conventions` (ts-morph, `src/modules/**`) + `check:arch` (archunit) and runs them with cwd `apps/api`.
- Deep Hono RPC per-endpoint inference beyond top-level route chaining is **out of scope** (touches `apps/api/src/modules/**` = SOP-gated follow-up).
- Frontend convention/arch parity gate is **out of scope** (own follow-up spec).
- Conventional Commits enforced; work stays on `feature/monorepo-setup` (already the active branch). Never commit `.env` or secrets.
- End every commit message with:
  `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`

## File Structure

**Created:**

- `.gitignore` (root) — root-level ignores (`.turbo/`, root `node_modules/`, belt-and-suspenders `**/.env`).
- `package.json` (root) — private, `workspaces`, turbo scripts, `prepare: lefthook install`.
- `turbo.json` — task graph.
- `tsconfig.base.json` — minimal shared compiler options.
- `lefthook.yml` (root) — unified gate.
- `scripts/check-commit-msg.ts`, `scripts/check-protected-branch.ts` — hoisted global hook scripts.
- `docs/conventions/**` — moved from `api/docs/conventions` (SOP source of truth).
- `.github/workflows/sop-gate.yml` — moved + rewritten for the monorepo.
- `packages/shared/{package.json,tsconfig.json,src/index.ts,src/index.test.ts}` — shared zod package.
- `apps/api/src/rpc.ts` — type-only `AppType` re-export.
- `apps/web/src/lib/api-client.ts` — typed Hono client.

**Modified:**

- `apps/api/package.json` — name `@erp/api`, `exports["./client"]`, `@erp/shared` dep, `check` script, remove `prepare`.
- `apps/api/src/app.ts` — chain the two top-level `.route()` mounts; export `AppType`.
- `apps/web/package.json` — name `@erp/web`, `@erp/shared` + `@erp/api` + `hono` deps, `typecheck`/`check`/`gate` scripts.
- `./CLAUDE.md`, `./.claude/CLAUDE.md`, `.agents/prompt.txt`, `.claude/prompt.txt` — path rewrites + factual fixes.
- `.agents/skills/**` — path rewrites (`api/…`→`apps/api/…`, `app/…`→`apps/web/…`).
- `.claude/skills/*` — replaced with symlinks into `.agents/skills`.

**Moved:** `api/` → `apps/api/`, `app/` → `apps/web/`, `api/.github` → `.github`, `api/docs/conventions` → `docs/conventions`, `api/scripts/check-commit-msg.ts` + `check-protected-branch.ts` → `scripts/`.

**Deleted:** `apps/web/.gemini` (identical to root `.gemini`), `apps/api/lefthook.yml`, per-app `bun.lock` + `node_modules`.

---

### Task 1: Root .gitignore + import existing code

**Files:**

- Create: `.gitignore`

- [ ] **Step 1: Write the root `.gitignore`**

```gitignore
# Root-level ignores. Nested apps/api & apps/web .gitignore files still apply
# within their trees (node_modules, .env, dist, etc.).
node_modules/
.turbo/
dist/
.output/
.DS_Store

# Belt-and-suspenders: never commit env secrets from anywhere.
**/.env
**/.env.*
!**/.env.example
```

- [ ] **Step 2: Confirm no secrets are staged-to-be**

Run: `git add -A --dry-run | grep -E "\.env($|\.)" | grep -v "\.env\.example" || echo "CLEAN"`
Expected: `CLEAN`

- [ ] **Step 3: Commit the gitignore, then import all existing files**

```bash
git add .gitignore
git commit -m "chore(monorepo): add root gitignore

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
git add -A
git commit -m "chore(monorepo): import existing api and app into repo

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

- [ ] **Step 4: Verify node_modules is not tracked**

Run: `git ls-files | grep -c "node_modules/" || echo 0`
Expected: `0`

---

### Task 2: Physical restructure to apps/\*

**Files:**

- Moved: `api/` → `apps/api/`, `app/` → `apps/web/`

- [ ] **Step 1: Create the workspace folders and move both projects**

```bash
mkdir -p apps packages
git mv api apps/api
git mv app apps/web
```

- [ ] **Step 2: Remove per-app lockfiles and node_modules (clean single-lockfile install later)**

```bash
rm -rf apps/api/node_modules apps/web/node_modules
git rm -q --cached apps/api/bun.lock apps/web/bun.lock 2>/dev/null || true
rm -f apps/api/bun.lock apps/web/bun.lock
```

- [ ] **Step 3: Verify the new layout**

Run: `ls apps && echo "---" && test -f apps/api/package.json && test -f apps/web/package.json && echo OK`
Expected:

```
api
web
---
OK
```

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "refactor(monorepo): move api and app into apps/

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: Root workspace + Turborepo config

**Files:**

- Create: `package.json` (root), `turbo.json`, `tsconfig.base.json`

**Interfaces:**

- Produces: root scripts `dev/build/typecheck/test/check/gate` → `turbo run *`; turbo tasks `typecheck/check/test/gate/build/dev`.

- [ ] **Step 1: Write root `package.json`**

```json
{
  "name": "erp-flamboyan",
  "private": true,
  "type": "module",
  "workspaces": ["apps/*", "packages/*"],
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "typecheck": "turbo run typecheck",
    "test": "turbo run test",
    "check": "turbo run check",
    "gate": "turbo run gate",
    "prepare": "lefthook install"
  },
  "devDependencies": {
    "turbo": "^2",
    "lefthook": "^2.1.9"
  }
}
```

- [ ] **Step 2: Write `turbo.json`**

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "typecheck": { "dependsOn": ["^typecheck"] },
    "check": { "dependsOn": ["^typecheck"] },
    "test": { "dependsOn": ["^typecheck"] },
    "gate": { "dependsOn": ["^typecheck"] },
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**", ".output/**"] },
    "dev": { "cache": false, "persistent": true }
  }
}
```

- [ ] **Step 3: Write `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2022",
    "skipLibCheck": true,
    "noEmit": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

- [ ] **Step 4: Install (links workspaces, creates single root lockfile)**

Run: `bun install`
Expected: completes; `apps/api`, `apps/web` appear as workspace packages; root `bun.lock` created.

- [ ] **Step 5: Verify turbo is available and sees packages**

Run: `bunx turbo run typecheck --dry=json 2>/dev/null | grep -c '"task": "typecheck"'`
Expected: a number ≥ 2 (api + web already have a `typecheck`/tsc script; shared added next task).

- [ ] **Step 6: Commit**

```bash
git add package.json turbo.json tsconfig.base.json bun.lock
git commit -m "feat(monorepo): add bun workspaces + turborepo config

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: packages/shared (zod source of truth)

**Files:**

- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`, `packages/shared/src/index.test.ts`

**Interfaces:**

- Produces: `@erp/shared` exporting `idParamSchema`, `IdParam`, `paginationQuerySchema`, `PaginationQuery`.

- [ ] **Step 1: Write `packages/shared/package.json`**

```json
{
  "name": "@erp/shared",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "check": "tsc --noEmit",
    "gate": "tsc --noEmit && bun test",
    "test": "bun test"
  },
  "dependencies": { "zod": "^4.4.3" },
  "devDependencies": { "typescript": "^6.0.3", "@types/bun": "latest" }
}
```

- [ ] **Step 2: Write `packages/shared/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "lib": ["ES2022"],
    "types": ["bun"],
    "noUncheckedIndexedAccess": true
  },
  "include": ["src/**/*.ts"]
}
```

- [ ] **Step 3: Write the failing test `packages/shared/src/index.test.ts`**

```ts
import { test, expect } from "bun:test";
import { idParamSchema, paginationQuerySchema } from "./index.ts";

test("idParamSchema accepts a valid uuid", () => {
  const r = idParamSchema.safeParse({
    id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
  });
  expect(r.success).toBe(true);
});

test("idParamSchema rejects a non-uuid", () => {
  const r = idParamSchema.safeParse({ id: "nope" });
  expect(r.success).toBe(false);
});

test("paginationQuerySchema applies defaults", () => {
  const r = paginationQuerySchema.parse({});
  expect(r).toEqual({ page: 1, pageSize: 20 });
});
```

- [ ] **Step 4: Run the test to confirm it fails (module missing)**

Run: `cd packages/shared && bun test`
Expected: FAIL — cannot resolve `./index.ts`.

- [ ] **Step 5: Write `packages/shared/src/index.ts`**

```ts
import { z } from "zod";

/** UUID path param, e.g. GET /resource/:id */
export const idParamSchema = z.object({
  id: z.guid(),
});
export type IdParam = z.infer<typeof idParamSchema>;

/** Standard pagination query with coercion + defaults. */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
```

- [ ] **Step 6: Run test + typecheck to confirm pass**

Run: `cd packages/shared && bun install && bun test && bun run typecheck`
Expected: 3 tests pass; typecheck exits 0.

- [ ] **Step 7: Commit**

```bash
git add packages/shared bun.lock
git commit -m "feat(shared): add @erp/shared zod schema package

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: Wire @erp/api + RPC AppType surface

**Files:**

- Modify: `apps/api/package.json`, `apps/api/src/app.ts`
- Create: `apps/api/src/rpc.ts`

**Interfaces:**

- Consumes: nothing new.
- Produces: package `@erp/api` with `exports["./client"] → ./src/rpc.ts`; `AppType` = `typeof routes` (top-level chained mounts).

- [ ] **Step 1: Rename the api package + add client export, shared dep, `check` script; drop `prepare`**

In `apps/api/package.json`:

- Change `"name": "api"` → `"name": "@erp/api"`.
- Add top-level `"exports": { "./client": "./src/rpc.ts" }`.
- Under `dependencies` add `"@erp/shared": "workspace:*"`.
- Under `scripts` add `"check": "bun run check:conventions && bun run check:arch"`.
- Remove the `"prepare": "lefthook install"` script (root owns hook install now).

- [ ] **Step 2: Chain the top-level routes in `apps/api/src/app.ts` and export `AppType`**

Find the two mount statements near the end of the file:

```ts
app.route("/api/auth", authRoute);
app.route("/api/app", appRoutes);
```

Replace them with a chained composition, keeping the default export:

```ts
const routes = app.route("/api/auth", authRoute).route("/api/app", appRoutes);

export type AppType = typeof routes;
```

Leave the existing `export default app;` at the bottom of the file unchanged.

- [ ] **Step 3: Create the type-only client entry `apps/api/src/rpc.ts`**

```ts
// Stable RPC surface for the frontend. Type-only re-export — importing this
// pulls NO runtime code (no Bun.serve, no Prisma) into the consumer.
export type { AppType } from "./app.js";
```

- [ ] **Step 4: Install + typecheck the api**

Run: `bun install && cd apps/api && bun run typecheck`
Expected: exits 0.

> Note: `bun install` must run at the repo root context (workspace resolution). If `cd apps/api` first, run `bun install` from root beforehand.

- [ ] **Step 5: Commit**

```bash
git add apps/api/package.json apps/api/src/app.ts apps/api/src/rpc.ts bun.lock
git commit -m "feat(api): rename to @erp/api and expose RPC AppType client entry

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: Wire @erp/web + typed Hono client

**Files:**

- Modify: `apps/web/package.json`
- Create: `apps/web/src/lib/api-client.ts`

**Interfaces:**

- Consumes: `AppType` from `@erp/api/client`; schemas from `@erp/shared`.
- Produces: `api` typed client (`export const api = hc<AppType>("/")`).

- [ ] **Step 1: Rename web package + add deps + scripts**

In `apps/web/package.json`:

- Change `"name": "app"` → `"name": "@erp/web"`.
- Under `dependencies` add:
  - `"@erp/shared": "workspace:*"`
  - `"@erp/api": "workspace:*"`
  - `"hono": "^4.12.25"`
- Under `scripts` add:
  - `"typecheck": "tsc --noEmit"`
  - `"check": "tsc --noEmit"`
  - `"gate": "tsc --noEmit && vitest run"`

- [ ] **Step 2: Create the typed client `apps/web/src/lib/api-client.ts`**

```ts
import { hc } from "hono/client";
import type { AppType } from "@erp/api/client";

// Base "/" — routes carry their own /api/* prefix and vite proxies /api → :3000
// (see apps/web/vite.config.ts). Same-origin keeps auth cookies working.
export const api = hc<AppType>("/");
```

- [ ] **Step 3: Install + typecheck the web app**

Run: `bun install && cd apps/web && bun run typecheck`
Expected: exits 0. The `@erp/api/client` type import must resolve (this validates the cross-package bundler↔nodenext type wiring from Task 5).

- [ ] **Step 4: If the `@erp/api/client` import fails to resolve**

Confirm `apps/api/package.json` has `"exports": { "./client": "./src/rpc.ts" }` and that `apps/web/node_modules/@erp/api` is a symlink (`ls -l apps/web/node_modules/@erp/`). Re-run `bun install` at root if the symlink is missing.

- [ ] **Step 5: Commit**

```bash
git add apps/web/package.json apps/web/src/lib/api-client.ts bun.lock
git commit -m "feat(web): rename to @erp/web and add typed Hono RPC client

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: Hoist SOP docs to root

**Files:**

- Moved: `apps/api/docs/conventions` → `docs/conventions`

- [ ] **Step 1: Move the conventions docs to the root**

```bash
mkdir -p docs
git mv apps/api/docs/conventions docs/conventions
```

- [ ] **Step 2: Verify the SOP rule file now resolves from the root `docs/` path**

Run: `test -f docs/conventions/sop-design-rules.md && echo OK`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "docs(monorepo): hoist SOP conventions to root docs/

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: Move + rewrite CI workflow

**Files:**

- Moved: `apps/api/.github` → `.github`
- Modify: `.github/workflows/sop-gate.yml`

- [ ] **Step 1: Move the workflow directory to the root**

```bash
git mv apps/api/.github .github
```

- [ ] **Step 2: Rewrite `.github/workflows/sop-gate.yml` for the monorepo**

```yaml
name: SOP Gate

# Enforces the backend SOP automatically on every push / PR to the main lines.
# Structural rules (ArchUnitTS) + semantic rules (R002-R007) + typecheck.
# Runs backend checks with the api workspace as the working directory.

on:
  push:
    branches: [dev, staging, main]
  pull_request:
    branches: [dev, staging, main]

jobs:
  sop-gate:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: apps/api
    steps:
      - uses: actions/checkout@v5

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: latest

      - name: Install dependencies (root workspace)
        working-directory: .
        run: bun install --frozen-lockfile

      - name: Generate Prisma client
        run: bunx prisma generate
        env:
          DATABASE_URL: postgresql://user:pass@localhost:5432/db

      - name: Convention linter (R002-R007)
        run: bun run check:conventions

      - name: Architecture tests (structural)
        run: bun run check:arch

      - name: Typecheck
        run: bun run typecheck
```

- [ ] **Step 3: Verify workflow moved and references apps/api**

Run: `test -f .github/workflows/sop-gate.yml && grep -q "working-directory: apps/api" .github/workflows/sop-gate.yml && echo OK`
Expected: `OK`

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "ci(monorepo): move SOP gate to root, run backend checks in apps/api

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 9: Hoist global hook scripts

**Files:**

- Moved: `apps/api/scripts/check-commit-msg.ts` → `scripts/check-commit-msg.ts`
- Moved: `apps/api/scripts/check-protected-branch.ts` → `scripts/check-protected-branch.ts`

- [ ] **Step 1: Move the two generic scripts to root `scripts/`**

```bash
mkdir -p scripts
git mv apps/api/scripts/check-commit-msg.ts scripts/check-commit-msg.ts
git mv apps/api/scripts/check-protected-branch.ts scripts/check-protected-branch.ts
```

- [ ] **Step 2: Confirm neither script has an api-relative path dependency**

Run: `grep -nE "apps/api|\.\./|import .*from \"\\.\\.?/" scripts/check-commit-msg.ts scripts/check-protected-branch.ts || echo "NO RELATIVE DEPS"`
Expected: `NO RELATIVE DEPS` (both are self-contained: argv + `git symbolic-ref`).

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "chore(monorepo): hoist commit-msg + protected-branch scripts to root

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 10: Unified root lefthook gate

**Files:**

- Create: `lefthook.yml` (root)
- Delete: `apps/api/lefthook.yml`

- [ ] **Step 1: Write the root `lefthook.yml`**

```yaml
# Unified monorepo gate. Mechanism is shared; content stays per-package
# (apps/api -> backend SOP conventions+arch; apps/web -> typecheck; shared -> typecheck).
# Emergency bypass: git commit --no-verify / git push --no-verify

pre-commit:
  jobs:
    - name: check-affected
      # Only the packages touched vs HEAD. Falls back to all packages on the
      # very first commit (no HEAD / no merge-base yet).
      run: |
        if git rev-parse --verify HEAD >/dev/null 2>&1; then
          bunx turbo run check --filter=...[HEAD]
        else
          bunx turbo run check
        fi

commit-msg:
  jobs:
    - name: conventional-commit
      run: bun scripts/check-commit-msg.ts {1}

pre-push:
  jobs:
    - name: protect-branches
      # Block direct push to main/staging/dev — PR-only.
      run: bun scripts/check-protected-branch.ts
    - name: gate
      # Heavier gate before code leaves the machine: conventions + arch + tsc (+ web tests).
      run: bunx turbo run gate
```

- [ ] **Step 2: Delete the old api-scoped hook file**

```bash
git rm apps/api/lefthook.yml
```

- [ ] **Step 3: Install hooks + verify**

Run: `bunx lefthook install && test -f .git/hooks/pre-commit && echo OK`
Expected: `OK`

- [ ] **Step 4: Smoke-test the pre-commit gate on a web change**

```bash
touch apps/web/src/lib/.gate-probe.ts
git add apps/web/src/lib/.gate-probe.ts
bunx lefthook run pre-commit
git reset -q apps/web/src/lib/.gate-probe.ts && rm -f apps/web/src/lib/.gate-probe.ts
```

Expected: lefthook runs `turbo run check`; the web `check` (tsc) executes and passes.

- [ ] **Step 5: Commit**

```bash
git add lefthook.yml
git commit -m "feat(monorepo): unified root lefthook gate (affected-only turbo)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 11: Rewrite instruction/config files

**Files:**

- Modify: `./CLAUDE.md`, `./.claude/CLAUDE.md`, `.agents/prompt.txt`, `.claude/prompt.txt`
- Delete: `apps/web/.gemini`

- [ ] **Step 1: Rewrite path refs in the two CLAUDE.md files**

```bash
# Root CLAUDE.md — backend SOP paths + frontend exemption path
sed -i '' 's#api/src/modules/\*\*#apps/api/src/modules/**#g; s#Frontend (`app/`, `web/`)#Frontend (`apps/web/`)#g' CLAUDE.md
# .claude/CLAUDE.md — backend SOP path (docs/conventions ref is already correct post-hoist)
sed -i '' 's#api/src/modules/\*\*#apps/api/src/modules/**#g' .claude/CLAUDE.md
```

- [ ] **Step 2: Fix the false Bun-template claims in `./CLAUDE.md`**

Open `./CLAUDE.md`. In the `## APIs` section, replace the two lines that contradict the real stack:

Replace:

```
- `bun:sqlite` for SQLite. Don't use `better-sqlite3`.
- `Bun.redis` for Redis. Don't use `ioredis`.
- `Bun.sql` for Postgres. Don't use `pg` or `postgres.js`.
```

With:

```
- Postgres access goes through **Prisma 7** with `@prisma/adapter-pg` (`pg`). Do not swap this for `Bun.sql`.
- Redis / queues use **ioredis + BullMQ** in `apps/api`. Do not swap this for `Bun.redis`.
```

In the `## Frontend` section, replace the opening line:

```
Use HTML imports with `Bun.serve()`. Don't use `vite`. HTML imports fully support React, CSS, Tailwind.
```

With:

```
The frontend (`apps/web`) uses **Vite 8 + TanStack Start + React 19**. Do not replace Vite with Bun HTML imports.
```

- [ ] **Step 3: Rewrite the stale absolute paths in the prompt files**

```bash
# .agents/prompt.txt — points at old /Documents/api plans+specs
sed -i '' 's#/Users/flamboyan/Documents/api/docs#/Users/flamboyan/Documents/ERP-FLAMBOYAN/apps/api/docs#g' .agents/prompt.txt
# .claude/prompt.txt — conventions moved to root docs/, _temp stays under apps/api
sed -i '' 's#/Users/flamboyan/Documents/api/docs/conventions#/Users/flamboyan/Documents/ERP-FLAMBOYAN/docs/conventions#g; s#/Users/flamboyan/Documents/api/_temp#/Users/flamboyan/Documents/ERP-FLAMBOYAN/apps/api/_temp#g' .claude/prompt.txt
```

- [ ] **Step 4: Delete the duplicate gemini config (root `.gemini` is identical, kept)**

```bash
git rm -r apps/web/.gemini
```

- [ ] **Step 5: Verify no stale refs remain in these files**

Run: `grep -REn "Documents/api/|\bapi/src/modules|Don't use .vite.|Don't use .pg.|Don't use .ioredis." CLAUDE.md .claude/CLAUDE.md .agents/prompt.txt .claude/prompt.txt || echo "CLEAN"`
Expected: `CLEAN`

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "docs(monorepo): rewrite config paths + fix false CLAUDE.md stack claims

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 12: Rewrite skill paths + dedupe via symlinks

**Files:**

- Modify: `.agents/skills/**` (path rewrites)
- Modify: `.claude/skills/*` (replace 22 dirs with symlinks)

- [ ] **Step 1: Rewrite path references in the canonical `.agents/skills` tree (most-specific first)**

```bash
FILES=$(grep -rlE "api/(docs|src|scripts|prisma)|(^|[^a-z])app/" .agents/skills 2>/dev/null)
for f in $FILES; do
  sed -i '' \
    -e 's#api/docs/conventions#docs/conventions#g' \
    -e 's#api/docs#apps/api/docs#g' \
    -e 's#api/src#apps/api/src#g' \
    -e 's#api/scripts#apps/api/scripts#g' \
    -e 's#api/prisma#apps/api/prisma#g' \
    -e 's#\bapp/#apps/web/#g' \
    "$f"
done
```

- [ ] **Step 2: Verify no unmigrated `api/src` or bare `app/` refs remain in skills**

Run: `grep -rnE "(^|[^s])api/src|(^|[^s/])\bapp/" .agents/skills | grep -v "apps/" || echo "CLEAN"`
Expected: `CLEAN` (all now read `apps/api/...` / `apps/web/...`).

- [ ] **Step 3: Replace each `.claude/skills` domain dir with a symlink into `.agents/skills`**

```bash
cd .claude/skills
for d in */; do
  name="${d%/}"
  [ -e "../../.agents/skills/$name" ] || { echo "MISSING canonical: $name"; continue; }
  rm -rf "$name"
  ln -s "../../.agents/skills/$name" "$name"
done
cd ../..
```

- [ ] **Step 4: Verify symlinks resolve to updated content**

Run: `ls -l .claude/skills | grep -c '\->'` (expect `22`), then
`grep -q "apps/api/src" .claude/skills/backend-service/SKILL.md && echo "RESOLVES"`
Expected: `22` and `RESOLVES`.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore(skills): rewrite paths in .agents/skills, symlink .claude/skills

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 13: Full monorepo verification

**Files:** none (verification + fixups only)

- [ ] **Step 1: Clean install from the single root lockfile**

Run: `rm -rf node_modules apps/*/node_modules packages/*/node_modules && bun install`
Expected: completes; workspace symlinks recreated under `node_modules/@erp/`.

- [ ] **Step 2: Typecheck the whole graph (topo-ordered by turbo)**

Run: `bunx turbo run typecheck`
Expected: `@erp/shared`, `@erp/api`, `@erp/web` all pass. Ordering: shared → api → web.

- [ ] **Step 3: Run the affected-independent `check` gate (no DB required)**

Run: `bunx turbo run check`
Expected: `apps/api` runs `check:conventions` + `check:arch` (green); `apps/web` + `@erp/shared` run tsc (green).

> `apps/api`'s full `bun test` suite needs a Postgres/Redis test DB (pre-existing, see `apps/api/package.json` `test:setup`) and is intentionally NOT part of this verification. `@erp/shared` `bun test` runs standalone.

- [ ] **Step 4: Verify the shared package tests still pass standalone**

Run: `cd packages/shared && bun test`
Expected: 3 pass.

- [ ] **Step 5: Global residual-path sweep**

Run: `grep -rlE "(^|[^s])api/src|(^|[^s/])\bapp/src" .agents .claude CLAUDE.md .claude/CLAUDE.md docs 2>/dev/null | grep -v node_modules || echo "CLEAN"`
Expected: `CLEAN`.

- [ ] **Step 6: Confirm hooks fire end-to-end**

Run: `bunx lefthook run pre-commit`
Expected: `turbo run check` executes with no staged changes (turbo no-ops or runs cached) and exits 0.

- [ ] **Step 7: Commit any fixups**

```bash
git add -A
git commit -m "chore(monorepo): finalize verification fixups

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>" || echo "nothing to commit"
```

---

## Self-Review Notes

- **Spec §6 (shared, no build):** Task 4. **§7 (RPC AppType):** Tasks 5–6 (with the documented top-level-chaining limitation from Global Constraints). **§8 (turbo):** Task 3 + per-package scripts in Tasks 4–6. **§9 (unified hooks):** Task 10 + Task 9 (hoisted scripts). **§10 (docs/config/skills):** Tasks 7, 11, 12. **§11 (FE parity deferred):** honored — no FE rule authoring here. **§12 migration order:** Tasks 1–13 (git already initialized during brainstorm, so the plan commits per task instead of a single `git init` step). **§14 risks:** cross-package type import (Task 6 Step 4 fallback), no-HEAD filter (Task 10 fallback), residual paths (Tasks 12/13 sweeps), symlink resolution (Task 12 Step 4).
- **Type consistency:** `AppType` defined in `apps/api/src/app.ts` (Task 5), re-exported via `apps/api/src/rpc.ts`, consumed in `apps/web/src/lib/api-client.ts` (Task 6) — names/paths match. `@erp/shared` exports (`idParamSchema`/`paginationQuerySchema`) match between `index.ts` and `index.test.ts`.
- **Deviation from spec §9:** prettier dropped from the pre-commit hook — it is not an installed dependency in either project and was not in the original api hook. Adding it would be scope creep with a missing-dependency failure. Recorded here intentionally.
