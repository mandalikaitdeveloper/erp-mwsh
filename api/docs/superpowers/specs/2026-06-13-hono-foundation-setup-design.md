# Hono Foundation Setup — ERP Mandalika API

**Date:** 2026-06-13
**Scope:** Foundation/boilerplate only — server, config, middleware, worker, logger, shared types. No business modules.

---

## 1. Goals

- Scaffold `src/` foundation sehingga `backend-dev-flow` bisa langsung drop modul baru tanpa setup ulang
- Upgrade semua deps ke versi terbaru
- Multi-queue BullMQ worker siap pakai
- Fail-fast env validation on startup
- PASETO auth skeleton (types + placeholder) — implementasi saat modul `auth` dibangun

## 2. Directory Structure

```
src/
  server.ts                  # Bun.serve() + Hono app + middleware mount + route registry
  worker.ts                  # BullMQ worker entry — inline multi-queue registry
  config/
    env.ts                   # envalid schema → exported `env` (typed, validated)
    prisma.ts                # PrismaClient singleton (@prisma/adapter-pg)
    redis.ts                 # ioredis singleton (shared by rate-limiter + BullMQ)
  lib/
    logger.ts                # Winston instance (Console dev | File JSON prod)
    errors.ts                # AppError + HTTP error subclasses
  middleware/
    cors.ts                  # @hono/cors, values from env
    rate-limit.ts            # Sliding window via Redis, key = ratelimit:{ip}
    auth.ts                  # PASETO skeleton: RequestUser type + verifyToken placeholder
    error-handler.ts         # Global Hono onError → AppError → JSON, unknown → 500
  queues/
    example.processor.ts     # Template BullMQ processor — copy for new queues
  modules/
    application/             # Empty — populated via backend-dev-flow
    auth/                    # Empty — populated via backend-dev-flow
  types/
    index.ts                 # RequestUser, ApiResponse<T>, PaginatedResponse<T>
scripts/
  sync-postman.ts            # Stub
  check-conventions.ts       # Stub
  gen-feature.ts             # Stub
```

## 3. Layer Details

### 3.1 Config Layer

**`env.ts`**

- Uses `envalid` to validate all env vars from `.env.example`
- Exports single `env` object — typed, no `process.env` access elsewhere
- App throws on startup if any required var is missing or invalid (fail-fast)

**`prisma.ts`**

- `PrismaClient` with `@prisma/adapter-pg` (connection pool via `pg`)
- Global singleton — reused across all modules

**`redis.ts`**

- `ioredis` singleton — shared by `middleware/rate-limit.ts` and `src/worker.ts`
- Config from `env.REDIS_HOST`, `env.REDIS_PORT`, `env.REDIS_PASSWORD`, `env.REDIS_DB`

### 3.2 Server Layer

**`server.ts`** middleware mount order:

1. Logger (request/response timing)
2. CORS
3. Rate limiter
4. Module routes (imported from `src/modules/`)
5. `onError` → `error-handler.ts`
6. `notFound` → 404 JSON

**`middleware/cors.ts`** — `@hono/cors` with values from `env.CORS_ORIGINS`, `env.CORS_METHODS`, `env.CORS_ALLOWED_HEADERS`, `env.CORS_EXPOSED_HEADERS`, `env.CORS_MAX_AGE`

**`middleware/rate-limit.ts`** — sliding window, Redis key `ratelimit:{ip}`, hardcoded limits per environment

**`middleware/auth.ts`** — skeleton only:

```ts
export type RequestUser = { id: string; role: string; email: string };
export async function verifyToken(token: string): Promise<RequestUser> {
    throw new Error("Not implemented");
}
export const authenticate: MiddlewareHandler = async (c, next) => {
    // extract Bearer → verifyToken → set c.set('user', user)
};
```

**`lib/errors.ts`**:

