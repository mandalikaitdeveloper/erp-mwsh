# User Management ERP — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementasi modul admin User Management ERP dengan 9 endpoint CRUD, guard `requireSystem`, dan ekstensi token PASETO untuk field `is_system`.

**Architecture:** Token PASETO di-extend dengan `is_system: boolean` dari `Position.is_system` (Approach 1). Middleware `requireSystem` guard semua endpoint berdasarkan `role === 'developer' || is_system`. Privilege guard di service layer memblok mutasi pada target Developer/is_system.

**Tech Stack:** Hono, Prisma, Bun, PASETO v3.local, Zod, bun:test (integration tests terhadap DB nyata)

## Global Constraints

- Runtime: Bun (bukan Node). Gunakan `bun test`, `bun run`, bukan `npm`/`node`.
- Import: selalu gunakan ekstensi `.js` di import path (meski file `.ts`) — ESM convention project ini.
- Prisma client: import dari `"../../../../config/prisma.js"` (relative, bukan `@prisma/client` langsung).
- Error classes: `NotFoundError`, `ForbiddenError`, `ConflictError`, `ValidationError` dari `"../../../../lib/errors.js"`.
- `isPrismaUniqueError(err)` dari `"../../../../lib/prisma-errors.js"` — gunakan ini untuk catch P2002.
- `logActivity(c, activity, description)` dari `"../../../../lib/activity-logger.js"` — di controller layer.
- `logActivityFor(email, activity, description)` — di service layer (tidak ada Context).
- `sendSuccess(c, data, status?)` dari `"../../../../lib/api.response.js"` — default status 200.
- `getValidated<T>(c, "json" | "query")` dari `"../../../../lib/validator.js"` — extract validated body.
- `hashPassword(plain)` dari `"../../../../lib/password.js"` — returns `Promise<string>`.
- Tests: gunakan `describe/test/expect/beforeAll/afterAll` dari `"bun:test"`. Integration test, bukan mock.
- Test cleanup: selalu `afterAll` hapus data dengan prefix `PREFIX = \`test-user-${Date.now()}\``.
- TDD: tulis test gagal → verify gagal → implement minimal → verify pass → commit.

---

## File Map

| File                                              | Action | Tanggung Jawab                                           |
| ------------------------------------------------- | ------ | -------------------------------------------------------- |
| `src/lib/paseto.ts`                               | Modify | Tambah `is_system: boolean` ke `AccessClaims`            |
| `src/types/index.ts`                              | Modify | Tambah `is_system: boolean` ke `RequestUser`             |
| `src/middleware/auth.ts`                          | Modify | Set `is_system` dari claims ke Context                   |
| `src/modules/auth/auth.service.ts`                | Modify | Include `is_system` di `encryptAccess` (login + refresh) |
| `src/lib/paseto.test.ts`                          | Modify | Update roundtrip test untuk `is_system`                  |
| `src/middleware/system.ts`                        | Create | `requireSystem` middleware                               |
| `src/modules/application/user/user.schema.ts`     | Create | 5 Zod schemas + type exports                             |
| `src/modules/application/user/user.service.ts`    | Create | 8 exported functions + 4 helpers                         |
| `src/modules/application/user/user.controller.ts` | Create | 9 HTTP handlers                                          |
| `src/modules/application/user/user.route.ts`      | Create | Hono router + middleware chain                           |
| `src/modules/application/app.routes.ts`           | Modify | Mount user route di `/users`                             |
| `src/test/user/user.service.test.ts`              | Create | Integration tests semua service functions                |

---

### Task 1: Extend PASETO token dengan `is_system`

**Files:**

- Modify: `src/lib/paseto.ts:6`
- Modify: `src/types/index.ts:1-7`
- Modify: `src/middleware/auth.ts:20`
- Modify: `src/modules/auth/auth.service.ts:82,120,206,212`
- Modify: `src/lib/paseto.test.ts:13`

**Interfaces:**

- Produces: `AccessClaims.is_system: boolean`, `RequestUser.is_system: boolean` — dikonsumsi Task 2, 3, 6.

- [ ] **Step 1: Tulis failing test di paseto.test.ts**

Update test roundtrip di `src/lib/paseto.test.ts` — tambah `is_system` ke encryptAccess call dan verify field preserved:

```ts
// Ganti test "roundtrip preserves all claims" yang ada (describe 'encryptAccess / decryptAccess'):
test("roundtrip preserves all claims", async () => {
    const token = await encryptAccess({
        sub: "acc-1",
        role: "staff",
        perms: ["auth:login"],
        is_system: false,
    });
    expect(token).toMatch(/^v3\.local\./);
    const claims = await decryptAccess(token);
    expect(claims.sub).toBe("acc-1");
    expect(claims.role).toBe("staff");
    expect(claims.perms).toEqual(["auth:login"]);
    expect(claims.is_system).toBe(false);
    expect(claims.type).toBe("access");
});

// Tambah test baru setelahnya:
test("roundtrip preserves is_system: true", async () => {
    const token = await encryptAccess({
        sub: "dev-1",
        role: "developer",
        perms: [],
        is_system: true,
    });
    const claims = await decryptAccess(token);
    expect(claims.is_system).toBe(true);
});
```

- [ ] **Step 2: Run test — verify gagal**

```bash
rtk bun test src/lib/paseto.test.ts
```

Expected: type error atau test fail karena `is_system` belum ada di `AccessClaims`.

- [ ] **Step 3: Update `src/lib/paseto.ts`**

```ts
// Baris 6 — ganti:
export type AccessClaims = {
    sub: string;
    role: string;
    perms: string[];
    type: "access";
};
// Menjadi:
export type AccessClaims = {
    sub: string;
    role: string;
    perms: string[];
    is_system: boolean;
    type: "access";
};
```

- [ ] **Step 4: Update `src/types/index.ts`**

