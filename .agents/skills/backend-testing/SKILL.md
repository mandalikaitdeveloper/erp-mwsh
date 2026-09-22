---
name: backend-testing
description: Use when writing or fixing backend tests in ERP Flamboyan with `bun test` — unit tests for service business logic and integration tests for routes via `app.request()` Hono full-flow. Real Postgres test DB + real Redis, reset via `src/test/preload.ts`/`setup.ts` (NOT mocked) — see `resetDatabase()`/`flushRedis()`. Test env comes from `apps/api/.env.test` (Bun loads it automatically). Triggers on bun:test, mock(), bunfig.toml preload, .env.test/NODE_ENV=test/DATABASE_URL/REDIS_DB questions.
---

# Backend — Testing (bun test)

Runtime: **Bun**. Use `bun test` (not vitest/jest). Import from `bun:test`, not `vitest`. Mock with `mock()` from `bun:test`, not `vi.fn()`.

## Folder structure

```
apps/api/src/
├── modules/application/[feature]/    ← source
└── test/[feature]/
    ├── [feature].service.test.ts     ← unit: business logic
    └── [feature].routes.test.ts      ← integration: HTTP endpoints
```

## Global setup (`src/test/preload.ts` + `src/test/setup.ts`)

Loaded via `bunfig.toml` preload. **Real Postgres test DB + real Redis — NOT mocked.**
`preload.ts`'s `beforeAll`/`afterAll` call `resetDatabase()` (real `prisma` deletes —
supplier/RM/FG/issuance/account/etc. — then reseeds `superadmin`/`staff` positions
and `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` accounts) and `flushRedis()` (real
`redisClient.flushdb()`). `env` is real too — see **Test environment file** below.

## Test environment file (`apps/api/.env.test`)

**`bun test` always forces `NODE_ENV=test` and loads `apps/api/.env.test`, whose
values override `.env`. This is Bun's built-in behavior — no dotenv, no flag, no
`NODE_ENV=test` prefix required.**

That file is the isolation boundary for the backend suite:

| Var | `.env` (dev) | `.env.test` | Why it matters |
|---|---|---|---|
| `DATABASE_URL` | `flamboyan` | `flamboyan_test` | `resetDatabase()` issues real deletes — pointing at dev DB wipes dev data |
| `REDIS_DB` | `1` | `2` | `flushRedis()` calls real `flushdb()` — a shared index wipes dev cache/sessions |
| `*_SHEET_SYNC_ENABLED` | per-env | `false` | no live Google API calls from tests |

**Rules:**
- `.env.test` is gitignored (`**/.env.*`). A fresh clone has no test DB creds —
  `config/env.ts` (envalid) fails fast when `DATABASE_URL` is absent. That's by
  design so CI can't silently run against nothing. Create `.env.test` locally
  from `.env.example` with the `_test` database and a distinct `REDIS_DB`.
- Don't add `NODE_ENV=test` to ad-hoc `bun test` invocations expecting it to
  change which env file loads — it already loads. The prefix in `package.json`'s
  `test` script is harmless redundancy; leave it, don't copy the habit.
- Never override `DATABASE_URL`/`REDIS_DB` inline on the command line to
  "make tests run". If the value is wrong, fix `.env.test`.
- CI (`.github/workflows/sop-gate.yml`) has no `.env.test` — it sets the same
  vars as job-level `env:`. Process env wins over the file, so both paths land
  on the same test DB/Redis. Keep the two in sync when you add a required var.
- There is no `.env.testing`. Neither Bun nor Vite resolves that name; the mode
  is `test`, so the file is `.env.test`. Don't create or reference one.

**Import-pipeline exception:** when the scope explicitly loads
`backend-import-pipeline`, its service/pipeline tests follow that skill's narrow
mock boundary for Redis and BullMQ via `src/test/setup.ts`; this does not permit
mocking Prisma or changing the default for other backend tests.

```toml
[test]
preload = ["./src/test/preload.ts"]
```

`ARCH_ONLY=1` (used by `src/test/arch/` structural/convention tests, which parse
source files and must not need a DB) skips the reset entirely — that's the one
mocking-adjacent escape hatch, and it's an opt-out via env var, not a mock.

## Unit test — service

