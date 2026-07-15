# Remove Register + User List Filter + Soft-Delete-First Purge — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the public register flow end-to-end, hide self + developer accounts from the Management User list, and enforce soft-delete-before-hard-delete with a trash tab (restore + purge) in the frontend.

**Architecture:** Three independent slices. (A) Shared Zod contract gains a `deleted` query flag; API `user.service.ts` filters the list by actor/developer and flips `hardDelete` to only purge soft-deleted rows, plus a new `restore`. (B) The auth module loses its register endpoint; auth tests seed accounts directly via Prisma. (C) The web user feature adds an Aktif/Terhapus tab pair driving the `deleted` search param, with per-view row actions.

**Tech Stack:** Bun, Hono, Prisma 7, Zod 4 (`z.stringbool`), TanStack Start/Router/Query, bun:test (api, integration against test DB), Vitest (web).

**Spec:** `docs/superpowers/specs/2026-07-15-remove-register-user-list-filter-design.md`

## Global Constraints

- Schema: modify base pairs in place; NO derived `RequestCreate*`/`RequestUpdate*` exports (R005).
- Every POST/PUT/PATCH/DELETE handler calls `logActivity`/`logActivityFor` (R002).
- Single `update`/`delete` → try/catch mapping P2025 via `src/lib/prisma-errors.ts` (R007).
- Handlers return `sendSuccess(c, data, status)`, never raw `c.json` (R004).
- Routes `export default` the Hono instance (R006).
- Only `*.service.ts` imports `config/prisma` in `src/modules/**` (D1); test files under `src/test/**` may use the test Prisma client.
- No explicit/implicit `any`.
- HTTP codes: 200 read/restore, 409 hard-delete on live account, framework 404 for removed register.
- No new DB indexes/migrations: `Account.id` (PK), `Position.slug` (`@unique`), `Account.deleted_at` (`@@index`) already exist.
- API tests run against the test DB: `cd apps/api && NODE_ENV=test bun test <path> --serial` (requires `bun run test:setup` done once + seeded `staff`/`developer` positions).
- Commit messages: Conventional Commits.

---

### Task 1: Shared contract — `deleted` query flag

**Files:**
- Modify: `packages/shared/src/user/user.schema.ts:39-46`
- Create: `packages/shared/src/user/user.schema.test.ts`

**Interfaces:**
- Produces: `QueryUserSchema` with optional `deleted` field parsing query strings `"true"`/`"false"` → boolean. `QueryUserDTO` (z.infer) gains `deleted?: boolean`. Consumed by Task 2 (API service) and Task 6 (FE).

- [ ] **Step 1: Write the failing test**

Create `packages/shared/src/user/user.schema.test.ts`:

```ts
import { describe, test, expect } from "bun:test";
import { QueryUserSchema } from "./user.schema.ts";

describe("QueryUserSchema.deleted", () => {
  test('parses "true" to boolean true', () => {
    const r = QueryUserSchema.parse({ deleted: "true" });
    expect(r.deleted).toBe(true);
  });

  test('parses "false" to boolean false (z.coerce.boolean would return true)', () => {
    const r = QueryUserSchema.parse({ deleted: "false" });
    expect(r.deleted).toBe(false);
  });

  test("defaults to undefined when absent", () => {
    const r = QueryUserSchema.parse({});
    expect(r.deleted).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/shared && bun test src/user/user.schema.test.ts`
Expected: FAIL — `deleted` is stripped (unknown key), `r.deleted` undefined on `"true"` case.

- [ ] **Step 3: Add the field**

In `packages/shared/src/user/user.schema.ts`, add one line to `QueryUserSchema` (after `status`):

```ts
export const QueryUserSchema = z.object({
  search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
  position_id: z.string({ message: "Position ID harus berupa teks" }).uuid("ID posisi tidak valid").optional(),
  status: z.enum(["ACTIVE", "PENDING", "SUSPENDED"], { message: "Status tidak valid" }).optional(),
  deleted: z.stringbool().optional(),
  page: z.coerce.number({ message: "Halaman harus berupa angka" }).int("Halaman harus berupa angka bulat").min(1, "Halaman minimal 1").default(1).optional(),
  take: z.coerce.number({ message: "Jumlah data harus berupa angka" }).int("Jumlah data harus berupa angka bulat").min(1, "Jumlah data minimal 1").max(100, "Jumlah data maksimal 100").default(20).optional(),
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/shared && bun test src/user/user.schema.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/user/user.schema.ts packages/shared/src/user/user.schema.test.ts
git commit -m "feat(shared): add deleted stringbool flag to QueryUserSchema"
```

---

### Task 2: API — list excludes actor + developer, supports trash view

**Files:**
- Modify: `apps/api/src/modules/application/user/user.service.ts:34-108` (function `list`)
- Modify: `apps/api/src/modules/application/user/user.controller.ts:13-16` (function `listUsersHandler`)
- Test: `apps/api/src/test/user/user.service.test.ts`

**Interfaces:**
- Consumes: `QueryUserDTO.deleted?: boolean` from Task 1.
- Produces: `list(query: QueryUserDTO, actorId: string)` — signature change; every caller must pass `actorId`. Response shape unchanged (`{ items, total, page, take }`).

- [ ] **Step 1: Update the test file — seed actor + developer, adapt all `list` calls, add exclusion tests**

In `apps/api/src/test/user/user.service.test.ts`:

Add to the module-level declarations (after `let protectedPosId: string;`):

```ts
let devPosId: string; // slug "developer" (global @unique — upsert)
let actorId: string;  // the "current user" every list() call runs as
```

Append inside `beforeAll` (after the `prot` position create):

```ts
  // 'developer' slug is @unique and the filter checks it literally — upsert so
  // parallel/leftover state can't break the create.
  const dev = await prisma.position.upsert({
    where: { slug: "developer" },
    update: {},
    create: { division_id: divId, name: "Developer", slug: "developer", permissions: [], is_system: true },
  });
  devPosId = dev.id;

  const actor = await createAccount(`${PREFIX}-actor@t.com`, regularPosId, "Actor");
  actorId = actor.id;
```

