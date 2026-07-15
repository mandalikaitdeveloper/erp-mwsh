# RBAC Division/Position Slug Immutable — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove `slug` from Division/Position request bodies, auto-generate it from `name` at create time, and make it immutable on update — with a duplicate-name guard to prevent slug collisions.

**Architecture:** Two independent, parallel modules (`division`, `position`) get the same shape of change: drop `slug` from `Request*Schema`, add it explicitly to `Response*Schema`, add an app-level duplicate-name check (`ConflictError`, 409) before `normalizeSlug(name)` generation in `create`, and strip `slug` entirely from the `update` mutation payload. Position's duplicate-name check is scoped to `division_id`; Division's is global. No Prisma migration — `slug @unique` already exists on both models.

**Tech Stack:** Bun, Hono, Prisma, Zod, `bun test`.

## Global Constraints

- Slug is write-once: generated in `create` from `name` via `normalizeSlug()` (`src/lib/utils/normalize-slug.ts`), never written in `update`.
- `RequestDivisionSchema` / `RequestPositionSchema` must not export or accept `slug` — no derived `RequestUpdate*` schema exports (Iron Law, R005); route continues using `.partial()` / `.omit()` on the base schema.
- Duplicate-name check runs on both create and update, is case-insensitive, and includes soft-deleted (hidden) records (no `deleted_at` filter) — Division scope is global, Position scope is `division_id`.
- Existing P2002-on-slug `try/catch` → `ConflictError("Slug sudah digunakan")` stays as a race backstop (R007) in both `create` and `update`.
- No `$transaction` needed — each service function performs exactly one Prisma mutation (R003 N/A).
- Only `division.service.ts` / `position.service.ts` import `prisma` or `normalizeSlug` (D1, B1) — no changes to controller/route files.
- HTTP status: 409 for duplicate-name conflict, 404 for missing record, 201 create / 200 update (unchanged).
- Verification gate before each commit: `bun run check:conventions && bun run check:arch && bun run typecheck` must pass (matches project's lefthook pre-commit hook), plus the relevant `bun test` file(s).

---

### Task 1: Division — slug auto-generate, immutable, duplicate-name guard

**Files:**

- Modify: `src/modules/application/rbac/division/division.schema.ts`
- Modify: `src/modules/application/rbac/division/division.service.ts`
- Modify: `src/test/rbac/division.service.test.ts`
- Modify: `src/test/rbac/division.route.test.ts`

**Interfaces:**

- Consumes: `normalizeSlug(name: string): string` from `src/lib/utils/normalize-slug.ts` (existing, already used by `src/modules/application/inventory/fg/fg.service.ts`).
- Produces: `RequestDivisionDTO = { name: string }` (no `slug`), `createDivision(data: RequestDivisionDTO)`, `updateDivision(id: string, data: Partial<RequestDivisionDTO>)` — both unchanged names/arity, consumed by `division.controller.ts` (no controller changes needed, it already just forwards `getValidated` body).

- [ ] **Step 1: Update `division.schema.ts` — remove `slug` from request, add it to response**

Replace the full file content of `src/modules/application/rbac/division/division.schema.ts`:

```ts
import { z } from "zod";

export const RequestDivisionSchema = z.object({
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
});

export type RequestDivisionDTO = z.input<typeof RequestDivisionSchema>;

export const ResponseDivisionSchema = RequestDivisionSchema.extend({
    id: z.string().guid(),
    slug: z.string(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export type ResponseDivisionDTO = z.infer<typeof ResponseDivisionSchema>;

export const QueryDivisionSchema = z.object({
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
    search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
});

export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;

export const ChangeVisibilityQuerySchema = z.object({
    action: z.enum(["hide", "show"], { message: "Aksi tidak valid" }),
});

export type ChangeVisibilityQueryDTO = z.infer<
    typeof ChangeVisibilityQuerySchema
>;
```

- [ ] **Step 2: Update `division.service.ts` — duplicate-name guard + slug generation in `createDivision`, guard-only in `updateDivision`, slug never written on update**

Replace the full file content of `src/modules/application/rbac/division/division.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import {
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../lib/prisma-errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import type {
    RequestDivisionDTO,
    QueryDivisionDTO,
} from "./division.schema.js";

export async function createDivision(data: RequestDivisionDTO) {
    const existing = await prisma.division.findFirst({
        where: { name: { equals: data.name, mode: "insensitive" } },
    });
    if (existing) throw new ConflictError("Nama Division sudah digunakan");

    const slug = normalizeSlug(data.name);

    try {
        return await prisma.division.create({
            data: { name: data.name, slug },
        });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function listDivisions(query: QueryDivisionDTO) {
    const page = query.page ?? 1;
    const take = query.take ?? 20;
    const search = query.search;

    const where = {
        deleted_at: null,
        ...(search && {
            name: { contains: search, mode: "insensitive" as const },
        }),
    };

    const [items, total] = await Promise.all([
        prisma.division.findMany({
            where,
            orderBy: { name: "asc" },
            skip: (page - 1) * take,
            take,
        }),
        prisma.division.count({ where }),
    ]);

    return { items, total, page, take, query };
}

export async function getDivision(id: string) {
    const div = await prisma.division.findFirst({
        where: { id, deleted_at: null },
    });
    if (!div) throw new NotFoundError("Division tidak ditemukan");
    return div;
}

export async function updateDivision(
    id: string,
    data: Partial<RequestDivisionDTO>,
) {
    await getDivision(id);

    if (data.name) {
        const existing = await prisma.division.findFirst({
            where: {
                name: { equals: data.name, mode: "insensitive" },
                NOT: { id },
            },
        });
        if (existing) throw new ConflictError("Nama Division sudah digunakan");
    }

    try {
        return await prisma.division.update({
            where: { id },
            data: { name: data.name },
        });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function changeVisibilitiesDivision(
    id: string,
    action: "hide" | "show",
) {
    const div = await prisma.division.findFirst({ where: { id } });
    if (!div) throw new NotFoundError("Division tidak ditemukan");

    if (action === "hide" && div.deleted_at !== null)
        throw new ConflictError("Divisi sudah disembunyikan");
    if (action === "show" && div.deleted_at === null)
        throw new ConflictError("Divisi sudah terlihat");

    if (action === "hide") {
        const activeAccounts = await prisma.account.count({
            where: { position: { division_id: id }, deleted_at: null },
        });
        if (activeAccounts > 0)
            throw new ConflictError(
                `Divisi memiliki ${activeAccounts} akun aktif`,
            );
    }

    try {
        return await prisma.division.update({
            where: { id },
            data: { deleted_at: action === "hide" ? new Date() : null },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Division tidak ditemukan");
        throw err;
    }
}

export async function hardDeleteDivision(id: string) {
    // No deleted_at filter — hard delete must work on both visible and hidden divisions
    const div = await prisma.division.findFirst({ where: { id } });
    if (!div) throw new NotFoundError("Division tidak ditemukan");

    const positionCount = await prisma.position.count({
        where: { division_id: id },
    });
    if (positionCount > 0)
        throw new ConflictError(
            `Hapus ${positionCount} position dulu sebelum hapus divisi`,
        );

    try {
        return await prisma.division.delete({ where: { id } });
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Division tidak ditemukan");
        throw err;
    }
}
```

- [ ] **Step 3: Replace `src/test/rbac/division.service.test.ts` with slug-immutable test suite**

```ts
import { describe, test, expect, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    createDivision,
    listDivisions,
    getDivision,
    updateDivision,
    changeVisibilitiesDivision,
    hardDeleteDivision,
} from "../../modules/application/rbac/division/division.service.js";
import { ConflictError, NotFoundError } from "../../lib/errors.js";

const SLUG_PREFIX = `test-div-${Date.now()}`;

afterAll(async () => {
    await prisma.division.deleteMany({
        where: { slug: { startsWith: "test-div-" } },
    });
});

describe("createDivision", () => {
    test("creates division and auto-generates slug from name", async () => {
        const name = `${SLUG_PREFIX} Finance`;
        const div = await createDivision({ name });
        expect(div.name).toBe(name);
        expect(div.slug).toBe(`${SLUG_PREFIX}-finance`);
        expect(div.deleted_at).toBeNull();
    });

    test("throws ConflictError on duplicate name (case-insensitive)", async () => {
        const name = `${SLUG_PREFIX} Dup`;
        await createDivision({ name });
        await expect(
            createDivision({ name: name.toUpperCase() }),
        ).rejects.toThrow(ConflictError);
    });

    test("throws ConflictError on duplicate name matching a hidden division", async () => {
        const name = `${SLUG_PREFIX} Hidden Dup`;
        const div = await createDivision({ name });
        await changeVisibilitiesDivision(div.id, "hide");
        await expect(createDivision({ name })).rejects.toThrow(ConflictError);
    });
});

describe("listDivisions", () => {
    test("returns paginated list excluding soft-deleted", async () => {
        const result = await listDivisions({ page: 1, take: 50 });
        expect(result).toHaveProperty("items");
        expect(result).toHaveProperty("total");
        expect(result.items.every((d) => d.deleted_at === null)).toBe(true);
    });
});

describe("getDivision", () => {
    test("returns division by id", async () => {
        const created = await createDivision({
            name: `${SLUG_PREFIX} Get Test`,
        });
        const found = await getDivision(created.id);
        expect(found.id).toBe(created.id);
    });

    test("throws NotFoundError if not found", async () => {
        await expect(
            getDivision("00000000-0000-0000-0000-000000000000"),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("updateDivision", () => {
    test("updates name and keeps slug unchanged (immutable)", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} Old Name` });
        const originalSlug = div.slug;
        const updated = await updateDivision(div.id, {
            name: `${SLUG_PREFIX} New Name`,
        });
        expect(updated.name).toBe(`${SLUG_PREFIX} New Name`);
        expect(updated.slug).toBe(originalSlug);
    });

    test("throws ConflictError renaming to a name already used by another division", async () => {
        const a = await createDivision({ name: `${SLUG_PREFIX} Conf A` });
        const b = await createDivision({ name: `${SLUG_PREFIX} Conf B` });
        await expect(updateDivision(b.id, { name: a.name })).rejects.toThrow(
            ConflictError,
        );
    });
});

