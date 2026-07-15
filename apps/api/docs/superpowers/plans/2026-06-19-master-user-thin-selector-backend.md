# Master / User Thin Selector — Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the backend for the thin master-data user selector — `GET /api/app/master/users` returning `{ id, email, first_name, last_name }` for ACTIVE non-restricted users, permission-gated by `master:user:read`.

**Architecture:** New read-only feature `src/modules/application/master/user/` (schema → service → controller → route) mounted under the existing `master` aggregator. No Prisma model/migration — reuses `Account ⋈ User ⋈ Position` and their existing indexes. Adds one permission key to the catalog. Layer order per `backend-dev-flow`: permission/data foundation → schema → service (TDD) → controller+route (TDD).

**Tech Stack:** Hono + Prisma v6 (PostgreSQL) + Zod + Bun. Test runner `bun test`. Auth: PASETO Bearer (`authenticate` + `requireActive` applied app-level at `app.routes.ts:9`).

**Inputs (read first):**

- Spec: `docs/superpowers/specs/2026-06-19-master-user-thin-selector-design.md` (contract + SOP Compliance — source of truth).
- BE contract doc: `docs/application/master/user/README.md`.
- Pattern neighbor: `src/modules/application/rbac/position/position.{service,controller,route}.ts` (list+query+validate+requirePerm).

## Global Constraints

Carried verbatim from spec + `docs/conventions/sop-design-rules.md`. Every task implicitly includes these:

- **No new Prisma migration.** Reuse `Account [email,status]`/`[position_id]`/`[deleted_at]`, `User [first_name]`/`[first_name,last_name]`, `Position.slug @unique`. (backend-database)
- **Schema:** export only `Query<F>`+DTO and `Response<F>`+DTO — read-only, no `Request*`/`Param*`. `z.input` for Query DTO, `z.infer` for Response DTO. No derived `RequestCreate*`/`RequestUpdate*`. **(R005)** Zod blocks copied verbatim from spec §5.2.
- **Service:** functional exports (`export async function …`), the **only** layer importing `config/prisma`. **(D1)** Read-only → no `$transaction` (R003 N/A), no try/catch P2025 (R007 N/A). No N+1 (single `findMany`+`count` via `Promise.all`).
- **Controller:** thin; returns `sendSuccess(c, data)` (default **200**), never raw `c.json`. **(R004)** GET → **no** `logActivity`. **(R002 N/A)**
- **Route:** `export default` the Hono instance **(R006)**; `requirePerm("master:user:read")` + `validate("query", QueryMasterUserSchema)` before the handler. Do **not** re-add `authenticate`/`requireActive` (app-level).
- **Type safety:** no `any`/`unknown` malas, no `as any`/`as unknown as`. Narrow optional relation via a type-guard `.filter`, not a cast. (backend-type-safety)
- **Permission key** `master:user:read` lives in `src/lib/permissions.ts` (business-agnostic catalog, no `modules/**` import). **(B1)**
- **Status codes:** 200 read; errors 401 (no token) / 403 (missing perm) / 422 (bad query).
- **Naming/structure:** files `master/user/user.{schema,service,controller,route}.ts`; tests in `src/test/master/user/` (separate from module). **(N1/N2, L1-L3)**
- **Test gotcha:** seeded positions `superadmin`+`staff` are `is_system:true` → excluded by the filter. Tests MUST seed a **non-system** division+position+account+user to get visible rows. Route-test tokens via `encryptAccess({ sub, role, perms, is_system })` with `TEST_SUPERADMIN_ID` (all perms) / `TEST_STAFF_ID` (`perms:[]`→403).
- **Commands:** `rtk` prefix; `bun test` (not vitest/jest); `rtk tsc --noEmit` must be green.

---

## File Structure

| File                                                     | New/Mod | Responsibility                                                           |
| -------------------------------------------------------- | ------- | ------------------------------------------------------------------------ |
| `src/lib/permissions.ts`                                 | MOD     | Add `MASTER.USER_READ` key `master:user:read`.                           |
| `src/modules/application/master/user/user.schema.ts`     | NEW     | `QueryMasterUserSchema` + `ResponseMasterUserSchema` + DTOs.             |
| `src/modules/application/master/user/user.service.ts`    | NEW     | `listMasterUsers(query)` — filter ACTIVE+non-restricted, join, paginate. |
| `src/modules/application/master/user/user.controller.ts` | NEW     | `listMasterUsersHandler` — getValidated → service → sendSuccess 200.     |
| `src/modules/application/master/user/user.route.ts`      | NEW     | Hono default export; requirePerm + validate.                             |
| `src/modules/application/master/master.route.ts`         | MOD     | Mount `masterRoute.route("/users", masterUserRoute)`.                    |
| `src/test/master/user/service.test.ts`                   | NEW     | Unit: filter/search/paginate.                                            |
| `src/test/master/user/route.test.ts`                     | NEW     | Integration: 401/403/200-shape/422.                                      |