Replace **every** `UserService.list({ ... })` call in the file with `UserService.list({ ... }, actorId)` (6 existing call sites: lines 51, 61, 72, 79, 85, 90).

Add three tests inside `describe("list", ...)`:

```ts
  test("excludes the actor's own account", async () => {
    const result = await UserService.list({ page: 1, take: 100 }, actorId);
    expect(result.items.some((i) => i.id === actorId)).toBe(false);
  });

  test("excludes accounts with developer position slug", async () => {
    const dev = await createAccount(`${PREFIX}-list-dev@t.com`, devPosId, "Dev");
    const result = await UserService.list({ page: 1, take: 100 }, actorId);
    expect(result.items.some((i) => i.id === dev.id)).toBe(false);
  });

  test("deleted: true returns only soft-deleted accounts", async () => {
    const trashed = await createAccount(`${PREFIX}-list-trash@t.com`, regularPosId);
    await prisma.account.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
    const live = await createAccount(`${PREFIX}-list-live@t.com`, regularPosId);

    const result = await UserService.list({ deleted: true, page: 1, take: 100 }, actorId);
    const ids = result.items.map((i) => i.id);
    expect(ids).toContain(trashed.id);
    expect(ids).not.toContain(live.id);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/api && NODE_ENV=test bun test src/test/user/user.service.test.ts --serial`
Expected: FAIL — TypeScript error (list takes 1 arg) and/or exclusion assertions fail.

- [ ] **Step 3: Implement the service filter**

In `apps/api/src/modules/application/user/user.service.ts`, change the `list` signature and `where`:

```ts
export async function list(
    query: QueryUserDTO,
    actorId: string,
): Promise<{
    items: Array<ResponseUserDTO>;
    total: number;
    page: number;
    take: number;
}> {
    const page = (query.page as number) ?? 1;
    const take = (query.take as number) ?? 20;
    const search = query.search;
    const position_id = query.position_id;
    const status = query.status;
    const where: Prisma.AccountWhereInput = {
        deleted_at: query.deleted ? { not: null } : null,
        id: { not: actorId },
        position: { slug: { not: "developer" } },
        ...(status && { status: status as import("@prisma/client").STATUS }),
        ...(position_id && { position_id }),
        ...(search && {
            OR: [
                {
                    user: {
                        first_name: { contains: search, mode: "insensitive" },
                    },
                },
                {
                    user: {
                        last_name: { contains: search, mode: "insensitive" },
                    },
                },
                { email: { contains: search, mode: "insensitive" } },
            ],
        }),
    };
    // …rest of the function unchanged (findMany/count/map).
```

- [ ] **Step 4: Pass the actor from the controller**

In `apps/api/src/modules/application/user/user.controller.ts`, replace `listUsersHandler`:

```ts
export async function listUsersHandler(c: Context<{ Variables: { user: RequestUser } }>) {
  const query = getValidated<QueryUserDTO>(c, "query");
  return sendSuccess(c, await UserService.list(query, c.var.user.id));
}
```