- `AppError extends Error` — `statusCode: number`, `code: string`
- Subclasses: `NotFoundError` (404), `UnauthorizedError` (401), `ForbiddenError` (403), `ValidationError` (422)

**`middleware/error-handler.ts`** — catches `AppError` → `{ success: false, message, code }`. Unknown → 500.

### 3.3 Worker Layer

**`worker.ts`** — inline registry, multi-queue ready:

```ts
const workers: Worker[] = [];

function registerQueue(name: string, processor: Processor) {
    workers.push(new Worker(name, processor, { connection: redis }));
}

registerQueue("example", exampleProcessor);
// registerQueue('export-csv', exportCsvProcessor)

process.on("SIGTERM", async () => {
    await Promise.all(workers.map((w) => w.close()));
});
```

**`queues/example.processor.ts`** — template with error handling + logger. Blueprint for new processors.

### 3.4 Shared Types

**`types/index.ts`**:

```ts
export type RequestUser = { id: string; role: string; email: string };
export type ApiResponse<T> =
    | { success: true; data: T }
    | { success: false; message: string; code: string };
export type PaginatedResponse<T> = ApiResponse<{
    items: T[];
    total: number;
    page: number;
    limit: number;
}>;
```

### 3.5 Logger

**`lib/logger.ts`** — Winston:

- Dev: `Console` transport, colorized
- Production: `File` transport, JSON format
- Level from `env.LOG_LEVEL`
- Single export `logger`

## 4. package.json

All deps upgraded to latest stable. Key versions at time of design:

| Package                                 | Target       |
| --------------------------------------- | ------------ |
| `hono`                                  | latest       |
| `@prisma/client` + `@prisma/adapter-pg` | latest       |
| `bullmq`                                | latest       |
| `ioredis`                               | latest       |
| `paseto`                                | latest       |
| `zod`                                   | latest (v4+) |
| `envalid`                               | latest       |
| `winston`                               | latest       |
| `uuid`                                  | latest       |
| `csv-parse`                             | latest       |
| `exceljs`                               | latest       |
| `sharp`                                 | latest       |
| `googleapis`                            | latest       |
| `slugify`                               | latest       |
| `pg`                                    | latest       |

## 5. tsconfig.json

**No changes** — user's existing config is correct for Bun backend:

- `module: "nodenext"` + `moduleResolution: "NodeNext"`
- `target: "ES2022"`, `lib: ["ES2022", "DOM"]`
- `noUncheckedIndexedAccess: true`, `useUnknownInCatchVariables: true`
- `types: ["bun"]`

## 6. Scripts

| Script              | Command                                |
| ------------------- | -------------------------------------- |
| `dev`               | `bun --hot src/server.ts`              |
| `start`             | `bun src/server.ts`                    |
| `worker`            | `bun src/worker.ts`                    |
| `worker:dev`        | `bun --hot src/worker.ts`              |
| `typecheck`         | `tsc --noEmit`                         |
| `test`              | `NODE_ENV=test bun test --serial`      |
| `postman:validate`  | `bun scripts/sync-postman.ts validate` |
| `postman:push`      | `bun scripts/sync-postman.ts push`     |
| `check:conventions` | `bun scripts/check-conventions.ts`     |
| `gen:feature`       | `bun scripts/gen-feature.ts`           |

## 7. Out of Scope

- PASETO token generation/verification (implementasi saat modul `auth` dibangun)
- Business logic modules (`application/`, `auth/`)
- Prisma schema / migrations
- Script implementations (`sync-postman`, `check-conventions`, `gen-feature`)
- Testing setup per-module

## 8. Security Considerations

- `env.ts` fail-fast: secrets tidak pernah `undefined` at runtime
- CORS configured explicitly — no wildcard origins
- Rate limiter on all routes by default — opt-out per route if needed
- Auth skeleton: `authenticate` middleware throws if `verifyToken` not implemented — safe default
- Redis connection: password from env, not hardcoded
- `/security-review` wajib dijalankan setelah implementasi selesai