---

### Task 1: Permission key `master:user:read`

Foundation — the route gate, the token perms, and the superadmin test position all depend on this key existing.

**Files:**

- Modify: `src/lib/permissions.ts:23-28` (the `MASTER` block)

**Interfaces:**

- Produces: permission key string `"master:user:read"`, flowing into `PermissionKey` type, `getAllPermissions()`, and `ALL_PERM_KEYS` (seeded superadmin position).

- [ ] **Step 1: Add the key to the `MASTER` block**

In `src/lib/permissions.ts`, extend `MASTER`:

```ts
  MASTER: {
    EXCHANGE_RATE_REFRESH: {
      key: 'master:exchange_rate:refresh',
      description: 'Force refresh kurs dari Bank Indonesia',
    },
    USER_READ: {
      key: 'master:user:read',
      description: 'Lihat daftar user (thin selector untuk form)',
    },
  },
```

- [ ] **Step 2: Verify the key registers + types compile**

Run:

```bash
bun -e "const { isValidPermissionKey, getAllPermissions } = await import('./src/lib/permissions.ts'); console.log(isValidPermissionKey('master:user:read'), getAllPermissions().filter(p=>p.module==='MASTER').map(p=>p.key));"
rtk tsc --noEmit
```

Expected: `true [ "master:exchange_rate:refresh", "master:user:read" ]`; tsc clean.

- [ ] **Step 3: Commit**

```bash
rtk git add src/lib/permissions.ts
rtk git commit -m "feat(master): add master:user:read permission key"
```

---

### Task 2: Schema & DTO

Declarative Zod contract, copied verbatim from spec §5.2. Validated downstream by the service + route tests (no separate schema test — it has no behavior of its own).

**Files:**

- Create: `src/modules/application/master/user/user.schema.ts`

**Interfaces:**

- Produces: `QueryMasterUserSchema`, `ResponseMasterUserSchema`, `QueryMasterUserDTO` (`z.input`), `ResponseMasterUserDTO` (`z.infer`).

- [ ] **Step 1: Write `user.schema.ts`**

```ts
import { z } from "zod";

// ─── Query ────────────────────────────────────────────────────────
export const QueryMasterUserSchema = z.object({
    search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
    page: z.coerce
        .number({ message: "Halaman harus berupa angka" })
        .int("Halaman harus berupa angka bulat")
        .min(1, "Halaman minimal 1")
        .default(1)
        .optional(),
    take: z.coerce
        .number({ message: "Jumlah data harus berupa angka" })
        .int("Jumlah data harus berupa angka bulat")
        .min(1, "Jumlah data minimal 1")
        .max(100, "Jumlah data maksimal 100")
        .default(20)
        .optional(),
});
export type QueryMasterUserDTO = z.input<typeof QueryMasterUserSchema>;

// ─── Response (thin selector) ─────────────────────────────────────
export const ResponseMasterUserSchema = z.object({
    id: z.string().guid(),
    email: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable(),
});
export type ResponseMasterUserDTO = z.infer<typeof ResponseMasterUserSchema>;
```

- [ ] **Step 2: Verify tsc + conventions gate**

Run:

```bash
rtk tsc --noEmit
bun scripts/check-conventions.ts
```

Expected: tsc clean; `0 error` from conventions (R005 satisfied — Query+Response pairs each have a DTO; no stray `Request*` exports).

- [ ] **Step 3: Commit**

```bash
rtk git add src/modules/application/master/user/user.schema.ts
rtk git commit -m "feat(master): add master/user thin selector schema + DTO"
```

---

### Task 3: Service + unit test (TDD)

Business logic — the only DB-touching layer. Write the failing test first.

**Files:**

- Create: `src/test/master/user/service.test.ts`
- Create: `src/modules/application/master/user/user.service.ts`

**Interfaces:**

- Consumes: `QueryMasterUserDTO`, `ResponseMasterUserDTO` (Task 2).
- Produces: `listMasterUsers(query: QueryMasterUserDTO): Promise<{ items: ResponseMasterUserDTO[]; total: number; page: number; take: number }>`.

