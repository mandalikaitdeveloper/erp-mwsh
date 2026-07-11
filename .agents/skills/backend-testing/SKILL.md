---
name: backend-testing
description: Use when writing or fixing backend tests in ERP Mandalika with `bun test` — unit tests for service business logic and integration tests for routes via `app.request()` Hono full-flow. Global mocks (prisma/redis/logger/env) in `src/test/setup.ts`. Triggers on bun:test, mock(), bunfig.toml preload patterns.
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

## Global setup (`src/test/setup.ts`)

Loaded via `bunfig.toml` preload — mocks `env` (dummy vars), `prisma` (all DB ops), `redis`, `logger`. No extra CLI flags needed.

```toml
[test]
preload = ["./src/test/preload.ts"]
```

## Unit test — service

Tests business rules in isolation, no HTTP layer.

```ts
import { describe, it, expect } from "bun:test";

describe("ProductService", () => {
  it("throws on duplicate code", async () => {
    prisma.product.findUnique.mockResolvedValue({ id: 1 });
    await expect(ProductService.create(body)).rejects.toThrow(ApiError);
  });
});
```

Cover per service: create (duplicate → error), list (raw SQL + BigInt count), detail (found / 404), status update.

## Integration test — routes

Tests full HTTP flow: request → middleware → controller → service.

```ts
import { describe, it, expect } from "bun:test";

it("GET /api/app/products returns 200", async () => {
  const res = await app.request("/api/app/products", { method: "GET" });
  expect(res.status).toBe(200);
});
```

**Auth for protected endpoints:** generate Paseto token via `encryptAccess` with `sub` pointing to `TEST_SUPERADMIN_ID` or `TEST_STAFF_ID` (exported from `src/test/setup.ts`). Using an arbitrary string like `"test-admin"` fails `requireActive` with 401.

Mock `../../config/redis.js` directly in route test files (not only in setup) to correctly override `Cache.invalidateList`.

## Required coverage per module

| Scenario | What to assert |
|---|---|
| Happy path | `res.status` explicitly (not just `body.status === "success"`) |
| Race condition | 2 parallel requests on same unique constraint → 1 success + 1 error 400 |
| Import pipeline | preview happy/invalid, execute lock conflict (409), no cache (400), status not found (404), upload >MAX_ROWS (413) |
| Export | round-trip: export → parse CSV → `safeParse` valid |

## Run commands

```bash
bun test                                              # all tests
bun test src/test/product/product.service.test.ts    # specific file
bun test --watch                                      # watch mode
bun test --test-name-pattern="should throw"           # filter by name
bun test --coverage                                   # coverage
```

## Cross-references

`backend-service` — unit test target (business rules, race conditions) | `backend-controller-routes` — integration test target (status codes) | `backend-import-pipeline` — lock/cache/status tests | `backend-export-csv` — round-trip test | `backend-type-safety` — test code also must not use `any`