describe("changeVisibilitiesDivision", () => {
    test("hide: sets deleted_at", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} ToHide` });
        await changeVisibilitiesDivision(div.id, "hide");
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw?.deleted_at).not.toBeNull();
    });

    test("show: clears deleted_at on hidden division", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} ToShow` });
        await changeVisibilitiesDivision(div.id, "hide");
        await changeVisibilitiesDivision(div.id, "show");
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw?.deleted_at).toBeNull();
    });

    test("hide: throws ConflictError if already hidden", async () => {
        const div = await createDivision({
            name: `${SLUG_PREFIX} AlreadyHidden`,
        });
        await changeVisibilitiesDivision(div.id, "hide");
        await expect(
            changeVisibilitiesDivision(div.id, "hide"),
        ).rejects.toThrow(ConflictError);
    });

    test("show: throws ConflictError if already visible", async () => {
        const div = await createDivision({
            name: `${SLUG_PREFIX} AlreadyVisible`,
        });
        await expect(
            changeVisibilitiesDivision(div.id, "show"),
        ).rejects.toThrow(ConflictError);
    });
});

describe("hardDeleteDivision", () => {
    test("deletes division when no positions exist", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} ToHardDel` });
        await hardDeleteDivision(div.id);
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw).toBeNull();
    });

    test("throws ConflictError when positions still exist", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} WithPos` });
        await prisma.position.create({
            data: {
                division_id: div.id,
                name: "P",
                slug: `${SLUG_PREFIX}-p`,
                permissions: [],
            },
        });
        await expect(hardDeleteDivision(div.id)).rejects.toThrow(ConflictError);

        // Clean up position manually to avoid affecting next tests
        await prisma.position.delete({ where: { slug: `${SLUG_PREFIX}-p` } });
    });
});
```

- [ ] **Step 4: Replace `src/test/rbac/division.route.test.ts` with slug-immutable route tests**

```ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rdtst-${Date.now()}`;
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "staff@test.local",
    });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = { "Content-Type": "application/json" };

describe("POST /api/app/rbac/divisions", () => {
    test("201 creates division with server-generated slug", async () => {
        const name = `${PREFIX} Route Test Div`;
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ name }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as {
            data: { id: string; slug: string };
        };
        expect(body.data.slug).toBe(`${PREFIX}-route-test-div`);
        await prisma.division.delete({ where: { id: body.data.id } });
    });

    test("ignores client-supplied slug in body", async () => {
        const name = `${PREFIX} Ignore Slug`;
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                name,
                slug: "client-slug-should-be-ignored",
            }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as {
            data: { id: string; slug: string };
        };
        expect(body.data.slug).toBe(`${PREFIX}-ignore-slug`);
        expect(body.data.slug).not.toBe("client-slug-should-be-ignored");
        await prisma.division.delete({ where: { id: body.data.id } });
    });

    test("409 on duplicate name", async () => {
        const name = `${PREFIX} Dup`;
        await prisma.division.create({
            data: { name, slug: `${PREFIX}-dup-seed` },
        });
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ name }),
        });
        expect(res.status).toBe(409);
        await prisma.division.deleteMany({ where: { name } });
    });
});

describe("GET /api/app/rbac/divisions", () => {
    test("200 returns paginated list", async () => {
        const res = await app.request("/api/app/rbac/divisions", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { items: unknown[]; total: number };
        };
        expect(body.data).toHaveProperty("items");
        expect(body.data).toHaveProperty("total");
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/rbac/divisions");
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        const res = await app.request("/api/app/rbac/divisions", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 5: Run typecheck and Division tests, verify pass**

Run: `bun run typecheck`
Expected: no errors.

Run: `NODE_ENV=test bun test src/test/rbac/division.service.test.ts src/test/rbac/division.route.test.ts`
Expected: all tests PASS, 0 fail.

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/rbac/division/division.schema.ts src/modules/application/rbac/division/division.service.ts src/test/rbac/division.service.test.ts src/test/rbac/division.route.test.ts
git commit -m "feat(rbac): auto-generate immutable slug for Division"
```

