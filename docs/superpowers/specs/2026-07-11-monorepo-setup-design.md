# Monorepo Setup — Design Spec

- **Date:** 2026-07-11
- **Status:** Approved (brainstorm), pending implementation plan
- **Scope:** Convert the two independent projects (`api/`, `app/`) into a single Bun + Turborepo monorepo with a shared BE↔FE type/schema layer, unified git hooks, and consolidated docs/config/skills.

---

## 1. Goals

1. One repository, one lockfile, one install.
2. A shared package so backend and frontend reuse the same zod schemas and inferred types.
3. End-to-end type safety on the API contract via Hono RPC (`hc<AppType>`).
4. A single git-hook gate that enforces both sides (backend SOP unchanged, frontend typecheck + tests).
5. Consolidated docs, agent-config, and skills — one source of truth, correct paths.

## 2. Non-Goals

- Authoring frontend convention/arch rules (parity gate). Engine is reusable; rules are a **separate follow-up spec** (see §11).
- Rewriting business logic in `apps/api/src/modules/**` or `apps/web/src`. This is a restructure, not a feature change.
- Changing runtimes: `api` stays Bun+Hono, `web` stays Vite+React/TanStack.

## 3. Current State (facts gathered)

- **No git repository** anywhere (root, `api/`, `app/`). `api/lefthook.yml` + `prepare: lefthook install` assume git that does not yet exist.
- Both sides use **Bun** (`bun.lock` each), **zod 4.4.3**, **TypeScript 6**.
- `api`: `moduleResolution: NodeNext`, `types: ["bun"]`, Hono + Prisma + BullMQ. package name `"api"`.
- `app`: `moduleResolution: bundler`, `verbatimModuleSyntax`, Vite 8 + React 19 + TanStack Start/Router/Query, vitest. package name `"app"`. Already depends on `@hookform/resolvers` + zod (forms).
- `api/scripts/check-conventions.ts` is a **generic ts-morph rule runner** (`--rule Rxxx`, rules from `scripts/conventions/`, target `src/modules/**`). Path is **cwd-relative** → stays valid when run with cwd `apps/api`.
- Backend arch tests: archunit `.arch.test.ts` under `api/src/test/arch/` (layers, dependencies, naming, queue, slices).
- Skills exist in **two byte-identical copies**: `.agents/skills` (39, superset incl. process skills) and `.claude/skills` (22, domain subset).
- SOP docs at `api/docs/conventions/` (`sop-design-rules.md`, `check-conventions.md`, `architecture-tests.md`), referenced by `./CLAUDE.md`, `./.claude/CLAUDE.md`, and skills. ~180 references to `api/src` across skills/docs/config.
- **Defect in `./CLAUDE.md`:** Bun-template advice states "Don't use vite / pg / ioredis" — but `web` uses Vite and `api` depends on `pg` + `ioredis`. Actively misleads agents; corrected in this pass.

## 4. Target Layout

```
erp-flamboyan/
├── package.json            # private; workspaces + turbo scripts + lefthook prepare
├── turbo.json              # task graph
├── tsconfig.base.json      # minimal shared compilerOptions (target/lib/strict)
├── lefthook.yml            # root-installed, unified gate
├── bun.lock                # single lockfile
├── .github/workflows/      # moved from api/.github, cwd apps/api or turbo filters
├── scripts/                # global scripts (commit-msg, protected-branch)
├── docs/
│   ├── conventions/        # SOP source of truth (moved from api/docs/conventions)
│   └── superpowers/specs/  # this spec + future specs
├── .agents/skills/         # canonical skills (39)
├── .claude/skills/         # 22 symlinks → ../../.agents/skills/<name>
├── .gemini/                # single gemini config (merged root + app copy)
├── apps/
│   ├── api/                # was api/ — internals unchanged; exposes ./client type entry
│   │   ├── docs/           # app-specific: AUTH, DATABASE, ERROR_HANDLING, auth/, postman/, lib/, application/
│   │   ├── scripts/conventions/  # backend rule engine + rules (stays)
│   │   └── src/test/arch/  # backend arch tests (stays)
│   └── web/                # was app/ — internals unchanged
│       ├── docs/           # stays (superpowers/)
│       └── AGENTS.md       # auto-generated (TanStack intent), moves with web
└── packages/
    └── shared/             # NEW — zod schemas (source of truth) + z.infer types
```