```ts
// Ganti seluruh RequestUser type:
export type RequestUser = {
    id: string;
    role: string;
    perms: string[];
    email?: string;
    is_system: boolean;
};
```

- [ ] **Step 5: Update `src/middleware/auth.ts` baris 20**

```ts
// Ganti:
c.set("user", { id: claims.sub, role: claims.role, perms: claims.perms });
// Menjadi:
c.set("user", {
    id: claims.sub,
    role: claims.role,
    perms: claims.perms,
    is_system: claims.is_system,
});
```

- [ ] **Step 6: Update `src/modules/auth/auth.service.ts` — 4 perubahan**

Perubahan 1 — baris ~82, tambah `is_system: true` ke select login:

```ts
// Ganti:
position: { select: { slug: true, permissions: true } },
// Menjadi (di dalam login query, include position):
position: { select: { slug: true, permissions: true, is_system: true } },
```

Perubahan 2 — baris ~120, tambah `is_system` ke encryptAccess di login:

```ts
// Ganti:
encryptAccess({ sub: account.id, role: account.position.slug, perms }),
// Menjadi:
encryptAccess({ sub: account.id, role: account.position.slug, perms, is_system: account.position.is_system }),
```

Perubahan 3 — baris ~206, tambah `is_system: true` ke select refresh:

```ts
// Ganti:
include: { position: { select: { slug: true, permissions: true } } },
// Menjadi (di dalam refresh, findUniqueOrThrow):
include: { position: { select: { slug: true, permissions: true, is_system: true } } },
```

Perubahan 4 — baris ~212, tambah `is_system` ke encryptAccess di refresh:

```ts
// Ganti:
encryptAccess({ sub: account.id, role: account.position.slug, perms }),
// Menjadi:
encryptAccess({ sub: account.id, role: account.position.slug, perms, is_system: account.position.is_system }),
```

- [ ] **Step 7: Run paseto tests — verify pass**

```bash
rtk bun test src/lib/paseto.test.ts
```

Expected: semua tests PASS.

- [ ] **Step 8: TypeScript check**

```bash
rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 9: Commit**

```bash
rtk git add src/lib/paseto.ts src/types/index.ts src/middleware/auth.ts src/modules/auth/auth.service.ts src/lib/paseto.test.ts
rtk git commit -m "feat(auth): extend PASETO token with is_system field for requireSystem guard"
```

---

### Task 2: `requireSystem` middleware + `user.schema.ts`

**Files:**

- Create: `src/middleware/system.ts`
- Create: `src/modules/application/user/user.schema.ts`

**Interfaces:**

- Produces: `requireSystem` (dipakai Task 6 di user.route.ts), semua User schema types (dipakai Task 3–6).

- [ ] **Step 1: Buat `src/middleware/system.ts`**

```ts
import type { MiddlewareHandler } from "hono";
import { ForbiddenError } from "../lib/errors.js";
import type { RequestUser } from "../types/index.js";

export const requireSystem: MiddlewareHandler<{
    Variables: { user: RequestUser };
}> = async (c, next) => {
    const user = c.get("user");
    if (user.role !== "developer" && !user.is_system) {
        throw new ForbiddenError(
            "Akses terbatas untuk Developer atau System position",
        );
    }
    await next();
};
```

- [ ] **Step 2: Buat `src/modules/application/user/user.schema.ts`**

> **Iron Law**: schema file hanya base schema. Consumer layer (route) yang `.omit()` / `.pick()` / `.partial()`. Tidak boleh ada `RequestCreate...`, `RequestUpdate...`, `RequestChange...` di file ini.

```ts
import { z } from "zod";