---

### Task 2: Position — slug auto-generate, immutable, duplicate-name guard scoped per division

**Files:**

- Modify: `src/modules/application/rbac/position/position.schema.ts`
- Modify: `src/modules/application/rbac/position/position.service.ts`
- Modify: `src/test/rbac/position.service.test.ts`
- Modify: `src/test/rbac/position.route.test.ts`

**Interfaces:**

- Consumes: `normalizeSlug(name: string): string` from `src/lib/utils/normalize-slug.ts` (same util as Task 1).
- Produces: `RequestPositionDTO = { division_id: string; name: string; is_system: boolean; permissions: string[] }` (no `slug`), `createPosition(data: RequestPositionDTO)`, `updatePosition(id: string, data: Partial<Omit<RequestPositionDTO, "permissions">>)` — both unchanged names/arity, consumed by `position.controller.ts` (no controller changes needed).

- [ ] **Step 1: Update `position.schema.ts` — remove `slug` from request, add it to response**

Replace the full file content of `src/modules/application/rbac/position/position.schema.ts`:

```ts
import { z } from "zod";

export const RequestPositionSchema = z.object({
    division_id: z
        .string({ message: "Division ID wajib diisi" })
        .guid("Division ID tidak valid"),
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
    is_system: z.boolean().default(false),
    permissions: z
        .array(z.string({ message: "Permission harus berupa teks" }), {
            message: "Permissions harus berupa array",
        })
        .default([]),
});

export const RequestPositionPermissionSchema = z.object({
    permissions: z.array(
        z.string({ message: "Permission harus berupa teks" }),
        { message: "Permissions wajib diisi" },
    ),
});

export const QueryPositionSchema = z.object({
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
    search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
    division_id: z
        .string({ message: "Division ID harus berupa teks" })
        .guid("Division ID tidak valid")
        .optional(),
});

export const RequestPositionAssignSchema = z.object({
    position_id: z
        .string({ message: "Position ID wajib diisi" })
        .guid("Position ID tidak valid"),
});

export type RequestPositionDTO = z.input<typeof RequestPositionSchema>;
export type RequestPositionPermissionDTO = z.input<
    typeof RequestPositionPermissionSchema
>;
export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;
export type RequestPositionAssignDTO = z.infer<
    typeof RequestPositionAssignSchema
>;

export const ResponsePositionSchema = RequestPositionSchema.extend({
    id: z.string().guid(),
    slug: z.string(),
    is_system: z.boolean(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;
```