**Package names:** `@erp/shared`, `@erp/api`, `@erp/web`.

## 5. Dependency Graph

```
@erp/shared ─┬─► @erp/api   (validates with shared zod; exports AppType)
             └─► @erp/web   (zod forms from shared + hc<AppType> client)

@erp/api ──type-only──► @erp/web   (imports `type { AppType }` only)
```

The one accepted coupling: `@erp/web` type-depends on `@erp/api`. **Contained** by importing only `type { AppType }` from a single stable entry — no runtime import, no Prisma/Hono values cross the boundary.

## 6. Shared Package (`packages/shared`)

- **No build step.** Exports source `.ts`; Bun runs TS, Vite bundles TS, tsc resolves types from source.

```jsonc
// packages/shared/package.json
{ "name": "@erp/shared", "type": "module", "exports": { ".": "./src/index.ts" } }
```

- Content: pure zod schemas + `z.infer` types. Runtime-agnostic. **No Prisma client types, no Hono values** leak to the frontend.
- Consumers: `api` validates request bodies with these schemas; `web` feeds them to `zodResolver` in react-hook-form and derives DTO types.

## 7. RPC Wiring (Hono `AppType`)

Load-bearing: wrong wiring breaks `web` typecheck.

```jsonc
// apps/api/package.json — expose a type-only, source-level client entry
"exports": {
  ".": "./src/server.ts",
  "./client": { "types": "./src/rpc.ts" }
}
```

```ts
// apps/api/src/rpc.ts — stable surface; insulates web from api internals
export type AppType = typeof routes;
```

```ts
// apps/web — TYPE-only import, no runtime coupling
import type { AppType } from "@erp/api/client";
const client = hc<AppType>(import.meta.env.VITE_API_URL);
```

```jsonc
// apps/web/package.json
"dependencies": { "@erp/shared": "workspace:*", "@erp/api": "workspace:*" }
```

**Risk:** `web` (bundler resolution) importing types from `api` (nodenext). Mitigated by the `exports` → `types` map pointing at source; the specifier hides the extension so nodenext resolves cleanly. If web typecheck fails on this import, that is the first place to look.

## 8. Tooling — Turborepo

```jsonc
// turbo.json
{ "tasks": {
  "typecheck": { "dependsOn": ["^typecheck"] },
  "check":     { "dependsOn": ["^typecheck"] },   // api→conventions+arch; web/shared→typecheck
  "test":      { "dependsOn": ["^typecheck"] },
  "gate":      { "dependsOn": ["^typecheck"] },   // check + tsc + test
  "build":     { "dependsOn": ["^build"], "outputs": ["dist/**"] },  // web = real output
  "dev":       { "cache": false, "persistent": true }
}}
```

Per-package `check` script:
- `apps/api`: `check:conventions && check:arch` (unchanged).
- `apps/web`: `tsc --noEmit && vitest run`.
- `packages/shared`: `tsc --noEmit`.

**Root `package.json`:** `workspaces: ["apps/*","packages/*"]`; scripts `dev/build/typecheck/test/check/gate` → `turbo run *`; `prepare: lefthook install`. Single root `bun.lock`; delete per-app locks.

## 9. Unified Git Hooks (root `lefthook.yml`)

Unified **mechanism**; **domain-specific content** stays per package.

- `pre-commit`: `turbo run check --filter=...[HEAD]` (affected-only) + prettier.
  - **First-commit fallback:** when no `HEAD` exists, run `turbo run check` (all) — the affected filter has no merge-base yet.
- `commit-msg`: `bun scripts/check-commit-msg.ts {1}` (conventional commits) — script **hoisted to root `scripts/`**.
- `pre-push`:
  - `bun scripts/check-protected-branch.ts` (block direct push to main/staging/dev) — **hoisted to root `scripts/`**.
  - `turbo run gate --filter=...[@{push}]` (adds tsc + tests before code leaves the machine).

Backend SOP (conventions R002–R007 + arch tests) is preserved verbatim as `apps/api`'s `check`/`gate` content — still backend-scoped by design. Frontend is enforced via `apps/web`'s `check` (typecheck + vitest).

## 10. Docs / Config / Skills Consolidation