- [ ] **Step 1: Write the failing service test**

`src/test/master/user/service.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../../config/prisma.js";
import { listMasterUsers } from "../../../modules/application/master/user/user.service.js";

const PREFIX = `mu-svc-${Date.now()}`;
let divId: string;
let normalPosId: string;
let sysPosId: string;
let devPosId: string;
let devPosCreated = false;
const acctIds: string[] = [];

beforeAll(async () => {
    const div = await prisma.division.create({
        data: { name: "MU Svc Div", slug: `${PREFIX}-div` },
    });
    divId = div.id;

    const normal = await prisma.position.create({
        data: {
            division_id: divId,
            name: "MU Staff",
            slug: `${PREFIX}-staff`,
            permissions: [],
            is_system: false,
        },
    });
    normalPosId = normal.id;

    const sys = await prisma.position.create({
        data: {
            division_id: divId,
            name: "MU Sys",
            slug: `${PREFIX}-sys`,
            permissions: [],
            is_system: true,
        },
    });
    sysPosId = sys.id;

    // 'developer' slug is @unique and the filter checks it literally — upsert so we don't collide.
    const existingDev = await prisma.position.findUnique({
        where: { slug: "developer" },
    });
    if (existingDev) {
        devPosId = existingDev.id;
    } else {
        const dev = await prisma.position.create({
            data: {
                division_id: divId,
                name: "MU Dev",
                slug: "developer",
                permissions: [],
                is_system: false,
            },
        });
        devPosId = dev.id;
        devPosCreated = true;
    }

    const mk = async (
        email: string,
        status: "ACTIVE" | "SUSPENDED",
        positionId: string,
        first: string,
        last: string | null,
    ) => {
        const a = await prisma.account.create({
            data: {
                email,
                password: "x",
                status,
                position_id: positionId,
                user: { create: { first_name: first, last_name: last } },
            },
        });
        acctIds.push(a.id);
    };

    await mk(`${PREFIX}-anna@t.local`, "ACTIVE", normalPosId, "Anna", "Smith"); // appears
    await mk(`${PREFIX}-bob@t.local`, "SUSPENDED", normalPosId, "Bob", "Jones"); // excluded: suspended
    await mk(`${PREFIX}-sys@t.local`, "ACTIVE", sysPosId, "Sysuser", null); // excluded: is_system
    await mk(`${PREFIX}-dev@t.local`, "ACTIVE", devPosId, "Devon", null); // excluded: developer slug
});

afterAll(async () => {
    await prisma.account.deleteMany({ where: { id: { in: acctIds } } }); // cascade → user
    await prisma.position.deleteMany({
        where: { id: { in: [normalPosId, sysPosId] } },
    });
    if (devPosCreated)
        await prisma.position.delete({ where: { id: devPosId } });
    await prisma.division.delete({ where: { id: divId } });
});

describe("listMasterUsers", () => {
    test("returns only ACTIVE, non-system, non-developer users with a profile", async () => {
        const res = await listMasterUsers({ take: 100, page: 1 });
        const emails = res.items.map((i) => i.email);
        expect(emails).toContain(`${PREFIX}-anna@t.local`);
        expect(emails).not.toContain(`${PREFIX}-bob@t.local`);
        expect(emails).not.toContain(`${PREFIX}-sys@t.local`);
        expect(emails).not.toContain(`${PREFIX}-dev@t.local`);
    });

    test("returns exactly the thin shape", async () => {
        const res = await listMasterUsers({ search: `${PREFIX}-anna` });
        const u = res.items.find((i) => i.email === `${PREFIX}-anna@t.local`);
        expect(u).toBeDefined();
        expect(Object.keys(u!).sort()).toEqual([
            "email",
            "first_name",
            "id",
            "last_name",
        ]);
        expect(u!.first_name).toBe("Anna");
        expect(u!.last_name).toBe("Smith");
    });

    test("search matches first_name", async () => {
        const res = await listMasterUsers({ search: "Anna" });
        expect(
            res.items.some((i) => i.email === `${PREFIX}-anna@t.local`),
        ).toBe(true);
    });

    test("paginates with total/page/take", async () => {
        const res = await listMasterUsers({ page: 1, take: 1 });
        expect(res.take).toBe(1);
        expect(res.page).toBe(1);
        expect(typeof res.total).toBe("number");
        expect(res.items.length).toBeLessThanOrEqual(1);
    });
});
```

- [ ] **Step 2: Run the test — expect FAIL**

