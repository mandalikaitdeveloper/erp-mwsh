# Dependencies, Type Checking, and Build Config

Add a package only to the workspace that uses it, with `bun add` (G15). Run `bun audit` after a
dependency change (S08). CI installs with `bun install --frozen-lockfile`, so commit `bun.lock`.

## Root `package.json`

- `packageManager: "bun@1.3.14"`. `bun run check:bun` (`scripts/check-bun-version.ts`) fails on
  another Bun version; the API `test` script runs it first.
- Workspaces: `apps/*`, `packages/*`. Turbo runs the package tasks.
- Root scripts: `gate` (check:bun + `turbo run gate`), `check`, `test`, `typecheck`, `build`,
  `check:parity`, `check:workflow`, `check:security`, `test:scripts`, `typecheck:scripts`.

## `apps/api/package.json` — runtime dependencies

| Package | Use |
|---|---|
| `hono` | HTTP framework, middleware, validator, RPC types |
| `@prisma/client`, `@prisma/adapter-pg`, `pg` | Prisma 7 on a `pg` Pool (`src/config/prisma.ts`) |
| `prisma` (dev) | CLI: `migrate`, `generate`, `validate` |
| `zod` | Validation; schemas come from `@erp/shared` |
| `@erp/shared` (`workspace:*`) | Wire contract, enums, permission registry |
| `bullmq`, `ioredis` | Queues and Redis |
| `paseto` | PASETO v3.local tokens (`src/lib/paseto.ts`) |
| `envalid` | `src/config/env.ts` |
| `winston` | `src/lib/logger.ts` |
| `exceljs`, `csv-parse` | CSV/XLSX export and import parsing |
| `googleapis` | Google Sheets mirror (`src/lib/google-sheets.ts`) |
| `sharp` | Image processing (`src/lib/image.ts`) |
| `slugify`, `uuid`, `fast-xml-parser` | Slugs, ids, XML parsing |
| `archunit`, `ts-morph` (dev) | Architecture tests and the convention linter |

S3 uses Bun's built-in `S3Client` (`src/lib/s3.ts`); do not add an AWS SDK.

## `packages/shared/package.json`

- Depends only on `zod`. Exports `"./*": "./src/*.ts"`, so consumers import
  `@erp/shared/<path>/<file>` without a build step.
- Scripts: `check:conventions` (R009), `typecheck`, `check`, `gate` (conventions + tsc + `bun test`).
- Never add a server package or `@prisma/client`: `apps/web` imports this package.

## TypeScript config

`apps/api/tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `useUnknownInCatchVariables`,
`module`/`moduleResolution: nodenext`, `target: ES2022`, `types: ["bun"]`, `noEmit`.
`tsconfig.build.json` emits `dist/` for the RPC declarations. Never relax these flags (G05).

## `turbo.json`

```json
{
  "tasks": {
    "typecheck": { "dependsOn": ["^build"], "outputs": [] },
    "check":     { "dependsOn": ["^build"], "outputs": [] },
    "test":      { "dependsOn": ["^build"], "outputs": [] },
    "gate":      { "dependsOn": ["^build"], "outputs": [] },
    "build":     { "dependsOn": ["^build"], "outputs": ["dist/**", ".output/**"] },
    "dev":       { "cache": false, "persistent": true },
    "@erp/api#test": { "dependsOn": ["^build"], "outputs": [], "cache": false }
  }
}
```

`apps/web` depends on `@erp/api` and `@erp/shared`, so `bunx turbo run typecheck --filter=@erp/web`
builds `@erp/api` first and the web typecheck sees the current route types (H06).
The API test task is never cached: it depends on the database.

## CI (`.github/workflows/sop-gate.yml`)

| Job | Runs |
|---|---|
| `sop-gate` | `bun install --frozen-lockfile`, `bunx prisma generate`, `check:workflow`, `test:scripts`, `typecheck:scripts`, `bunx turbo run gate`, `check-parity.ts --strict` |
| `SECURITY QUALITY` | `bun run check:security` against the PR base |
| `backend-integration` | Postgres 16 + Redis 7 services, `test:setup`, `bun run test` in `apps/api` |
| `frontend-ui` | `bun run test:ui` in `apps/web` |
| `backend-migration` | Disposable Postgres, `prisma migrate deploy`, `bun run test:migration` |

A new required environment variable for tests goes into the `env:` block of the job that needs it.