(`RequestUser` is already imported as a type in `user.route.ts`; add to the controller's imports: `import type { RequestUser } from "../../../types/index.js";`)

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd apps/api && NODE_ENV=test bun test src/test/user/user.service.test.ts --serial`
Expected: PASS (all `list` tests including the 3 new ones).

- [ ] **Step 6: Typecheck**

Run: `cd apps/api && bun run typecheck`
Expected: clean — confirms no other caller of `UserService.list` was missed.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/user/user.service.ts apps/api/src/modules/application/user/user.controller.ts apps/api/src/test/user/user.service.test.ts
git commit -m "fix(user): exclude actor and developer accounts from user list, add trash view"
```

---

### Task 3: API — soft-delete-first `hardDelete` + `restore` endpoint

**Files:**
- Modify: `apps/api/src/modules/application/user/user.service.ts:369-388` (function `hardDelete`; add `restore` after it)
- Modify: `apps/api/src/modules/application/user/user.controller.ts` (add `restoreUserHandler`)
- Modify: `apps/api/src/modules/application/user/user.route.ts` (add `PATCH /:id/restore`)
- Test: `apps/api/src/test/user/user.service.test.ts`

**Interfaces:**
- Produces: `restore(id: string): Promise<ResponseUserDTO>`; `hardDelete(id: string)` now throws `ConflictError` on live accounts. Route `PATCH /api/app/users/:id/restore` (200). Consumed by Task 6 FE service (`PATCH ${BASE}/${id}/restore`).

- [ ] **Step 1: Rewrite the `hardDelete` describe + add `restore` describe in the test file**

In `apps/api/src/test/user/user.service.test.ts`, replace the whole `describe("hardDelete", ...)` block with:

```ts
describe("hardDelete", () => {
  test("permanently deletes a soft-deleted account and cascades", async () => {
    const acc = await createAccount(`${PREFIX}-hard@t.com`, regularPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });

    const result = await UserService.hardDelete(acc.id);
    expect(result.message).toBe("User permanently deleted");

    const gone = await prisma.account.findUnique({ where: { id: acc.id } });
    expect(gone).toBeNull();

    const userGone = await prisma.user.findUnique({ where: { account_id: acc.id } });
    expect(userGone).toBeNull();
  });

  test("throws ConflictError for a live (not soft-deleted) account", async () => {
    const acc = await createAccount(`${PREFIX}-hard-live@t.com`, regularPosId);
    await expect(UserService.hardDelete(acc.id)).rejects.toThrow(ConflictError);
  });

  test("throws ForbiddenError for a soft-deleted protected target", async () => {
    const acc = await createAccount(`${PREFIX}-hard-prot@t.com`, protectedPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });
    await expect(UserService.hardDelete(acc.id)).rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.hardDelete("00000000-0000-0000-0000-000000000099"))
      .rejects.toThrow(NotFoundError);
  });
});

describe("restore", () => {
  test("clears deleted_at on a soft-deleted account", async () => {
    const acc = await createAccount(`${PREFIX}-restore@t.com`, regularPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });

    const result = await UserService.restore(acc.id);
    expect(result.id).toBe(acc.id);

    const row = await prisma.account.findUniqueOrThrow({ where: { id: acc.id } });
    expect(row.deleted_at).toBeNull();
  });

  test("throws NotFoundError for a live account", async () => {
    const acc = await createAccount(`${PREFIX}-restore-live@t.com`, regularPosId);
    await expect(UserService.restore(acc.id)).rejects.toThrow(NotFoundError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.restore("00000000-0000-0000-0000-000000000099"))
      .rejects.toThrow(NotFoundError);
  });

  test("throws ForbiddenError for a soft-deleted protected target", async () => {
    const acc = await createAccount(`${PREFIX}-restore-prot@t.com`, protectedPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });
    await expect(UserService.restore(acc.id)).rejects.toThrow(ForbiddenError);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/api && NODE_ENV=test bun test src/test/user/user.service.test.ts --serial`
Expected: FAIL — `restore` is not exported; `hardDelete` live-account test gets a successful delete instead of `ConflictError`.

- [ ] **Step 3: Implement `hardDelete` inversion + `restore`**

In `apps/api/src/modules/application/user/user.service.ts`, replace `hardDelete` and add `restore` directly below it:

```ts
export async function hardDelete(id: string): Promise<{ message: string }> {
    const account = await prisma.account.findFirst({
        where: { id, deleted_at: { not: null } },
        include: { position: { select: { slug: true, is_system: true } } },
    });
    if (!account) {
        const live = await prisma.account.findFirst({
            where: { id, deleted_at: null },
            select: { id: true },
        });
        if (live) {
            throw new ConflictError(
                "User harus dihapus (soft delete) terlebih dahulu",
            );
        }
        throw new NotFoundError("User tidak ditemukan");
    }
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }

    try {
        await prisma.account.delete({ where: { id } });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        throw err;
    }
    return { message: "User permanently deleted" };
}

export async function restore(id: string): Promise<ResponseUserDTO> {
    const account = await prisma.account.findFirst({
        where: { id, deleted_at: { not: null } },
        include: { position: { select: POSITION_SELECT } },
    });
    if (!account) throw new NotFoundError("User terhapus tidak ditemukan");
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }

    try {
        const result = await prisma.account.update({
            where: { id },
            data: { deleted_at: null },
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        });
        return {
            id: result.id,
            email: result.email,
            status: result.status,
            is_restricted: isProtected(result.position),
            position: {
                id: result.position.id,
                name: result.position.name,
                slug: result.position.slug,
                is_system: result.position.is_system,
            },
            profile: {
                first_name: result.user?.first_name ?? "",
                last_name: result.user?.last_name ?? null,
                photo: result.user?.photo ?? null,
                phone: result.user?.phone ?? null,
                whatsapp: result.user?.whatsapp ?? null,
            },
            created_at: result.created_at,
            updated_at: result.updated_at,
        };
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        throw err;
    }
}
```

(The response mapping is intentionally inline — every other function in this service maps inline; keep the file consistent.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/api && NODE_ENV=test bun test src/test/user/user.service.test.ts --serial`
Expected: PASS.

- [ ] **Step 5: Wire controller + route**

In `apps/api/src/modules/application/user/user.controller.ts`, add after `resetUserPasswordHandler`:

```ts
export async function restoreUserHandler(c: Context) {
  const { id } = getValidated<ParamUserDTO>(c, "param");
  const result = await UserService.restore(id);
  await logActivity(c, "UPDATE", `User restored: ${id}`);
  return sendSuccess(c, result);
}
```

In `apps/api/src/modules/application/user/user.route.ts`, import `restoreUserHandler` in the controller import list and register after the reset-password route:

```ts
userRoute.patch(  "/:id/restore",
  validate("param", ParamUserSchema),
  restoreUserHandler);
```

- [ ] **Step 6: Typecheck + full user suite**

Run: `cd apps/api && bun run typecheck && NODE_ENV=test bun test src/test/user --serial`
Expected: clean + PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/user/
git add apps/api/src/test/user/user.service.test.ts
git commit -m "fix(user): require soft delete before hard delete, add restore endpoint"
```

---

### Task 4: API + shared — remove register

**Files:**
- Modify: `apps/api/src/modules/auth/auth.route.ts:5,19`
- Modify: `apps/api/src/modules/auth/auth.controller.ts:9,41-46`
- Modify: `apps/api/src/modules/auth/auth.service.ts:13,18,20-68`
- Modify: `packages/shared/src/auth/auth.schema.ts:3-9`
- Test: `apps/api/src/test/auth/auth.route.test.ts` (rework)
- Test: `apps/api/src/test/auth/auth.service.test.ts` (rework)

**Interfaces:**
- Consumes: nothing from other tasks (independent).
- Produces: `POST /api/auth/register` → 404. `RequestRegisterSchema`/`RequestRegisterDTO` no longer exist in `@erp/shared/auth/auth.schema` (Task 5 removes the FE's separate local mirror; no FE file imports the shared register schema).

- [ ] **Step 1: Rework `auth.route.test.ts` — seed via Prisma, expect 404 on /register**

Replace the entire content of `apps/api/src/test/auth/auth.route.test.ts` with:

```ts
import { describe, test, expect, beforeAll } from 'bun:test';
import app from '../../app.js';
import prisma from '../../config/prisma.js';
import { hashPassword } from '../../lib/password.js';

const BASE = '/api/auth';
const PASSWORD = 'Password1!';

let staffPosId: string;

beforeAll(async () => {
  const staff = await prisma.position.findUnique({ where: { slug: 'staff' } });
  if (!staff) throw new Error('STAFF position not found — run seed first');
  staffPosId = staff.id;
});

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return app.request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

async function get(path: string, token: string) {
  return app.request(`${BASE}${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** Register endpoint is gone — seed accounts directly. */
async function createAccount(email: string) {
  const acc = await prisma.account.create({
    data: {
      email,
      password: await hashPassword(PASSWORD),
      status: 'ACTIVE',
      position_id: staffPosId,
    },
  });
  await prisma.user.create({
    data: { account_id: acc.id, first_name: 'Route' },
  });
  return acc;
}

// ── POST /register (removed) ──────────────────────────────────────────
describe('POST /api/auth/register', () => {
  test('404 — endpoint removed (internal app, accounts are created via Management User)', async () => {
    const res = await post('/register', {
      email: 'gone@example.com',
      password: PASSWORD,
      first_name: 'Gone',
    });
    expect(res.status).toBe(404);
  });
});

// ── POST /login ───────────────────────────────────────────────────────
describe('POST /api/auth/login', () => {
  test('200 with tokens and Set-Cookie header', async () => {
    await createAccount('login-r@example.com');
    const res = await post('/login', { email: 'login-r@example.com', password: PASSWORD });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.accessToken).toMatch(/^v3\.local\./);
    expect(body.data.refreshToken).toMatch(/^v3\.local\./);

    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('REFRESH-TOKEN=');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie.toLowerCase()).toContain('samesite=strict');
  });

  test('401 on wrong password', async () => {
    await createAccount('login-w@example.com');
    const res = await post('/login', { email: 'login-w@example.com', password: 'WrongPass2@' });
    expect(res.status).toBe(401);
  });

  test('422 on missing body fields', async () => {
    const res = await post('/login', {});
    expect(res.status).toBe(422);
  });
});

// ── POST /refresh ─────────────────────────────────────────────────────
describe('POST /api/auth/refresh', () => {
  test('200 with new token pair', async () => {
    await createAccount('ref-r@example.com');
    const loginRes = await post('/login', { email: 'ref-r@example.com', password: PASSWORD });
    const loginBody = await loginRes.json();
    const { refreshToken } = loginBody.data;

    const res = await post('/refresh', { refreshToken });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.accessToken).toMatch(/^v3\.local\./);
    expect(body.data.refreshToken).not.toBe(refreshToken);
  });

  test('401 without token in body or cookie', async () => {
    const res = await post('/refresh', {});
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('UnauthorizedError');
  });
});

// ── POST /logout ──────────────────────────────────────────────────────
describe('POST /api/auth/logout', () => {
  test('200 ok and clears cookie', async () => {
    await createAccount('lo-r@example.com');
    const loginRes = await post('/login', { email: 'lo-r@example.com', password: PASSWORD });
    const { refreshToken } = (await loginRes.json()).data;

    const res = await post('/logout', { refreshToken });
    expect(res.status).toBe(200);
    expect((await res.json()).data.ok).toBe(true);

    // Token should be revoked — refresh should now fail
    const retryRes = await post('/refresh', { refreshToken });
    expect(retryRes.status).toBe(401);
  });

  test('200 idempotent — no token provided', async () => {
    const res = await post('/logout', {});
    expect(res.status).toBe(200);
  });
});

// ── GET /me ───────────────────────────────────────────────────────────
describe('GET /api/auth/me', () => {
  test('200 with account data', async () => {
    await createAccount('me-r@example.com');
    const loginRes = await post('/login', { email: 'me-r@example.com', password: PASSWORD });
    const { accessToken } = (await loginRes.json()).data;

    const res = await get('/me', accessToken);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.account.email).toBe('me-r@example.com');
  });

  test('401 without Authorization header', async () => {
    const res = await app.request(`${BASE}/me`, { method: 'GET' });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('UnauthorizedError');
  });

  test('401 with invalid token', async () => {
    const res = await get('/me', 'v3.local.invalid');
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Rework `auth.service.test.ts` — drop register describe, seed via Prisma**

Replace the entire content of `apps/api/src/test/auth/auth.service.test.ts` with:

```ts
import { describe, test, expect, beforeAll } from "bun:test";
import prisma from "../../config/prisma.js";
import { hashPassword } from "../../lib/password.js";
import { decryptRefresh } from "../../lib/paseto.js";
import { login, refresh, logout, me } from "../../modules/auth/auth.service.js";

const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };
const PASSWORD = "Password1!";
let staffRoleId: string;

beforeAll(async () => {
    const role = await prisma.position.findUnique({ where: { slug: "staff" } });
    if (!role) throw new Error("STAFF position not found — run seed first");
    staffRoleId = role.id;
});

/** Register was removed — seed accounts directly via Prisma. */
async function createAccount(email: string, firstName = "Svc") {
    const acc = await prisma.account.create({
        data: {
            email,
            password: await hashPassword(PASSWORD),
            status: "ACTIVE",
            position_id: staffRoleId,
        },
    });
    await prisma.user.create({
        data: { account_id: acc.id, first_name: firstName },
    });
    return acc;
}

// ── login ─────────────────────────────────────────────────────────────
describe("login", () => {
    test("returns user + token pair on valid credentials", async () => {
        await createAccount("login1@example.com", "Login");
        const result = await login({ email: "login1@example.com", password: PASSWORD }, device);
        expect(result.user.email).toBe("login1@example.com");
        expect(result.accessToken).toMatch(/^v3\.local\./);
        expect(result.refreshToken).toMatch(/^v3\.local\./);
        expect(result.accessTokenExpiresIn).toBe(900);
        expect(result.refreshTokenExpiresIn).toBe(2592000);
    });

    test("throws UnauthorizedError on wrong password", async () => {
        await createAccount("login2@example.com");
        expect(
            login({ email: "login2@example.com", password: "WrongPass2@" }, device),
        ).rejects.toThrow("Invalid credentials");
    });

    test("throws UnauthorizedError on unknown email", () => {
        expect(
            login({ email: "nobody@example.com", password: PASSWORD }, device),
        ).rejects.toThrow("Invalid credentials");
    });

    test("throws ForbiddenError when account is SUSPENDED", async () => {
        await createAccount("suspended@example.com");
        await prisma.account.update({
            where: { email: "suspended@example.com" },
            data: { status: "SUSPENDED" },
        });
        expect(
            login({ email: "suspended@example.com", password: PASSWORD }, device),
        ).rejects.toThrow("Invalid credentials");
    });

    test("throws UnauthorizedError when account is soft-deleted", async () => {
        await createAccount("deleted@example.com");
        await prisma.account.update({
            where: { email: "deleted@example.com" },
            data: { deleted_at: new Date() },
        });
        expect(
            login({ email: "deleted@example.com", password: PASSWORD }, device),
        ).rejects.toThrow("Invalid credentials");
    });
});

// ── refresh ───────────────────────────────────────────────────────────
describe("refresh", () => {
    test("rotates refresh token and returns new token pair", async () => {
        await createAccount("ref1@example.com");
        const { refreshToken: rt1 } = await login(
            { email: "ref1@example.com", password: PASSWORD },
            device,
        );
        const result = await refresh(rt1, device);
        expect(result.accessToken).toMatch(/^v3\.local\./);
        expect(result.refreshToken).toMatch(/^v3\.local\./);
        expect(result.refreshToken).not.toBe(rt1);
    });

    test("throws UnauthorizedError when called without token", () => {
        expect(refresh(undefined, device)).rejects.toThrow("Refresh token required");
    });

    test("throws UnauthorizedError on unknown jti", () => {
        const garbage = "v3.local.garbage";
        expect(refresh(garbage, device)).rejects.toThrow();
    });

    test("throws on reuse detection and revokes entire family", async () => {
        await createAccount("reuse@example.com");
        const { refreshToken: rt1 } = await login(
            { email: "reuse@example.com", password: PASSWORD },
            device,
        );
        const { refreshToken: rt2 } = await refresh(rt1, device);
        // rt1 is now replaced — using it again triggers reuse detection
        expect(refresh(rt1, device)).rejects.toThrow("Refresh token reuse detected");
        // rt2 should also be revoked now (entire family revoked)
        expect(refresh(rt2, device)).rejects.toThrow();
    });

    test("throws on expired refresh token", async () => {
        await createAccount("expired@example.com");
        const { refreshToken: rt } = await login(
            { email: "expired@example.com", password: PASSWORD },
            device,
        );
        // Force expire the token in DB
        const claims = await decryptRefresh(rt);
        await prisma.refreshToken.update({
            where: { jti: claims.jti },
            data: { expires_at: new Date(Date.now() - 1000) },
        });
        expect(refresh(rt, device)).rejects.toThrow("Refresh token expired");
    });

    test("throws UnauthorizedError when account is SUSPENDED and revokes family", async () => {
        await createAccount("ref_susp@example.com");
        const { refreshToken: rt } = await login(
            { email: "ref_susp@example.com", password: PASSWORD },
            device,
        );
        await prisma.account.update({
            where: { email: "ref_susp@example.com" },
            data: { status: "SUSPENDED" },
        });
        await expect(refresh(rt, device)).rejects.toThrow("Invalid credentials");
        // Verify family is revoked
        const claims = await decryptRefresh(rt);
        const tokens = await prisma.refreshToken.findMany({
            where: { family_id: claims.fid, revoked_at: null }
        });
        expect(tokens.length).toBe(0);
    });

    test("throws UnauthorizedError when account is soft-deleted and revokes family", async () => {
        await createAccount("ref_del@example.com");
        const { refreshToken: rt } = await login(
            { email: "ref_del@example.com", password: PASSWORD },
            device,
        );
        await prisma.account.update({
            where: { email: "ref_del@example.com" },
            data: { deleted_at: new Date() },
        });
        await expect(refresh(rt, device)).rejects.toThrow("Invalid credentials");
        // Verify family is revoked
        const claims = await decryptRefresh(rt);
        const tokens = await prisma.refreshToken.findMany({
            where: { family_id: claims.fid, revoked_at: null }
        });
        expect(tokens.length).toBe(0);
    });
});

// ── logout ────────────────────────────────────────────────────────────
describe("logout", () => {
    test("revokes all tokens in family", async () => {
        await createAccount("lo1@example.com");
        const { refreshToken: rt } = await login(
            { email: "lo1@example.com", password: PASSWORD },
            device,
        );
        await logout(rt);
        expect(refresh(rt, device)).rejects.toThrow();
    });

    test("is idempotent — undefined token does nothing", async () => {
        await expect(logout(undefined)).resolves.toBeUndefined();
    });

    test("is idempotent — garbage token does nothing", async () => {
        await expect(logout("v3.local.garbage")).resolves.toBeUndefined();
    });
});

// ── me ────────────────────────────────────────────────────────────────
describe("me", () => {
    test("returns account data for active account", async () => {
        const acc = await createAccount("me1@example.com", "Me");
        const result = await me(acc.id);
        expect(result.account.email).toBe("me1@example.com");
        expect(result.account.profile.first_name).toBe("Me");
        expect(Array.isArray(result.account.permissions)).toBe(true);
    });

    test("throws UnauthorizedError for unknown account id", () => {
        expect(me("non-existent-id")).rejects.toThrow("Invalid credentials");
    });
});
```

- [ ] **Step 3: Run tests to verify they fail correctly**

Run: `cd apps/api && NODE_ENV=test bun test src/test/auth --serial`
Expected: the register 404 test FAILS (route still exists → 201/422); everything else PASSES (seeding no longer depends on register).

- [ ] **Step 4: Remove register from route, controller, service, shared schema**

`apps/api/src/modules/auth/auth.route.ts` — delete line 19 (`authRoute.post('/register', ...)`) and remove `RequestRegisterSchema` from the import on line 5:

```ts
import { RequestLoginSchema, RequestRefreshSchema } from "./auth.schema.js";
```

`apps/api/src/modules/auth/auth.controller.ts` — delete the `registerHandler` function (lines 41–46) and remove `RequestRegisterDTO` from the type import on line 9:

```ts
import type { RequestLoginDTO, RequestRefreshDTO } from './auth.schema.js';
```

`apps/api/src/modules/auth/auth.service.ts` — delete the `register` function (lines 20–68) and `const DEFAULT_POSITION_SLUG = "staff";` (line 18); remove `RequestRegisterDTO` from the type import on line 13:

```ts
import type { RequestLoginDTO, DeviceMeta } from "./auth.schema.js";
```

`packages/shared/src/auth/auth.schema.ts` — delete `RequestRegisterSchema` and `RequestRegisterDTO` (lines 3–9). The file keeps `RequestLoginSchema` and `RequestRefreshSchema`.

- [ ] **Step 5: Run auth suite to verify it passes**

Run: `cd apps/api && NODE_ENV=test bun test src/test/auth --serial`
Expected: PASS — register 404 test green, login/refresh/logout/me green.

- [ ] **Step 6: Grep for dangling references + typecheck**

Run: `rtk grep -rn "RequestRegister\|registerHandler\|authService.register" apps/api/src packages/shared/src`
Expected: no matches.
Run: `cd apps/api && bun run typecheck && cd ../../packages/shared && bun run typecheck`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/auth/ apps/api/src/test/auth/ packages/shared/src/auth/auth.schema.ts
git commit -m "fix(auth): remove public register endpoint

Internal app — account creation lives in Management User behind
requireSystem. Auth tests now seed accounts directly via Prisma."
```

---

### Task 5: FE — remove register

**Files:**
- Delete: `apps/web/src/app/(auth)/register.tsx`
- Delete: `apps/web/src/features/auth/components/register-page.tsx`
- Delete: `apps/web/src/features/auth/components/register-form.tsx`
- Modify: `apps/web/src/features/auth/components/index.ts`
- Modify: `apps/web/src/features/auth/auth.service.ts:4-13,57-58`
- Modify: `apps/web/src/features/auth/use.auth.ts:19-27,34-69`
- Modify: `apps/web/src/features/auth/auth.schema.ts:5-10,21,47-56`
- Modify: `apps/web/src/features/auth/components/login-page.tsx:47-56`
- Modify: `apps/web/src/features/auth/components/login-form.tsx:38-44`
- Modify: `apps/web/src/test/auth/auth.schema.test.ts:2,21-44`
- Regenerate: `apps/web/src/routeTree.gen.ts` (via `bun run build` — never hand-edit)

**Interfaces:**
- Consumes: nothing (FE register mirror is local — independent of Task 4).
- Produces: `useFormAuth()` now returns `{ login }` only. No `/register` route in the route tree.

- [ ] **Step 1: Delete the three register files**

```bash
rm "apps/web/src/app/(auth)/register.tsx" \
   apps/web/src/features/auth/components/register-page.tsx \
   apps/web/src/features/auth/components/register-form.tsx
```

- [ ] **Step 2: Strip register from the barrel, service, hook, schema**

`apps/web/src/features/auth/components/index.ts` — full new content:

```ts
export * from "./login-form";
export * from "./login-page";
```

`apps/web/src/features/auth/auth.service.ts` — remove `ResponseRegisterDTO, RequestRegisterDTO` from the type import and delete the `register` export (lines 57–58). The import becomes:

```ts
import type {
  ResponseLoginDTO,
  RequestLoginDTO,
  ResponseLogoutDTO,
  ResponseMeDTO,
  ResponseRefreshDTO,
  RequestRefreshDTO,
} from "./auth.schema";
```

`apps/web/src/features/auth/use.auth.ts` — remove `ResponseRegisterDTO, RequestRegisterDTO` from the type import; in `useFormAuth`, delete the `register` mutation and the now-unused `navigate` (register was its only user in this hook):

```ts
/** WRITE — login. */
export const useFormAuth = () => {
  const qc = useQueryClient();
  const setSession = useSetAtom(setSessionAtom);

  const login = useMutation<ResponseLoginDTO, ApiClientError, RequestLoginDTO>({
    mutationKey: ["auth.login"],
    mutationFn: (input) => authService.login(input),
    onSuccess: (data) => {
      setSession({
        user: data.user,
        tokens: {
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          accessTokenExpiresIn: data.accessTokenExpiresIn,
          refreshTokenExpiresIn: data.refreshTokenExpiresIn,
        },
      });
      void qc.invalidateQueries({ queryKey: ["auth.me"], type: "all" });
      // Drop any prior user's personal caches so a new login never sees stale data.
      qc.removeQueries({ queryKey: ["me"] });
      qc.removeQueries({ queryKey: ["me.address"] });
    },
  });

  return { login };
};
```

(Keep the `useNavigate` import only if still used by `useActionAuth` in the same file — it is; do not remove the import.)

`apps/web/src/features/auth/auth.schema.ts` — delete `RequestRegisterSchema` (lines 5–10), `RequestRegisterDTO` (line 21), `RegisterAccount` (lines 47–53), and `ResponseRegisterDTO` (line 56).

- [ ] **Step 3: Remove the register link + redirect guard**

`apps/web/src/features/auth/components/login-page.tsx` — delete the "Belum memiliki akun?" block (lines 48–56):

```tsx
        <div className="flex flex-col items-center space-y-4">
          <p className="text-[10px] text-muted-foreground/40 font-medium uppercase tracking-widest">
            © 2026 Mandalika Gold ERP &middot; v1.0.0
          </p>
        </div>
```

(Also remove `Link` from the `@tanstack/react-router` import **only if** no longer used — the logo at line 15 still uses `Link`, so keep it.)

`apps/web/src/features/auth/components/login-form.tsx` — the `isSafeNext` guard loses the register clause:

```ts
      const isSafeNext =
        !!next &&
        next.startsWith("/") &&
        !next.startsWith("//") &&
        !next.startsWith("/login");
```

- [ ] **Step 4: Update the web schema test**

`apps/web/src/test/auth/auth.schema.test.ts` — remove `RequestRegisterSchema` from the import (line 2) and delete the whole `describe("RequestRegisterSchema", ...)` block (lines 21–44):

```ts
import { RequestLoginSchema, RequestRefreshSchema } from "@/features/auth/auth.schema";
```

- [ ] **Step 5: Regenerate the route tree + verify**

Run: `cd apps/web && bun run build`
Expected: build succeeds; `git diff src/routeTree.gen.ts` shows the `/(auth)/register` route removed.

Run: `cd apps/web && bun run check && bun run test`
Expected: tsc clean, vitest PASS.

Run: `rtk grep -rn "register" apps/web/src/features/auth apps/web/src/app`
Expected: only `registerAuthBridge` / `registered` hits in `auth.bridge.ts` (unrelated event-bridge naming — keep).

- [ ] **Step 6: Commit**

```bash
git add -A apps/web/src
git commit -m "fix(web): remove register page, form, service, and login-page link"
```

---

### Task 6: FE — user data layer: `deleted` param + `restore`

**Files:**
- Modify: `apps/web/src/features/user/user.schema.ts:54-58`
- Modify: `apps/web/src/features/user/user.service.ts:14-25,57-58`
- Modify: `apps/web/src/features/user/use.user.ts:100-118,122-164`

**Interfaces:**
- Consumes: `PATCH /api/app/users/:id/restore` from Task 3; shared `deleted` flag from Task 1.
- Produces: `QueryUserDTO.deleted?: boolean` (FE local); `userService.restore(id)`; `useActionUser(id).restore` mutation; `useUserTableState().deleted: boolean` + `.setDeleted(v: boolean)`. Consumed by Task 7 UI.

- [ ] **Step 1: FE schema — boolean override**

TanStack Router's `validateSearch` receives real booleans from the URL parser, not strings — so the FE overrides the shared `stringbool` with `z.boolean()`:

In `apps/web/src/features/user/user.schema.ts`:

```ts
export const QueryUserSchema = SharedQueryUserSchema.extend({
    status: UserStatusSchema.optional(),
    // Router search params arrive as real booleans (JSON-parsed), while the
    // shared schema's stringbool expects query-string "true"/"false".
    deleted: z.boolean().optional(),
});
```

- [ ] **Step 2: FE service — forward `deleted`, add `restore`**

In `apps/web/src/features/user/user.service.ts`, extend `list`'s `searchParams` and add `restore` after `softDelete`:

```ts
export const list = (params: QueryUserDTO = {}): Promise<ResponseUserListDTO> =>
    apiFetch<ResponseUserListDTO>(BASE, {
        // QueryUserDTO is z.input (page/take are coerced → `unknown`), so normalise
        // to the primitive shape `searchParams` accepts; nullish values are dropped.
        searchParams: {
            search: params.search,
            position_id: params.position_id,
            status: params.status,
            deleted: params.deleted,
            page: params.page as number | undefined,
            take: params.take as number | undefined,
        },
    });
```

```ts
export const restore = (id: string): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(`${BASE}/${id}/restore`, { method: "PATCH" });
```

- [ ] **Step 3: Hook — `restore` mutation + `deleted` table state**

In `apps/web/src/features/user/use.user.ts`:

Add to `useActionUser` (after `softDelete`, before the return):

```ts
    const restore = useMutation<unknown, ResponseError, void>({
        mutationFn: () => userService.restore(id),
        onSuccess: () => {
            setNotif({ title: "Pulihkan User", message: "User berhasil dipulihkan" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    return { changePosition, changeStatus, resetPassword, softDelete, hardDelete, restore };
```

In `useUserTableState`, add `deleted` to `queryParams` and expose a setter (page resets on switch):

```ts
    const queryParams = useMemo<QueryUserDTO>(
        () => ({
            take: search.take ?? 20,
            page: search.page ?? 1,
            search: search.search,
            position_id: search.position_id,
            status: search.status,
            deleted: search.deleted,
        }),
        [search],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        status: search.status,
        positionId: search.position_id,
        deleted: search.deleted ?? false,
        page: search.page ?? 1,
        take: search.take ?? 20,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setStatus: (s?: QueryUserOutputDTO["status"]) => patch({ status: s, page: 1 }),
        setPosition: (pid?: string) => patch({ position_id: pid, page: 1 }),
        setDeleted: (v: boolean) => patch({ deleted: v || undefined, page: 1 }),
    };
```

(`v || undefined` keeps the active view's URL clean — `deleted=false` never serializes. No `user.queries.ts` change needed: the query key is `["user.list", params]` and `params` now carries `deleted`.)

- [ ] **Step 4: Typecheck**

Run: `cd apps/web && bun run check`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/user/user.schema.ts apps/web/src/features/user/user.service.ts apps/web/src/features/user/use.user.ts
git commit -m "feat(web/user): deleted search param + restore mutation"
```

---

### Task 7: FE — trash tab UI + per-view row actions

**Files:**
- Modify: `apps/web/src/features/user/components/table/columns.tsx`
- Create: `apps/web/src/features/user/components/dialogs/restore.tsx`
- Modify: `apps/web/src/features/user/components/index.tsx`

**Interfaces:**
- Consumes: `useActionUser(id).restore`, `useUserTableState().deleted/.setDeleted` from Task 6; `Tabs` from `@/components/ui/tabs`.
- Produces: `UserColumns({ onAction, view })` with `view: "active" | "deleted"`; `UserRowAction` union gains `"restore"`; `RestoreDialog`.

- [ ] **Step 1: Columns — add `view`, split the action menu**

In `apps/web/src/features/user/components/table/columns.tsx`:

Extend the action union and options type:

```ts
/** Row actions surfaced from the kebab menu, dispatched up to the list page. */
export type UserRowAction =
    | "edit"
    | "position"
    | "status"
    | "reset"
    | "soft-delete"
    | "hard-delete"
    | "restore";
```

```ts
type ColumnsOptions = {
    onAction: (user: ResponseUserDTO, action: UserRowAction) => void;
    /** Active list vs trash — decides which row actions are offered. */
    view: "active" | "deleted";
};

export const UserColumns = ({ onAction, view }: ColumnsOptions): ColumnDef<ResponseUserDTO>[] => [
```

Replace the `actions` column cell so the menu depends on `view` (imports: add `ArchiveRestore` to the lucide import list):

```tsx
    {
        id: "actions",
        header: "",
        cell: ({ row }) => {
            const user = row.original;
            // is_restricted (Developer/is_system) → BE 403s every mutation, so the
            // whole action menu is locked out.
            if (user.is_restricted) {
                return (
                    <div className="flex justify-end pr-2">
                        <Lock className="size-4 text-muted-foreground/50" aria-label="Aksi terkunci" />
                    </div>
                );
            }
            return (
                <div className="flex justify-end">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label="Aksi">
                                <MoreHorizontal className="size-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                Aksi
                            </DropdownMenuLabel>
                            {view === "active" ? (
                                <>
                                    <DropdownMenuItem onClick={() => onAction(user, "edit")}>
                                        <Pencil className="size-4" /> Edit Profil
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "position")}>
                                        <UserCog className="size-4" /> Ganti Posisi
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "status")}>
                                        <ShieldCheck className="size-4" /> Ubah Status
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "reset")}>
                                        <KeyRound className="size-4" /> Reset Password
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onClick={() => onAction(user, "soft-delete")}
                                        className="text-amber-600 focus:text-amber-600"
                                    >
                                        <Trash2 className="size-4" /> Hapus
                                    </DropdownMenuItem>
                                </>
                            ) : (
                                <>
                                    <DropdownMenuItem onClick={() => onAction(user, "restore")}>
                                        <ArchiveRestore className="size-4" /> Pulihkan
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onClick={() => onAction(user, "hard-delete")}
                                        className="text-destructive focus:text-destructive"
                                    >
                                        <Trash2 className="size-4" /> Hapus Permanen
                                    </DropdownMenuItem>
                                </>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            );
        },
    },
```

- [ ] **Step 2: Restore dialog**

Create `apps/web/src/features/user/components/dialogs/restore.tsx` (same pattern as the soft-delete confirm dialog):

```tsx
import { ArchiveRestore } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionUser } from "../../use.user";
import type { ResponseUserDTO } from "../../user.schema";

type Props = { user: ResponseUserDTO; open: boolean; onClose: () => void };

export function RestoreDialog({ user, open, onClose }: Props) {
    const { restore } = useActionUser(user.id);

    const submit = () => {
        restore.mutate(undefined, { onSuccess: onClose });
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <ArchiveRestore className="size-5 text-primary" /> Pulihkan User
                    </DialogTitle>
                    <DialogDescription>
                        Akun <strong>{user.email}</strong> akan dipulihkan dan kembali muncul di
                        daftar user aktif.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Batal
                    </Button>
                    <Button type="button" onClick={submit} disabled={restore.isPending}>
                        Pulihkan
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 3: Page — tabs + view-aware columns + restore dialog wiring**

In `apps/web/src/features/user/components/index.tsx`:

Add imports:

```tsx
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RestoreDialog } from "./dialogs/restore";
```

Derive the view and pass it to the columns memo (replacing the existing memo):

```tsx
    const view = table.deleted ? "deleted" : "active";
    const columns = useMemo(
        () => UserColumns({ onAction: (user, action) => setActive({ user, action }), view }),
        [setActive, view],
    );
```

Insert the tab switcher directly above the filter `<Card>`:

```tsx
            <Tabs value={view} onValueChange={(v) => table.setDeleted(v === "deleted")}>
                <TabsList>
                    <TabsTrigger value="active">Aktif</TabsTrigger>
                    <TabsTrigger value="deleted">Terhapus</TabsTrigger>
                </TabsList>
            </Tabs>
```

Add the restore dialog next to the other action dialogs:

```tsx
            {active?.action === "restore" ? (
                <RestoreDialog user={active.user} open onClose={closeAction} />
            ) : null}
```

("Tambah User" button and filters stay as-is on both tabs — the create dialog is view-independent.)

- [ ] **Step 4: Typecheck + tests**

Run: `cd apps/web && bun run check && bun run test`
Expected: clean + PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/user/components/
git commit -m "feat(web/user): trash tab with restore and purge, drop hard delete from active rows"
```

---

### Task 8: Full verification sweep

**Files:** none (verification only).

- [ ] **Step 1: API full suite**

Run: `cd apps/api && bun run test`
Expected: all suites PASS (auth, user, conventions r002–r007, arch tests).

- [ ] **Step 2: Shared + web gates**

Run: `cd packages/shared && bun run gate && cd ../../apps/web && bun run gate`
Expected: tsc clean, tests PASS in both.

- [ ] **Step 3: Dangling-reference grep**

Run: `rtk grep -rn "RequestRegister\|ResponseRegister\|register-form\|register-page\|RegisterPage\|RegisterForm" apps packages --include="*.ts" --include="*.tsx"`
Expected: no matches (routeTree.gen.ts regenerated in Task 5).

- [ ] **Step 4: Manual smoke (dev servers)**

Run `bun run dev` at the repo root (or per-app). As a Developer account:
- `/user`: own row + developer rows absent; active rows have no "Hapus Permanen".
- Soft-delete a test user → switches to "Terhapus" tab → row appears with Pulihkan/Hapus Permanen.
- Restore it → back in "Aktif" tab.
- `POST /api/auth/register` → 404; `/register` in the web app → not found.