- [ ] **Step 2: Update `position.service.ts` — duplicate-name guard scoped to `division_id` + slug generation in `createPosition`, guard-only in `updatePosition`, slug never written on update**

Replace the full file content of `src/modules/application/rbac/position/position.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import {
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
} from "../../../../lib/errors.js";
import {
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../lib/prisma-errors.js";
import { isValidPermissionKey } from "../../../../lib/permissions.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import type {
    RequestPositionDTO,
    QueryPositionDTO,
} from "./position.schema.js";

export async function createPosition(data: RequestPositionDTO) {
    const existing = await prisma.position.findFirst({
        where: {
            division_id: data.division_id,
            name: { equals: data.name, mode: "insensitive" },
        },
    });
    if (existing)
        throw new ConflictError(
            "Nama Position sudah digunakan di division ini",
        );

    const slug = normalizeSlug(data.name);

    try {
        return await prisma.position.create({
            data: { ...data, slug },
            include: { division: true },
        });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function listPositions(query: QueryPositionDTO) {
    const { page = 1, take = 20, search, division_id } = query;
    const where = {
        deleted_at: null,
        ...(division_id && { division_id }),
        ...(search && {
            name: { contains: search, mode: "insensitive" as const },
        }),
    };
    const [items, total] = await Promise.all([
        prisma.position.findMany({
            where,
            include: { division: true },
            orderBy: { name: "asc" },
            skip: (page - 1) * take,
            take,
        }),
        prisma.position.count({ where }),
    ]);
    return { items, total, page, take, query };
}

export async function getPosition(id: string) {
    const pos = await prisma.position.findFirst({
        where: { id, deleted_at: null },
        include: { division: true },
    });
    if (!pos) throw new NotFoundError("Position tidak ditemukan");
    return pos;
}

export async function updatePosition(
    id: string,
    data: Partial<Omit<RequestPositionDTO, "permissions">>,
) {
    const current = await getPosition(id);

    if (data.name) {
        const divisionId = data.division_id ?? current.division_id;
        const existing = await prisma.position.findFirst({
            where: {
                division_id: divisionId,
                name: { equals: data.name, mode: "insensitive" },
                NOT: { id },
            },
        });
        if (existing)
            throw new ConflictError(
                "Nama Position sudah digunakan di division ini",
            );
    }

    try {
        return await prisma.position.update({
            where: { id },
            data,
            include: { division: true },
        });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function updatePositionPermissions(
    id: string,
    permissions: string[],
) {
    await getPosition(id);
    const invalidKeys = permissions.filter((k) => !isValidPermissionKey(k));
    if (invalidKeys.length > 0)
        throw new ValidationError(
            `Permission key tidak valid: ${invalidKeys.join(", ")}`,
        );

    try {
        return await prisma.position.update({
            where: { id },
            data: { permissions },
            include: { division: true },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Position tidak ditemukan");
        throw err;
    }
}

export async function softDeletePosition(id: string) {
    const pos = await getPosition(id);
    if (pos.is_system)
        throw new ForbiddenError("System position tidak bisa dihapus");

    const activeAccounts = await prisma.account.count({
        where: { position_id: id, deleted_at: null },
    });
    if (activeAccounts > 0)
        throw new ConflictError(
            `Position digunakan oleh ${activeAccounts} akun aktif`,
        );

    try {
        return await prisma.position.update({
            where: { id },
            data: { deleted_at: new Date() },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Position tidak ditemukan");
        throw err;
    }
}

export async function hardDeletePosition(id: string) {
    // No deleted_at filter — hard delete must work on both visible and soft-deleted positions
    const pos = await prisma.position.findFirst({
        where: { id },
        include: { division: true },
    });
    if (!pos) throw new NotFoundError("Position tidak ditemukan");

    if (pos.is_system)
        throw new ForbiddenError("System position tidak bisa dihapus");

    const activeAccounts = await prisma.account.count({
        where: { position_id: id, deleted_at: null },
    });
    if (activeAccounts > 0)
        throw new ConflictError(
            `Position digunakan oleh ${activeAccounts} akun aktif`,
        );

    try {
        return await prisma.position.delete({ where: { id } });
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Position tidak ditemukan");
        throw err;
    }
}

export async function assignPositionToAccount(
    accountId: string,
    positionId: string,
) {
    await getPosition(positionId);

    const account = await prisma.account.findFirst({
        where: { id: accountId, deleted_at: null },
    });
    if (!account) throw new NotFoundError("Account tidak ditemukan");

    try {
        return await prisma.account.update({
            where: { id: accountId },
            data: { position_id: positionId },
            select: { id: true, email: true, position_id: true },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Account tidak ditemukan");
        throw err;
    }
}
```