// ─── Request ──────────────────────────────────────────────────────
// Semua field yang mungkin ada di request body (create ATAU update ATAU status).
// Route layer terapkan .omit() / .pick() / .partial() sesuai operasi.
export const RequestUserSchema = z.object({
    email: z
        .string({ message: "Email harus berupa teks" })
        .email("Format email tidak valid"),
    password: z
        .string({ message: "Password harus berupa teks" })
        .min(8, "Password minimal 8 karakter"),
    position_id: z
        .string({ message: "Position ID harus berupa teks" })
        .guid("ID posisi tidak valid"),
    first_name: z
        .string({ message: "Nama depan harus berupa teks" })
        .min(1, "Nama depan tidak boleh kosong")
        .max(100, "Nama depan maksimal 100 karakter"),
    last_name: z
        .string({ message: "Nama belakang harus berupa teks" })
        .max(100, "Nama belakang maksimal 100 karakter")
        .nullable()
        .optional(),
    status: z.enum(["ACTIVE", "PENDING", "SUSPENDED"], {
        message: "Status tidak valid",
    }),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

// ─── Response ─────────────────────────────────────────────────────
export const ResponseUserSchema = z.object({
    id: z.string({ message: "ID harus berupa teks" }).guid(),
    email: z.string({ message: "Email harus berupa teks" }),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"], {
        message: "Status tidak valid",
    }),
    is_restricted: z.boolean({ message: "is_restricted harus berupa boolean" }),
    position: z.object({
        id: z.string().guid(),
        name: z.string(),
        slug: z.string(),
        is_system: z.boolean(),
    }),
    profile: z.object({
        first_name: z.string(),
        last_name: z.string().nullable(),
        photo: z.string().nullable(),
        phone: z.string().nullable(),
        whatsapp: z.string().nullable(),
    }),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

// ─── Query ────────────────────────────────────────────────────────
export const QueryUserSchema = z.object({
    search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
    position_id: z
        .string({ message: "Position ID harus berupa teks" })
        .guid("ID posisi tidak valid")
        .optional(),
    status: z
        .enum(["ACTIVE", "PENDING", "SUSPENDED"], {
            message: "Status tidak valid",
        })
        .optional(),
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
export type QueryUserDTO = z.input<typeof QueryUserSchema>;

// ─── Param ────────────────────────────────────────────────────────
export const ParamUserSchema = z.object({
    id: z.string({ message: "ID harus berupa teks" }).guid("ID tidak valid"),
});
export type ParamUserDTO = z.input<typeof ParamUserSchema>;
```

- [ ] **Step 3: Verify linter rule R005**

```bash
(cd /Users/flamboyan/Documents/api && bun run check:conventions --rule R005-schema-dto-export)
```

Expected: 0 violations — setiap `XSchema` ekspor punya `XDTO` export.

- [ ] **Step 4: TypeScript check**

```bash
rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 5: Commit**

```bash
rtk git add src/middleware/system.ts src/modules/application/user/user.schema.ts
rtk git commit -m "feat(user): add requireSystem middleware and user Zod schemas (single base schema SOP)"
```

---

### Task 3: User service — `list` dan `getById`

**Files:**

- Create: `src/modules/application/user/user.service.ts`
- Create: `src/test/user/user.service.test.ts`

**Interfaces:**

- Consumes: `QueryUserDTO`, `RequestUserDTO` dari `user.schema.ts` (Task 2).
- Produces:
    - `list(query: QueryUserDTO): Promise<{ items: UserListItem[]; total: number; page: number; take: number }>`
    - `getById(id: string): Promise<ResponseUserDTO>`

- [ ] **Step 1: Tulis failing tests untuk `list` dan `getById`**

Buat file `src/test/user/user.service.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import { NotFoundError } from "../../lib/errors.js";
import * as UserService from "../../modules/application/user/user.service.js";

const PREFIX = `test-user-${Date.now()}`;
let divId: string;
let regularPosId: string;
let protectedPosId: string; // is_system: true

async function createAccount(
    email: string,
    positionId: string,
    firstName = "Test",
) {
    const acc = await prisma.account.create({
        data: {
            email,
            password: "dummy-hash",
            status: "ACTIVE",
            position_id: positionId,
        },
    });
    await prisma.user.create({
        data: { account_id: acc.id, first_name: firstName, last_name: "User" },
    });
    return acc;
}

beforeAll(async () => {
    const div = await prisma.division.create({
        data: { name: "User Test Div", slug: `${PREFIX}-div` },
    });
    divId = div.id;

    const reg = await prisma.position.create({
        data: {
            division_id: divId,
            name: "Finance",
            slug: `${PREFIX}-finance`,
            permissions: [],
            is_system: false,
        },
    });
    regularPosId = reg.id;

    const prot = await prisma.position.create({
        data: {
            division_id: divId,
            name: "Protected",
            slug: `${PREFIX}-protected`,
            permissions: [],
            is_system: true,
        },
    });
    protectedPosId = prot.id;
});

afterAll(async () => {
    await prisma.account.deleteMany({ where: { email: { contains: PREFIX } } });
    await prisma.position.deleteMany({
        where: { slug: { startsWith: PREFIX } },
    });
    await prisma.division.deleteMany({
        where: { slug: { startsWith: PREFIX } },
    });
});

describe("list", () => {
    test("returns paginated list excluding soft-deleted", async () => {
        const acc = await createAccount(`${PREFIX}-list1@t.com`, regularPosId);
        const softDeleted = await createAccount(
            `${PREFIX}-list-del@t.com`,
            regularPosId,
        );
        await prisma.account.update({
            where: { id: softDeleted.id },
            data: { deleted_at: new Date() },
        });

        const result = await UserService.list({ page: 1, take: 50 });
        const ids = result.items.map((i) => i.id);
        expect(ids).toContain(acc.id);
        expect(ids).not.toContain(softDeleted.id);
    });

    test("marks protected accounts as is_restricted", async () => {
        const prot = await createAccount(
            `${PREFIX}-list-prot@t.com`,
            protectedPosId,
        );
        const reg = await createAccount(
            `${PREFIX}-list-reg@t.com`,
            regularPosId,
        );

        const result = await UserService.list({ page: 1, take: 50 });
        const protItem = result.items.find((i) => i.id === prot.id);
        const regItem = result.items.find((i) => i.id === reg.id);
        expect(protItem?.is_restricted).toBe(true);
        expect(regItem?.is_restricted).toBe(false);
    });

    test("filters by status", async () => {
        const suspended = await createAccount(
            `${PREFIX}-list-sus@t.com`,
            regularPosId,
        );
        await prisma.account.update({
            where: { id: suspended.id },
            data: { status: "SUSPENDED" },
        });

        const result = await UserService.list({
            status: "SUSPENDED",
            page: 1,
            take: 50,
        });
        expect(result.items.every((i) => i.status === "SUSPENDED")).toBe(true);
        expect(result.items.some((i) => i.id === suspended.id)).toBe(true);
    });

    test("filters by position_id", async () => {
        const acc = await createAccount(
            `${PREFIX}-list-pos@t.com`,
            regularPosId,
        );
        const result = await UserService.list({
            position_id: regularPosId,
            page: 1,
            take: 50,
        });
        expect(result.items.every((i) => i.position.id === regularPosId)).toBe(
            true,
        );
    });

    test("searches by first_name", async () => {
        await createAccount(`${PREFIX}-srch@t.com`, regularPosId, "Budi");
        const result = await UserService.list({
            search: "Budi",
            page: 1,
            take: 50,
        });
        expect(result.items.length).toBeGreaterThan(0);
    });

    test("returns correct pagination shape", async () => {
        const result = await UserService.list({ page: 1, take: 5 });
        expect(result).toHaveProperty("items");
        expect(result).toHaveProperty("total");
        expect(result.page).toBe(1);
        expect(result.take).toBe(5);
    });
});

describe("getById", () => {
    test("returns user detail", async () => {
        const acc = await createAccount(
            `${PREFIX}-get1@t.com`,
            regularPosId,
            "Alice",
        );
        const detail = await UserService.getById(acc.id);
        expect(detail.id).toBe(acc.id);
        expect(detail.email).toBe(`${PREFIX}-get1@t.com`);
        expect(detail.profile.first_name).toBe("Alice");
        expect(detail.position.id).toBe(regularPosId);
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(
            UserService.getById("00000000-0000-0000-0000-000000000099"),
        ).rejects.toThrow(NotFoundError);
    });

    test("throws NotFoundError for soft-deleted account", async () => {
        const acc = await createAccount(
            `${PREFIX}-get-del@t.com`,
            regularPosId,
        );
        await prisma.account.update({
            where: { id: acc.id },
            data: { deleted_at: new Date() },
        });
        await expect(UserService.getById(acc.id)).rejects.toThrow(
            NotFoundError,
        );
    });
});
```

- [ ] **Step 2: Run — verify gagal**

```bash
rtk bun test src/test/user/user.service.test.ts
```

Expected: FAIL — `user.service.js` tidak ditemukan.

- [ ] **Step 3: Buat `src/modules/application/user/user.service.ts`**

```ts
import prisma from "../../../../config/prisma.js";
import {
    NotFoundError,
    ForbiddenError,
    ConflictError,
} from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { hashPassword } from "../../../../lib/password.js";
import type { QueryUserDTO, RequestUserDTO } from "./user.schema.js";

// ── helpers ───────────────────────────────────────────────────────────────────

const POSITION_SELECT = {
    id: true,
    name: true,
    slug: true,
    is_system: true,
} as const;
const PROFILE_SELECT = {
    first_name: true,
    last_name: true,
    photo: true,
    phone: true,
    whatsapp: true,
} as const;

function isProtected(position: { slug: string; is_system: boolean }): boolean {
    return position.slug === "developer" || position.is_system;
}

async function revokeAllTokens(accountId: string): Promise<void> {
    await prisma.refreshToken.updateMany({
        where: { account_id: accountId, revoked_at: null },
        data: { revoked_at: new Date() },
    });
}

async function fetchManageable(id: string) {
    const account = await prisma.account.findFirst({
        where: { id, deleted_at: null },
        include: {
            position: { select: POSITION_SELECT },
            user: { select: PROFILE_SELECT },
        },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan");
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }
    return account;
}

function generateTempPassword(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#";
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

// ── exports ───────────────────────────────────────────────────────────────────

export async function list(query: QueryUserDTO) {
    const { search, position_id, status, page = 1, take = 20 } = query;
    const where = {
        deleted_at: null,
        ...(status && { status }),
        ...(position_id && { position_id }),
        ...(search && {
            OR: [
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
                { email: { contains: search, mode: "insensitive" as const } },
            ],
        }),
    };

    const [items, total] = await Promise.all([
        prisma.account.findMany({
            where,
            orderBy: { created_at: "desc" },
            skip: (page - 1) * take,
            take,
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        }),
        prisma.account.count({ where }),
    ]);

    return {
        items: items.map((a) => ({
            id: a.id,
            email: a.email,
            status: a.status,
            is_restricted: isProtected(a.position),
            position: {
                id: a.position.id,
                name: a.position.name,
                slug: a.position.slug,
                is_system: a.position.is_system,
            },
            profile: {
                first_name: a.user?.first_name ?? "",
                last_name: a.user?.last_name ?? null,
                photo: a.user?.photo ?? null,
                phone: a.user?.phone ?? null,
                whatsapp: a.user?.whatsapp ?? null,
            },
            created_at: a.created_at,
            updated_at: a.updated_at,
        })),
        total,
        page,
        take,
    };
}

export async function getById(id: string) {
    const account = await prisma.account.findFirst({
        where: { id, deleted_at: null },
        include: {
            position: { select: POSITION_SELECT },
            user: { select: PROFILE_SELECT },
        },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan");

    return {
        id: account.id,
        email: account.email,
        status: account.status,
        is_restricted: isProtected(account.position),
        position: {
            id: account.position.id,
            name: account.position.name,
            slug: account.position.slug,
            is_system: account.position.is_system,
        },
        profile: {
            first_name: account.user?.first_name ?? "",
            last_name: account.user?.last_name ?? null,
            photo: account.user?.photo ?? null,
            phone: account.user?.phone ?? null,
            whatsapp: account.user?.whatsapp ?? null,
        },
        created_at: account.created_at,
        updated_at: account.updated_at,
    };
}
```

- [ ] **Step 4: Run tests — verify pass**

```bash
rtk bun test src/test/user/user.service.test.ts 2>&1 | grep -E "✓|✗|PASS|FAIL|describe|test"
```

Expected: semua test di `list` dan `getById` PASS.

- [ ] **Step 5: TypeScript check**

```bash
rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/user/user.service.ts src/test/user/user.service.test.ts
rtk git commit -m "feat(user): implement list and getById service with tests"
```

---

### Task 4: User service — `create`, `update`, `changePosition`

**Files:**

- Modify: `src/modules/application/user/user.service.ts` (append 3 fungsi)
- Modify: `src/test/user/user.service.test.ts` (append 3 describe blocks)

**Interfaces:**

- Produces:
    - `create(body: Omit<RequestUserDTO, 'status'>): Promise<UserDetailItem>`
    - `update(id: string, data: Partial<RequestUserDTO>): Promise<{ id, profile, updated_at }>`
    - `changePosition(id: string, data: Pick<RequestUserDTO, 'position_id'>): Promise<{ id, position, updated_at }>`

- [ ] **Step 1: Tambah failing tests**

Append ke `src/test/user/user.service.test.ts`:

```ts
describe("create", () => {
    test("creates account + user in single transaction", async () => {
        const result = await UserService.create({
            email: `${PREFIX}-create1@t.com`,
            password: "password123",
            position_id: regularPosId,
            first_name: "John",
            last_name: "Doe",
        });
        expect(result.email).toBe(`${PREFIX}-create1@t.com`);
        expect(result.status).toBe("ACTIVE");
        expect(result.profile.first_name).toBe("John");
        expect(result.profile.last_name).toBe("Doe");
        expect(result.is_restricted).toBe(false);
    });

    test("allows creating user with is_system position", async () => {
        const result = await UserService.create({
            email: `${PREFIX}-create-sys@t.com`,
            password: "password123",
            position_id: protectedPosId,
            first_name: "System",
        });
        expect(result.is_restricted).toBe(true);
    });

    test("throws ConflictError on duplicate email", async () => {
        await UserService.create({
            email: `${PREFIX}-dup@t.com`,
            password: "pass1234",
            position_id: regularPosId,
            first_name: "Dup",
        });
        await expect(
            UserService.create({
                email: `${PREFIX}-dup@t.com`,
                password: "pass1234",
                position_id: regularPosId,
                first_name: "Dup2",
            }),
        ).rejects.toThrow(ConflictError);
    });

    test("throws NotFoundError for unknown position_id", async () => {
        await expect(
            UserService.create({
                email: `${PREFIX}-no-pos@t.com`,
                password: "pass1234",
                position_id: "00000000-0000-0000-0000-000000000099",
                first_name: "X",
            }),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("update", () => {
    test("updates first_name and last_name", async () => {
        const acc = await createAccount(
            `${PREFIX}-upd-prof@t.com`,
            regularPosId,
            "Before",
        );
        const result = await UserService.update(acc.id, {
            first_name: "After",
            last_name: "Smith",
        });
        expect(result.profile.first_name).toBe("After");
        expect(result.profile.last_name).toBe("Smith");
    });

    test("throws ForbiddenError for protected target", async () => {
        const acc = await createAccount(
            `${PREFIX}-upd-prot@t.com`,
            protectedPosId,
        );
        await expect(
            UserService.update(acc.id, { first_name: "X" }),
        ).rejects.toThrow(ForbiddenError);
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(
            UserService.update("00000000-0000-0000-0000-000000000099", {
                first_name: "X",
            }),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("changePosition", () => {
    test("updates position and revokes refresh tokens", async () => {
        const acc = await createAccount(`${PREFIX}-chpos@t.com`, regularPosId);
        await prisma.refreshToken.create({
            data: {
                jti: `jti-${PREFIX}-chpos`,
                family_id: `fid-${PREFIX}`,
                account_id: acc.id,
                expires_at: new Date(Date.now() + 86400_000),
            },
        });

        const result = await UserService.changePosition(acc.id, {
            position_id: protectedPosId,
        });
        expect(result.position.id).toBe(protectedPosId);

        const tokens = await prisma.refreshToken.findMany({
            where: { account_id: acc.id, revoked_at: null },
        });
        expect(tokens).toHaveLength(0);
    });

    test("throws ForbiddenError for protected target", async () => {
        const acc = await createAccount(
            `${PREFIX}-chpos-prot@t.com`,
            protectedPosId,
        );
        await expect(
            UserService.changePosition(acc.id, { position_id: regularPosId }),
        ).rejects.toThrow(ForbiddenError);
    });

    test("throws NotFoundError for unknown new position_id", async () => {
        const acc = await createAccount(
            `${PREFIX}-chpos-nopos@t.com`,
            regularPosId,
        );
        await expect(
            UserService.changePosition(acc.id, {
                position_id: "00000000-0000-0000-0000-000000000099",
            }),
        ).rejects.toThrow(NotFoundError);
    });
});
```

- [ ] **Step 2: Run — verify fail**

```bash
rtk bun test src/test/user/user.service.test.ts 2>&1 | grep -E "FAIL|TypeError|Error"
```

Expected: FAIL — fungsi `create`, `update`, `changePosition` belum ada.

- [ ] **Step 3: Append fungsi ke `src/modules/application/user/user.service.ts`**

```ts
export async function create(data: Omit<RequestUserDTO, "status">) {
    const position = await prisma.position.findUnique({
        where: { id: data.position_id },
    });
    if (!position) throw new NotFoundError("Posisi tidak ditemukan");

    const hashedPw = await hashPassword(data.password);

    try {
        const result = await prisma.$transaction(async (tx) => {
            const acc = await tx.account.create({
                data: {
                    email: data.email,
                    password: hashedPw,
                    status: "ACTIVE",
                    position_id: data.position_id,
                },
                include: { position: { select: POSITION_SELECT } },
            });
            const user = await tx.user.create({
                data: {
                    account_id: acc.id,
                    first_name: data.first_name,
                    last_name: data.last_name ?? null,
                },
            });
            return { acc, user };
        });

        return {
            id: result.acc.id,
            email: result.acc.email,
            status: result.acc.status,
            is_restricted: isProtected(result.acc.position),
            position: {
                id: result.acc.position.id,
                name: result.acc.position.name,
                slug: result.acc.position.slug,
            },
            profile: {
                first_name: result.user.first_name,
                last_name: result.user.last_name,
            },
            created_at: result.acc.created_at,
            updated_at: result.acc.updated_at,
        };
    } catch (err) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Email sudah digunakan");
        throw err;
    }
}

export async function update(id: string, data: Partial<RequestUserDTO>) {
    await fetchManageable(id);

    const user = await prisma.user.update({
        where: { account_id: id },
        data: { first_name: data.first_name, last_name: data.last_name },
        select: {
            first_name: true,
            last_name: true,
            photo: true,
            phone: true,
            whatsapp: true,
        },
    });

    const account = await prisma.account.findUniqueOrThrow({
        where: { id },
        select: { updated_at: true },
    });

    return { id, profile: user, updated_at: account.updated_at };
}

export async function changePosition(
    id: string,
    data: Pick<RequestUserDTO, "position_id">,
) {
    await fetchManageable(id);

    const newPos = await prisma.position.findFirst({
        where: { id: data.position_id, deleted_at: null },
    });
    if (!newPos) throw new NotFoundError("Posisi tidak ditemukan");

    const updated = await prisma.account.update({
        where: { id },
        data: { position_id: data.position_id },
        include: { position: { select: POSITION_SELECT } },
    });

    await revokeAllTokens(id);

    return {
        id: updated.id,
        position: {
            id: updated.position.id,
            name: updated.position.name,
            slug: updated.position.slug,
        },
        updated_at: updated.updated_at,
    };
}
```

- [ ] **Step 4: Run tests — verify pass**

```bash
rtk bun test src/test/user/user.service.test.ts 2>&1 | grep -E "✓|✗|PASS|FAIL"
```

Expected: semua test hingga `changePosition` PASS.

- [ ] **Step 5: TypeScript check**

```bash
rtk tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/user/user.service.ts src/test/user/user.service.test.ts
rtk git commit -m "feat(user): implement create, update, changePosition service with tests"
```

---

### Task 5: User service — `changeStatus`, `resetPassword`, `softDelete`, `hardDelete`

**Files:**

- Modify: `src/modules/application/user/user.service.ts` (append 4 fungsi)
- Modify: `src/test/user/user.service.test.ts` (append 4 describe blocks)

**Interfaces:**

- Produces:
    - `changeStatus(id: string, data: Pick<RequestUserDTO, 'status'>): Promise<{ id, status, updated_at }>`
    - `resetPassword(id: string): Promise<{ temp_password: string }>`
    - `softDelete(id: string): Promise<{ id, deleted_at }>`
    - `hardDelete(id: string): Promise<{ message: string }>`

- [ ] **Step 1: Tambah failing tests**

Append ke `src/test/user/user.service.test.ts`:

```ts
describe("changeStatus", () => {
    test("changes status to SUSPENDED and revokes tokens", async () => {
        const acc = await createAccount(
            `${PREFIX}-chst-sus@t.com`,
            regularPosId,
        );
        await prisma.refreshToken.create({
            data: {
                jti: `jti-${PREFIX}-sus`,
                family_id: `fid-${PREFIX}-sus`,
                account_id: acc.id,
                expires_at: new Date(Date.now() + 86400_000),
            },
        });

        const result = await UserService.changeStatus(acc.id, {
            status: "SUSPENDED",
        });
        expect(result.status).toBe("SUSPENDED");

        const tokens = await prisma.refreshToken.findMany({
            where: { account_id: acc.id, revoked_at: null },
        });
        expect(tokens).toHaveLength(0);
    });

    test("changes status to ACTIVE without revoking tokens", async () => {
        const acc = await createAccount(
            `${PREFIX}-chst-act@t.com`,
            regularPosId,
        );
        await prisma.account.update({
            where: { id: acc.id },
            data: { status: "SUSPENDED" },
        });
        await prisma.refreshToken.create({
            data: {
                jti: `jti-${PREFIX}-act`,
                family_id: `fid-${PREFIX}-act`,
                account_id: acc.id,
                expires_at: new Date(Date.now() + 86400_000),
            },
        });

        const result = await UserService.changeStatus(acc.id, {
            status: "ACTIVE",
        });
        expect(result.status).toBe("ACTIVE");

        const tokens = await prisma.refreshToken.findMany({
            where: { account_id: acc.id, revoked_at: null },
        });
        expect(tokens).toHaveLength(1);
    });

    test("throws ForbiddenError for protected target", async () => {
        const acc = await createAccount(
            `${PREFIX}-chst-prot@t.com`,
            protectedPosId,
        );
        await expect(
            UserService.changeStatus(acc.id, { status: "SUSPENDED" }),
        ).rejects.toThrow(ForbiddenError);
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(
            UserService.changeStatus("00000000-0000-0000-0000-000000000099", {
                status: "ACTIVE",
            }),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("resetPassword", () => {
    test("returns temp password and revokes tokens", async () => {
        const acc = await createAccount(`${PREFIX}-reset@t.com`, regularPosId);
        await prisma.refreshToken.create({
            data: {
                jti: `jti-${PREFIX}-reset`,
                family_id: `fid-${PREFIX}-reset`,
                account_id: acc.id,
                expires_at: new Date(Date.now() + 86400_000),
            },
        });

        const result = await UserService.resetPassword(acc.id);
        expect(result.temp_password).toBeTypeOf("string");
        expect(result.temp_password.length).toBe(12);

        const tokens = await prisma.refreshToken.findMany({
            where: { account_id: acc.id, revoked_at: null },
        });
        expect(tokens).toHaveLength(0);
    });

    test("updates hashed password in DB", async () => {
        const acc = await createAccount(
            `${PREFIX}-reset-pw@t.com`,
            regularPosId,
        );
        const before = await prisma.account.findUniqueOrThrow({
            where: { id: acc.id },
        });
        await UserService.resetPassword(acc.id);
        const after = await prisma.account.findUniqueOrThrow({
            where: { id: acc.id },
        });
        expect(after.password).not.toBe(before.password);
    });

    test("throws ForbiddenError for protected target", async () => {
        const acc = await createAccount(
            `${PREFIX}-reset-prot@t.com`,
            protectedPosId,
        );
        await expect(UserService.resetPassword(acc.id)).rejects.toThrow(
            ForbiddenError,
        );
    });
});

describe("softDelete", () => {
    test("sets deleted_at and revokes tokens", async () => {
        const acc = await createAccount(`${PREFIX}-soft@t.com`, regularPosId);
        await prisma.refreshToken.create({
            data: {
                jti: `jti-${PREFIX}-soft`,
                family_id: `fid-${PREFIX}-soft`,
                account_id: acc.id,
                expires_at: new Date(Date.now() + 86400_000),
            },
        });

        const result = await UserService.softDelete(acc.id);
        expect(result.deleted_at).not.toBeNull();

        const tokens = await prisma.refreshToken.findMany({
            where: { account_id: acc.id, revoked_at: null },
        });
        expect(tokens).toHaveLength(0);
    });

    test("throws ForbiddenError for protected target", async () => {
        const acc = await createAccount(
            `${PREFIX}-soft-prot@t.com`,
            protectedPosId,
        );
        await expect(UserService.softDelete(acc.id)).rejects.toThrow(
            ForbiddenError,
        );
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(
            UserService.softDelete("00000000-0000-0000-0000-000000000099"),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("hardDelete", () => {
    test("permanently deletes account and cascades", async () => {
        const acc = await createAccount(`${PREFIX}-hard@t.com`, regularPosId);
        const result = await UserService.hardDelete(acc.id);
        expect(result.message).toBe("User permanently deleted");

        const gone = await prisma.account.findUnique({ where: { id: acc.id } });
        expect(gone).toBeNull();

        const userGone = await prisma.user.findUnique({
            where: { account_id: acc.id },
        });
        expect(userGone).toBeNull();
    });

    test("throws ForbiddenError for protected target", async () => {
        const acc = await createAccount(
            `${PREFIX}-hard-prot@t.com`,
            protectedPosId,
        );
        await expect(UserService.hardDelete(acc.id)).rejects.toThrow(
            ForbiddenError,
        );
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(
            UserService.hardDelete("00000000-0000-0000-0000-000000000099"),
        ).rejects.toThrow(NotFoundError);
    });
});
```

- [ ] **Step 2: Run — verify fail**

```bash
rtk bun test src/test/user/user.service.test.ts 2>&1 | grep -E "FAIL|TypeError"
```

- [ ] **Step 3: Append fungsi ke `src/modules/application/user/user.service.ts`**

```ts
export async function changeStatus(
    id: string,
    data: Pick<RequestUserDTO, "status">,
) {
    await fetchManageable(id);

    const updated = await prisma.account.update({
        where: { id },
        data: { status: data.status },
        select: { id: true, status: true, updated_at: true },
    });

    if (data.status === "SUSPENDED") {
        await revokeAllTokens(id);
    }

    return updated;
}

export async function resetPassword(id: string) {
    await fetchManageable(id);

    const tempPassword = generateTempPassword();
    const hashedPw = await hashPassword(tempPassword);

    await prisma.account.update({
        where: { id },
        data: { password: hashedPw },
    });
    await revokeAllTokens(id);

    return { temp_password: tempPassword };
}

export async function softDelete(id: string) {
    await fetchManageable(id);

    const updated = await prisma.account.update({
        where: { id },
        data: { deleted_at: new Date() },
        select: { id: true, deleted_at: true },
    });

    await revokeAllTokens(id);
    return updated;
}

export async function hardDelete(id: string) {
    const account = await prisma.account.findFirst({
        where: { id, deleted_at: null },
        include: { position: { select: { slug: true, is_system: true } } },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan");
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }

    await prisma.account.delete({ where: { id } });
    return { message: "User permanently deleted" };
}
```

- [ ] **Step 4: Run semua service tests — verify pass**

```bash
rtk bun test src/test/user/user.service.test.ts
```

Expected: semua tests PASS. Catat jumlah total test yang pass.

- [ ] **Step 5: TypeScript check**

```bash
rtk tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/user/user.service.ts src/test/user/user.service.test.ts
rtk git commit -m "feat(user): implement changeStatus, resetPassword, softDelete, hardDelete with tests"
```

---

### Task 6: Controller, Routes, dan mount ke app.routes.ts

**Files:**

- Create: `src/modules/application/user/user.controller.ts`
- Create: `src/modules/application/user/user.route.ts`
- Modify: `src/modules/application/app.routes.ts`

**Interfaces:**

- Consumes: semua fungsi `UserService.*` (Task 3–5), `requireSystem` (Task 2), semua schema (Task 2).
- Produces: 9 HTTP endpoint aktif di `/api/app/users`.

- [ ] **Step 1: Buat `src/modules/application/user/user.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as UserService from "./user.service.js";
import type {
    QueryUserDTO,
    RequestUserDTO,
    ParamUserDTO,
} from "./user.schema.js";

export async function listUsersHandler(c: Context) {
    const query = getValidated<QueryUserDTO>(c, "query");
    return sendSuccess(c, await UserService.list(query));
}

export async function getUserHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    return sendSuccess(c, await UserService.getById(id));
}

export async function createUserHandler(c: Context) {
    const body = getValidated<Omit<RequestUserDTO, "status">>(c, "json");
    const result = await UserService.create(body);
    await logActivity(c, "CREATE", `User created: ${result.email}`);
    return sendSuccess(c, result, 201);
}

export async function updateUserProfileHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const body = getValidated<
        Partial<Pick<RequestUserDTO, "first_name" | "last_name">>
    >(c, "json");
    const result = await UserService.update(id, body);
    await logActivity(c, "UPDATE", `User profile updated: ${result.id}`);
    return sendSuccess(c, result);
}

export async function changeUserPositionHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const body = getValidated<Pick<RequestUserDTO, "position_id">>(c, "json");
    const result = await UserService.changePosition(id, body);
    await logActivity(
        c,
        "UPDATE",
        `User position changed: ${id} → ${result.position.name}`,
    );
    return sendSuccess(c, result);
}

export async function changeUserStatusHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const body = getValidated<Pick<RequestUserDTO, "status">>(c, "json");
    const result = await UserService.changeStatus(id, body);
    await logActivity(
        c,
        "UPDATE",
        `User status changed: ${id} → ${result.status}`,
    );
    return sendSuccess(c, result);
}

export async function resetUserPasswordHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const result = await UserService.resetPassword(id);
    await logActivity(c, "UPDATE", `User password reset: ${id}`);
    return sendSuccess(c, result);
}

export async function softDeleteUserHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const result = await UserService.softDelete(id);
    await logActivity(c, "DELETE", `User soft-deleted: ${id}`);
    return sendSuccess(c, result);
}

export async function hardDeleteUserHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const result = await UserService.hardDelete(id);
    await logActivity(c, "CLEAN", `User hard-deleted: ${id}`);
    return sendSuccess(c, result);
}
```

- [ ] **Step 2: Buat `src/modules/application/user/user.route.ts`**

```ts
import { Hono } from "hono";
import { requireSystem } from "../../../../middleware/system.js";
import { validate } from "../../../../lib/validator.js";
import {
    QueryUserSchema,
    RequestUserSchema,
    ParamUserSchema,
} from "./user.schema.js";
import {
    listUsersHandler,
    getUserHandler,
    createUserHandler,
    updateUserProfileHandler,
    changeUserPositionHandler,
    changeUserStatusHandler,
    resetUserPasswordHandler,
    softDeleteUserHandler,
    hardDeleteUserHandler,
} from "./user.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const userRoute = new Hono<{ Variables: { user: RequestUser } }>();

userRoute.use(requireSystem);

userRoute.get("/", validate("query", QueryUserSchema), listUsersHandler);

userRoute.get("/:id", validate("param", ParamUserSchema), getUserHandler);

userRoute.post(
    "/",
    validate("json", RequestUserSchema.omit({ status: true })),
    createUserHandler,
);

userRoute.patch(
    "/:id/profile",
    validate("param", ParamUserSchema),
    validate(
        "json",
        RequestUserSchema.pick({ first_name: true, last_name: true })
            .partial()
            .refine(
                (d) =>
                    Object.keys(d).some(
                        (k) => d[k as keyof typeof d] !== undefined,
                    ),
                { message: "Minimal satu field harus diisi" },
            ),
    ),
    updateUserProfileHandler,
);

userRoute.patch(
    "/:id/position",
    validate("param", ParamUserSchema),
    validate("json", RequestUserSchema.pick({ position_id: true })),
    changeUserPositionHandler,
);

userRoute.patch(
    "/:id/status",
    validate("param", ParamUserSchema),
    validate("json", RequestUserSchema.pick({ status: true })),
    changeUserStatusHandler,
);

userRoute.post(
    "/:id/reset-password",
    validate("param", ParamUserSchema),
    resetUserPasswordHandler,
);

userRoute.delete(
    "/:id",
    validate("param", ParamUserSchema),
    softDeleteUserHandler,
);

userRoute.delete(
    "/:id/hard",
    validate("param", ParamUserSchema),
    hardDeleteUserHandler,
);

export default userRoute;
```

- [ ] **Step 3: Mount di `src/modules/application/app.routes.ts`**

```ts
import { Hono } from "hono";
import rbacRoute from "./rbac/rbac.route.js";
import masterRoute from "./master/master.route.js";
import meRoute from "./me/me.route.js";
import userRoute from "./user/user.route.js";
import { authenticate } from "../../middleware/auth.js";
import { requireActive } from "../../middleware/active.js";

const appRoutes = new Hono().use(authenticate).use(requireActive);

appRoutes.route("/rbac", rbacRoute);
appRoutes.route("/master", masterRoute);
appRoutes.route("/me", meRoute);
appRoutes.route("/users", userRoute);

export default appRoutes;
```

- [ ] **Step 4: TypeScript check**

```bash
rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 5: Run full test suite — semua tests masih pass**

```bash
rtk bun test src/test/
```

Expected: semua tests PASS. Tidak ada regresi.

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/user/user.controller.ts src/modules/application/user/user.route.ts src/modules/application/app.routes.ts
rtk git commit -m "feat(user): wire controller, routes, and mount /users endpoint"
```

---

## Self-Review

### 1. Spec coverage

| Requirement                                    | Task      | Status |
| ---------------------------------------------- | --------- | ------ |
| `is_system` di token (Approach 1)              | Task 1    | ✅     |
| `requireSystem` middleware                     | Task 2    | ✅     |
| 5 Zod schemas                                  | Task 2    | ✅     |
| GET /users (list + filter)                     | Task 3, 6 | ✅     |
| GET /users/:id (detail)                        | Task 3, 6 | ✅     |
| POST /users (create, tx, ACTIVE)               | Task 4, 6 | ✅     |
| PATCH /users/:id/profile                       | Task 4, 6 | ✅     |
| PATCH /users/:id/position + revoke             | Task 4, 6 | ✅     |
| PATCH /users/:id/status (SUSPENDED→revoke)     | Task 5, 6 | ✅     |
| POST /users/:id/reset-password                 | Task 5, 6 | ✅     |
| DELETE /users/:id (soft + revoke)              | Task 5, 6 | ✅     |
| DELETE /users/:id/hard (cascade)               | Task 5, 6 | ✅     |
| Privilege guard: no manage Developer/is_system | Task 3–5  | ✅     |
| `is_restricted` flag di list/detail            | Task 3    | ✅     |
| Activity log semua mutasi                      | Task 6    | ✅     |
| Token revoke helpers                           | Task 3    | ✅     |

### 2. Placeholder scan

Tidak ada TBD, TODO, "implement later", atau "similar to Task N" dalam plan ini.

### 3. Type consistency

- `POSITION_SELECT` const digunakan di semua query yang butuh position fields — konsisten.
- `PROFILE_SELECT` const digunakan di semua profile queries — konsisten.
- `fetchManageable()` helper dipanggil di: `update`, `changePosition`, `changeStatus`, `resetPassword`, `softDelete`. `hardDelete` punya inline check sendiri (perlu karena pattern berbeda).
- Return types konsisten antara service dan controller calls.
- `isProtected(position)` function tunggal — tidak ada duplikasi logic.