Run: `rtk bun test src/test/master/user/service.test.ts`
Expected: FAIL — cannot resolve `listMasterUsers` (module/file does not exist yet).

- [ ] **Step 3: Write `user.service.ts`**

```ts
import prisma from "../../../../config/prisma.js";
import type {
    QueryMasterUserDTO,
    ResponseMasterUserDTO,
} from "./user.schema.js";

export async function listMasterUsers(
    query: QueryMasterUserDTO,
): Promise<{
    items: ResponseMasterUserDTO[];
    total: number;
    page: number;
    take: number;
}> {
    const { page = 1, take = 20, search } = query;

    const where = {
        deleted_at: null,
        status: "ACTIVE" as const,
        position: { is_system: false, slug: { not: "developer" } },
        user: { isNot: null },
        ...(search && {
            OR: [
                { email: { contains: search, mode: "insensitive" as const } },
                {
                    user: {
                        first_name: {
                            contains: search,
                            mode: "insensitive" as const,
                        },
                    },
                },
                {
                    user: {
                        last_name: {
                            contains: search,
                            mode: "insensitive" as const,
                        },
                    },
                },
            ],
        }),
    };

    const [accounts, total] = await Promise.all([
        prisma.account.findMany({
            where,
            select: {
                id: true,
                email: true,
                user: { select: { first_name: true, last_name: true } },
            },
            orderBy: { user: { first_name: "asc" } },
            skip: (page - 1) * take,
            take,
        }),
        prisma.account.count({ where }),
    ]);

    const items: ResponseMasterUserDTO[] = accounts
        .filter(
            (
                a,
            ): a is typeof a & {
                user: { first_name: string; last_name: string | null };
            } => a.user !== null,
        )
        .map((a) => ({
            id: a.id,
            email: a.email,
            first_name: a.user.first_name,
            last_name: a.user.last_name,
        }));

    return { items, total, page, take };
}
```

- [ ] **Step 4: Run the test — expect PASS**

Run: `rtk bun test src/test/master/user/service.test.ts`
Expected: PASS (4 tests). If filter leaks a restricted user, fix the `where`, not the test.

- [ ] **Step 5: Typecheck + commit**

```bash
rtk tsc --noEmit
rtk git add src/modules/application/master/user/user.service.ts src/test/master/user/service.test.ts
rtk git commit -m "feat(master): implement master/user list service + unit tests"
```

---

### Task 4: Controller + Route + mount + integration test (TDD)

Wire HTTP. Write the failing route test first.

**Files:**

- Create: `src/test/master/user/route.test.ts`
- Create: `src/modules/application/master/user/user.controller.ts`
- Create: `src/modules/application/master/user/user.route.ts`
- Modify: `src/modules/application/master/master.route.ts`

**Interfaces:**

- Consumes: `listMasterUsers` (Task 3), `QueryMasterUserSchema`/`ResponseMasterUserSchema` (Task 2), permission key (Task 1).
- Produces: `GET /api/app/master/users` (mounted).

- [ ] **Step 1: Write the failing route test**

`src/test/master/user/route.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { ResponseMasterUserSchema } from "../../../modules/application/master/user/user.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `mu-rt-${Date.now()}`;
let superToken: string;
let noPermToken: string;
let divId: string;
let posId: string;
let acctId: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
    });

    const div = await prisma.division.create({
        data: { name: "MU Route Div", slug: `${PREFIX}-div` },
    });
    divId = div.id;
    const pos = await prisma.position.create({
        data: {
            division_id: divId,
            name: "MU Route Staff",
            slug: `${PREFIX}-staff`,
            permissions: [],
            is_system: false,
        },
    });
    posId = pos.id;
    const acct = await prisma.account.create({
        data: {
            email: `${PREFIX}-carol@t.local`,
            password: "x",
            status: "ACTIVE",
            position_id: posId,
            user: { create: { first_name: "Carol", last_name: "White" } },
        },
    });
    acctId = acct.id;
});

afterAll(async () => {
    await prisma.account.delete({ where: { id: acctId } });
    await prisma.position.delete({ where: { id: posId } });
    await prisma.division.delete({ where: { id: divId } });
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe("GET /api/app/master/users", () => {
    test("401 without token", async () => {
        const res = await app.request("/api/app/master/users");
        expect(res.status).toBe(401);
    });

    test("403 without master:user:read", async () => {
        const res = await app.request("/api/app/master/users", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    test("200 returns thin list matching ResponseMasterUserSchema", async () => {
        const res = await app.request(
            `/api/app/master/users?search=${PREFIX}-carol`,
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: {
                items: unknown[];
                total: number;
                page: number;
                take: number;
            };
        };
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(body.data.items.length).toBeGreaterThan(0);
        expect(
            ResponseMasterUserSchema.safeParse(body.data.items[0]).success,
        ).toBe(true);
        const carol = body.data.items
            .map((i) => ResponseMasterUserSchema.parse(i))
            .find((u) => u.email === `${PREFIX}-carol@t.local`);
        expect(carol?.first_name).toBe("Carol");
    });

    test("422 on invalid take", async () => {
        const res = await app.request("/api/app/master/users?take=999", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(422);
    });
});
```