- [ ] **Step 3: Replace `src/test/rbac/position.service.test.ts` with slug-immutable + scoped-duplicate test suite**

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    createPosition,
    listPositions,
    getPosition,
    updatePosition,
    updatePositionPermissions,
    softDeletePosition,
    hardDeletePosition,
} from "../../modules/application/rbac/position/position.service.js";
import {
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
} from "../../lib/errors.js";

const PREFIX = `test-pos-${Date.now()}`;
let divisionId: string;

beforeAll(async () => {
    const div = await prisma.division.create({
        data: { name: "Test Division Pos", slug: `${PREFIX}-div` },
    });
    divisionId = div.id;
});

afterAll(async () => {
    await prisma.position.deleteMany({
        where: { slug: { startsWith: "test-pos-" } },
    });
    await prisma.division.deleteMany({
        where: { slug: { startsWith: "test-pos-" } },
    });
});

describe("createPosition", () => {
    test("creates position and auto-generates slug from name", async () => {
        const name = `${PREFIX} Admin Test`;
        const pos = await createPosition({
            division_id: divisionId,
            name,
            permissions: ["hr:employee:view"],
        });
        expect(pos.name).toBe(name);
        expect(pos.slug).toBe(`${PREFIX}-admin-test`);
        expect(pos.permissions).toContain("hr:employee:view");
        expect(pos.deleted_at).toBeNull();
    });

    test("throws ConflictError on duplicate name within same division", async () => {
        const name = `${PREFIX} Dup`;
        await createPosition({
            division_id: divisionId,
            name,
            permissions: [],
        });
        await expect(
            createPosition({
                division_id: divisionId,
                name: name.toUpperCase(),
                permissions: [],
            }),
        ).rejects.toThrow(ConflictError);
    });

    test("allows same name in a different division", async () => {
        const otherDiv = await prisma.division.create({
            data: { name: `${PREFIX} Other Div`, slug: `${PREFIX}-other-div` },
        });
        const name = `${PREFIX} Shared Name`;
        await createPosition({
            division_id: divisionId,
            name,
            permissions: [],
        });
        const pos2 = await createPosition({
            division_id: otherDiv.id,
            name,
            permissions: [],
        });
        expect(pos2.name).toBe(name);
    });
});