**Docs (hybrid hoist):**
- Move `api/docs/conventions/` → root `docs/conventions/` (cross-cutting SOP).
- App-specific api docs (AUTH, DATABASE, ERROR_HANDLING, auth/, postman/, lib/, application/) move with api → `apps/api/docs/`.
- `app/docs/` moves with web → `apps/web/docs/`.

**Config / instruction files (path rewrites `api/`→`apps/api/`, `app/`→`apps/web/`):**
- `./CLAUDE.md` — fix path refs **and** remove false Bun-template claims (vite/pg/ioredis); point SOP ref at `docs/conventions/sop-design-rules.md`.
- `./.claude/CLAUDE.md` — update `api/src/modules/**` and `docs/conventions/` refs.
- `.agents/prompt.txt`, `.claude/prompt.txt` — path rewrites.
- `.gemini/config.yaml` + `app/.gemini/config.yaml` → single root `.gemini/`.
- ~180 `api/src` refs inside skills → `apps/api/src` (scripted rewrite; done once in canonical `.agents/skills`).

**Skills dedup:** canonical = `.agents/skills` (39). Replace each of the 22 domain dirs in `.claude/skills` with a symlink to the `.agents` copy. Path rewrites applied once in `.agents/skills`; symlinks inherit. Process skills stay `.agents`-only (Claude Code loads those from the superpowers plugin). Claude Code's visible skill set is unchanged; duplication removed; single edit point.

## 11. Frontend Parity Roadmap (deferred — own spec)

The backend convention engine (`check-conventions.ts` + `scripts/conventions/*` + archunit tests) is **reusable**: generic ts-morph runner, pluggable rule interface `{ id, check(project) }`. A future spec will author FE-specific rules (component layering, query-hook boundaries, schema-dto) and wire `apps/web`'s `check:conventions` + `check:arch` into the same hook — no rework of §9. **Not built in this pass.** The `frontend-*` skills remain advisory until then.

## 12. Migration Order (no git yet → plain `mv`)

1. `mkdir apps packages`; `mv api apps/api`; `mv app apps/web`.
2. Scaffold `packages/shared`, root `package.json`, `turbo.json`, `tsconfig.base.json`.
3. Hoist docs → root `docs/`; move CI → root `.github/`; move generic scripts → root `scripts/`.
4. Rewrite path refs in configs + skills; symlink `.claude/skills` domain dirs → `.agents/skills`; fix `./CLAUDE.md` false claims; merge `.gemini`.
5. Rename packages (`app`→`@erp/web`, `api`→`@erp/api`, add `@erp/shared`); add workspace deps + api `./client` exports.
6. `git init` at root; `bun install`; `lefthook install`.
7. Verify: `turbo run typecheck test check` green; `web` RPC import resolves; hooks fire.

## 13. Testing / Verification

- `bun install` at root links all workspaces (symlinks in `node_modules`).
- `turbo run typecheck` passes in topo order (shared → api → web).
- `turbo run test` runs `bun test` (api), `vitest run` (web), `bun test` (shared).
- `turbo run check` runs backend SOP (api) + typecheck (web/shared).
- Manual: a shared zod schema imported and used in both an api route and a web form; `hc<AppType>` call type-checks end to end.
- Hooks: staged change in `apps/web` triggers web `check` only (affected filter); staged change in `apps/api` triggers backend SOP.

## 14. Risks

| Risk | Mitigation |
|---|---|
| Cross-package type import (web bundler ↔ api nodenext) fails | `exports`→`types` map at source; test `web` typecheck first |
| RPC coupling slows/breaks web typecheck on api internal churn | `AppType` behind stable `src/rpc.ts` surface; only type-only import |
| Affected filter has no merge-base (first commit) | Fallback to `turbo run check` (all) when no HEAD |
| ~180 path refs missed in rewrite | Scripted rewrite + grep verification for residual `api/src`/`app/` |
| Skill symlinks break on non-macOS / some git configs | Fallback plan: keep copies + sync script (documented alternative) |
| Prisma/Hono types leaking to FE via shared | Shared holds zod only; lint/review boundary |

## 15. SOP Compliance

**N/A for backend SOP design gate.** This spec restructures repository layout, tooling, and hooks; it does **not** add or modify business logic under `apps/api/src/modules/**`. Backend SOP checks (conventions R002–R007, arch tests) are preserved verbatim and continue to run with cwd `apps/api`. Any future work that touches module internals will carry its own SOP Compliance section per `docs/conventions/sop-design-rules.md`.