Tests business rules against the **real test DB** — no `prisma` mocking. Every
`*.service.test.ts` in this repo follows this shape (see
`apps/api/src/test/suppliers/supplier.service.test.ts`,
`apps/api/src/test/inventory/issuance/fg/issuance.service.test.ts`): import the
real `prisma` client, scope fixtures with a unique code/slug prefix, clean up
`beforeEach`/`afterEach` by that prefix (never a blanket `deleteMany()` — a real
shared test DB can hold other suites' rows).

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as ProductService from "../../modules/application/.../product.service.js";

const PREFIX = "PRD-SVC-";
async function cleanup() {
  await prisma.product.deleteMany({ where: { code: { startsWith: PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

describe("ProductService", () => {
  test("throws on duplicate code", async () => {
    await ProductService.create({ code: `${PREFIX}A`, name: "..." }, "actor@test.local");
    await expect(
      ProductService.create({ code: `${PREFIX}A`, name: "..." }, "actor@test.local"),
    ).rejects.toThrow();
  });
});
```

Cover per service: create (duplicate → error), list (raw SQL + BigInt count), detail (found / 404), status update.

`mock()`/`mock.module()` from `bun:test` still has a real, narrow use — spying on
a genuinely external boundary (S3, image processing, an outbound queue), scoped
to the file that needs it. See `apps/api/src/test/me/me.service.test.ts`'s
`spyOn(s3Lib, "putObject")` and its own comment on why it's `spyOn` and not
`mock.module`: `mock.module` replaces the module resolution for the whole
`bun test` process, not just the current file, and can silently break an
unrelated test file that runs later in the same invocation and expects the
real implementation. Never reach for `mock.module` on `config/prisma.js` —
no service test in this codebase does, and the real-DB pattern above is the
established alternative.

## Integration test — routes

Tests full HTTP flow: request → middleware → controller → service.

```ts
import { describe, it, expect } from "bun:test";

it("GET /api/app/products returns 200", async () => {
  const res = await app.request("/api/app/products", { method: "GET" });
  expect(res.status).toBe(200);
});
```

**Auth for protected endpoints:** mint the token directly via `encryptAccess({ sub, role, perms, is_system, email })` from `../../lib/paseto.js`, with `sub` pointing to `TEST_SUPERADMIN_ID` or `TEST_STAFF_ID` (exported from `src/test/setup.ts`) — see `supplier.routes.test.ts`'s `beforeAll` (`superToken`/`noPermToken`). There is no `signTestToken`-style helper in this codebase; don't invent one. Using an arbitrary string like `"test-admin"` for `sub` fails `requireActive` with 401.

Redis is real (flushed by `preload.ts`'s `flushRedis()` between runs), not mocked
per file for ordinary backend tests — there is no `Cache.invalidateList`
abstraction in this codebase; don't reference it. The import-pipeline exception
above applies only to its service/pipeline test boundary.

## Required coverage per module

| Scenario | What to assert |
|---|---|
| Happy path | `res.status` explicitly (not just `body.status === "success"`) |
| Race condition | 2 parallel requests on same unique constraint → 1 success + 1 error 400 |
| Import pipeline | preview happy/invalid, execute lock conflict (409), no cache (400), status not found (404), upload >MAX_ROWS (413) |
| Export | round-trip: export → parse CSV → `safeParse` valid |

## Run commands

Run from `apps/api`. Bun sets `NODE_ENV=test` and loads `.env.test` for every
one of these — no env prefix needed.

```bash
bun test                                              # all tests
bun test src/test/product/product.service.test.ts    # specific file
bun test --watch                                      # watch mode
bun test --test-name-pattern="should throw"           # filter by name
bun test --coverage                                   # coverage
```

## Sandbox and local-service connectivity

The canonical test command must run against the real local test services
configured in `.env.test`. Do not change `DATABASE_URL`, Redis settings, or
replace clients with mocks just to work around an execution sandbox. The import-pipeline service-test exception
is intentional and must be scoped to that skill's boundary.

1. Run the exact command from `apps/api` inside the sandbox.
2. If it fails with `ECONNREFUSED` for `127.0.0.1:5432` or `127.0.0.1:6379`,
   treat that as sandbox network isolation when PostgreSQL/Redis are known to
   be running locally; it is not evidence of an application failure.
3. Re-run the same command in an escalated terminal with sandbox network
   restrictions disabled (for example, `sandbox_permissions=require_escalated`)
   so localhost resolves to the developer's services.
4. Record both results and the connectivity diagnosis. Never claim the suite
   passed based on a sandbox run that could not reach its dependencies, and do
   not silently skip integration tests.

For this repository, the normal backend invocation is:

```bash
cd apps/api
bun run test                 # = bun test --serial --path-ignore-patterns '**/migration/**'
bun test --serial <paths>    # scoped subset
```

`bun run test` deliberately excludes `src/test/migration/`. Those tests exercise
data migrations against the same real test DB and are run separately via
`bun run test:migration` — run them when your change touches a migration, and
report them as their own result rather than folding them into the main suite.

`bunfig.toml` loads `src/test/preload.ts`; that preload resets the real test
database and flushes the real Redis database — both addressed by `.env.test`. The escalated rerun is therefore
still the same test environment, not a different mocked or production setup.

## Optional K6 load testing

K6 is an optional performance check and never replaces required `bun test`,
integration tests, or the backend quality gate.

Before running it, ask exactly:
`Perlu menjalankan K6 untuk scope ini? (yes/no)`

Run only after an explicit `yes` and confirmation of the target environment/base
URL, authentication, VUs/duration/thresholds, fixture/data-safety boundaries,
and permission to generate load. Never target production or mutate shared data
without explicit scope. If the answer is `no`, missing, or ambiguous, skip K6
and record `K6: skipped — not requested` in the verification report.

## Cross-references

`backend-service` — unit test target (business rules, race conditions) | `backend-controller-routes` — integration test target (status codes) | `backend-import-pipeline` — lock/cache/status tests | `backend-export-csv` — round-trip test | `backend-type-safety` — test code also must not use `any`