describe("listPositions", () => {
    test("returns paginated list excluding soft-deleted", async () => {
        const result = await listPositions({ page: 1, take: 50 });
        expect(result.items.every((p) => p.deleted_at === null)).toBe(true);
    });

    test("filters by division_id", async () => {
        const result = await listPositions({
            page: 1,
            take: 50,
            division_id: divisionId,
        });
        expect(result.items.every((p) => p.division_id === divisionId)).toBe(
            true,
        );
    });
});

describe("getPosition", () => {
    test("returns position by id", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} GetTest`,
            permissions: [],
        });
        const found = await getPosition(pos.id);
        expect(found.id).toBe(pos.id);
    });

    test("throws NotFoundError", async () => {
        await expect(
            getPosition("00000000-0000-0000-0000-000000000000"),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("updatePosition", () => {
    test("updates name and keeps slug unchanged (immutable)", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} Old Pos Name`,
            permissions: [],
        });
        const originalSlug = pos.slug;
        const updated = await updatePosition(pos.id, {
            name: `${PREFIX} New Pos Name`,
        });
        expect(updated.name).toBe(`${PREFIX} New Pos Name`);
        expect(updated.slug).toBe(originalSlug);
    });

    test("throws ConflictError renaming to a name already used in same division", async () => {
        const a = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} Conf A`,
            permissions: [],
        });
        const b = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} Conf B`,
            permissions: [],
        });
        await expect(updatePosition(b.id, { name: a.name })).rejects.toThrow(
            ConflictError,
        );
    });
});