- [ ] **Step 2: Run the test — expect FAIL**

Run: `rtk bun test src/test/master/user/route.test.ts`
Expected: FAIL — route not mounted (404 instead of 200/403; or import error on missing controller/route files).

- [ ] **Step 3: Write `user.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { listMasterUsers } from "./user.service.js";
import type { QueryMasterUserDTO } from "./user.schema.js";

export async function listMasterUsersHandler(c: Context) {
    const query = getValidated<QueryMasterUserDTO>(c, "query");
    return sendSuccess(c, await listMasterUsers(query));
}
```

- [ ] **Step 4: Write `user.route.ts`**

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { QueryMasterUserSchema } from "./user.schema.js";
import { listMasterUsersHandler } from "./user.controller.js";

const masterUserRoute = new Hono();

masterUserRoute.get(
    "/",
    requirePerm("master:user:read"),
    validate("query", QueryMasterUserSchema),
    listMasterUsersHandler,
);

export default masterUserRoute;
```

- [ ] **Step 5: Mount in `master.route.ts`**

Edit `src/modules/application/master/master.route.ts` to:

```ts
import { Hono } from "hono";
import exchangeRateRoute from "./exchange-rate/exchange-rate.route.js";
import masterUserRoute from "./user/user.route.js";

const masterRoute = new Hono();

masterRoute.route("/exchange-rates", exchangeRateRoute);
masterRoute.route("/users", masterUserRoute);

export default masterRoute;
```

- [ ] **Step 6: Run the test — expect PASS**

Run: `rtk bun test src/test/master/user/route.test.ts`
Expected: PASS (4 tests: 401, 403, 200 thin shape, 422).

- [ ] **Step 7: Full typecheck + module test sweep + commit**

```bash
rtk tsc --noEmit
rtk bun test src/test/master/user/
rtk git add src/modules/application/master/user/user.controller.ts src/modules/application/master/user/user.route.ts src/modules/application/master/master.route.ts src/test/master/user/route.test.ts
rtk git commit -m "feat(master): wire master/user list route + integration tests"
```

---

## Self-Review

**1. Spec coverage:**

- Endpoint + middleware (spec §5.1) → Task 4 route (`requirePerm` + `validate`; auth app-level). ✅
- Query/Response schema (spec §5.2) → Task 2 verbatim. ✅
- Filter ACTIVE+non-restricted (spec §6) → Task 3 `where` + tests asserting exclusion. ✅
- No migration / index reuse (spec §6.1) → Global Constraints + Task-3 query uses existing indexes; no schema.prisma change. ✅
- Permission key (spec §6.2) → Task 1. ✅
- Error catalog 401/403/422 (spec §7) → Task 4 tests. ✅
- Testing plan (spec §8) → Task 3 (service unit) + Task 4 (route integration incl. `ResponseMasterUserSchema.safeParse` contract check). ✅
- SOP Compliance (spec §10) → gate rules carried into Global Constraints (R004/R005/R006, D1, B1, type-safety, status codes); R002/R003/R007 = N/A (read-only). ✅

**2. Placeholder scan:** No TBD/TODO; every code + test block is complete and runnable. ✅

**3. Type consistency:** `listMasterUsers` signature identical in Task 3 (produced) and Task 4 (consumed). `QueryMasterUserDTO`/`ResponseMasterUserDTO`/`QueryMasterUserSchema`/`ResponseMasterUserSchema` names consistent across Tasks 2→3→4. Endpoint `/api/app/master/users` and mount `"/users"` consistent. Permission string `"master:user:read"` identical in Tasks 1 and 4. ✅

**Note (type-guard):** Task 3 narrows the optional `user` relation with a `.filter` type-guard predicate (no `as any`) — satisfies backend-type-safety while keeping the response thin and non-null.