describe("updatePositionPermissions", () => {
    test("replaces full permissions array", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} PermTest`,
            permissions: [],
        });
        const updated = await updatePositionPermissions(pos.id, [
            "hr:employee:view",
            "hr:employee:create",
        ]);
        expect(updated.permissions).toEqual([
            "hr:employee:view",
            "hr:employee:create",
        ]);
    });

    test("throws ValidationError on invalid permission key", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} BadPerm`,
            permissions: [],
        });
        await expect(
            updatePositionPermissions(pos.id, ["this:is:invalid"]),
        ).rejects.toThrow(ValidationError);
    });
});

describe("softDeletePosition", () => {
    test("sets deleted_at", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} SoftDel`,
            permissions: [],
        });
        await softDeletePosition(pos.id);
        const raw = await prisma.position.findUnique({ where: { id: pos.id } });
        expect(raw?.deleted_at).not.toBeNull();
    });

    test("throws ForbiddenError on is_system position", async () => {
        const sysPos = await prisma.position.findFirst({
            where: { is_system: true },
        });
        if (!sysPos) throw new Error("no system position — run seed");
        await expect(softDeletePosition(sysPos.id)).rejects.toThrow(
            ForbiddenError,
        );
    });
});

describe("hardDeletePosition", () => {
    test("deletes position when no active accounts", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} HardDel`,
            permissions: [],
        });
        await hardDeletePosition(pos.id);
        expect(
            await prisma.position.findUnique({ where: { id: pos.id } }),
        ).toBeNull();
    });
});
```

- [ ] **Step 4: Replace `src/test/rbac/position.route.test.ts` with slug-immutable route tests**

```ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rptst-${Date.now()}`;
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "staff@test.local",
    });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = { "Content-Type": "application/json" };

describe("GET /api/app/rbac/positions", () => {
    test("401 without token", async () => {
        const res = await app.request("/api/app/rbac/positions");
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        const res = await app.request("/api/app/rbac/positions", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/rbac/positions", () => {
    test("201 creates position with server-generated slug", async () => {
        const div = await prisma.division.create({
            data: { name: "PosRouteDiv", slug: `${PREFIX}-prd` },
        });
        const name = `${PREFIX} Test Position`;
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: div.id,
                name,
                permissions: [],
            }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as {
            data: { id: string; slug: string };
        };
        expect(body.data.slug).toBe(`${PREFIX}-test-position`);
        await prisma.position.delete({ where: { id: body.data.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("ignores client-supplied slug in body", async () => {
        const div = await prisma.division.create({
            data: { name: "PosIgnoreSlugDiv", slug: `${PREFIX}-pisd` },
        });
        const name = `${PREFIX} Ignore Slug Pos`;
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: div.id,
                name,
                slug: "client-slug-should-be-ignored",
                permissions: [],
            }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as {
            data: { id: string; slug: string };
        };
        expect(body.data.slug).toBe(`${PREFIX}-ignore-slug-pos`);
        expect(body.data.slug).not.toBe("client-slug-should-be-ignored");
        await prisma.position.delete({ where: { id: body.data.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("409 on duplicate name within same division", async () => {
        const div = await prisma.division.create({
            data: { name: "PosDupDiv", slug: `${PREFIX}-pdd` },
        });
        const name = `${PREFIX} Dup Position`;
        await prisma.position.create({
            data: {
                division_id: div.id,
                name,
                slug: `${PREFIX}-dup-seed`,
                permissions: [],
            },
        });
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: div.id,
                name,
                permissions: [],
            }),
        });
        expect(res.status).toBe(409);
        await prisma.position.deleteMany({ where: { division_id: div.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });
});

describe("PUT /api/app/rbac/positions/:id/permissions", () => {
    test("200 replaces permissions", async () => {
        const div = await prisma.division.create({
            data: { name: "PermRouteDiv", slug: `${PREFIX}-prd2` },
        });
        const pos = await prisma.position.create({
            data: {
                division_id: div.id,
                name: "PP",
                slug: `${PREFIX}-pp`,
                permissions: [],
            },
        });
        const res = await app.request(
            `/api/app/rbac/positions/${pos.id}/permissions`,
            {
                method: "PUT",
                headers: { ...auth(superToken), ...json },
                body: JSON.stringify({ permissions: ["hr:employee:view"] }),
            },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { permissions: string[] } };
        expect(body.data.permissions).toContain("hr:employee:view");
        await prisma.position.delete({ where: { id: pos.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("422 on invalid permission key", async () => {
        const div = await prisma.division.create({
            data: { name: "BadPermDiv", slug: `${PREFIX}-bpd` },
        });
        const pos = await prisma.position.create({
            data: {
                division_id: div.id,
                name: "BP",
                slug: `${PREFIX}-bp`,
                permissions: [],
            },
        });
        const res = await app.request(
            `/api/app/rbac/positions/${pos.id}/permissions`,
            {
                method: "PUT",
                headers: { ...auth(superToken), ...json },
                body: JSON.stringify({ permissions: ["invalid:key:xxx"] }),
            },
        );
        expect(res.status).toBe(422);
        await prisma.position.delete({ where: { id: pos.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });
});
```

- [ ] **Step 5: Run typecheck and Position tests, verify pass**

Run: `bun run typecheck`
Expected: no errors.

Run: `NODE_ENV=test bun test src/test/rbac/position.service.test.ts src/test/rbac/position.route.test.ts`
Expected: all tests PASS, 0 fail.

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/rbac/position/position.schema.ts src/modules/application/rbac/position/position.service.ts src/test/rbac/position.service.test.ts src/test/rbac/position.route.test.ts
git commit -m "feat(rbac): auto-generate immutable slug for Position, scoped duplicate-name guard per division"
```

---

### Task 3: Full RBAC regression + SOP gate

**Files:** none (verification only).

**Interfaces:** none — this task only runs the full test suite and project gate to confirm Task 1 and Task 2 didn't regress `permission` module or arch/convention rules.

- [ ] **Step 1: Run full RBAC test suite**

Run: `NODE_ENV=test bun test src/test/rbac/`
Expected: all tests PASS (division, position, permission), 0 fail.

- [ ] **Step 2: Run project SOP gate**

Run: `bun run gate`
Expected: `check:conventions` 0 error/warn, `check:arch` all pass, `typecheck` no errors.

- [ ] **Step 3: No commit needed for this task** — it's a pure verification checkpoint. If either command fails, fix the regression in the relevant Task 1/2 file and re-run before proceeding to `finishing-a-development-branch`.

---

## Post-Plan

After Task 3 passes, invoke `superpowers:finishing-a-development-branch` to decide on merge/PR for `feature/rbac-slug-immutable`.
