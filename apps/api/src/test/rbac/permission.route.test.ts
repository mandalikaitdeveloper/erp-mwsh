import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { ResponsePermissionItemSchema } from "../../modules/application/rbac/permission/permission.schema.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("GET /api/app/rbac/permissions", () => {
    test("200 with all permission items", async () => {
        const res = await app.request("/api/app/rbac/permissions", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: Array<{ key: string; module: string }> };
        expect(body.data.length).toBeGreaterThan(0);
        expect(body.data[0]).toHaveProperty("key");
        expect(body.data[0]).toHaveProperty("module");
    });

    test("adds one warehouse:read:<slug> item per active Warehouse, none for a trashed one (AC16)", async () => {
        const slugs = { active: "prt-wh-active", other: "prt-wh-other", trashed: "prt-wh-trashed" };
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "prt-wh-" } } });
        await prisma.warehouse.create({ data: { slug: slugs.active, name: "PRT Gudang Aktif", type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
        await prisma.warehouse.create({ data: { slug: slugs.other, name: "PRT Gudang Lain", type: ["RAW_MATERIAL"], updated_by: "t@test.local" } });
        await prisma.warehouse.create({ data: { slug: slugs.trashed, name: "PRT Gudang Sampah", type: ["RAW_MATERIAL"], deleted_at: new Date(), updated_by: "t@test.local" } });
        try {
            const res = await app.request("/api/app/rbac/permissions", { headers: auth(superToken) });
            expect(res.status).toBe(200);
            const body = (await res.json()) as { data: Array<{ key: string; description: string; module: string }> };
            const keys = body.data.map((item) => item.key);
            expect(keys).toContain(`warehouse:read:${slugs.active}`);
            expect(keys).toContain(`warehouse:read:${slugs.other}`);
            expect(keys).not.toContain(`warehouse:read:${slugs.trashed}`);
            expect(body.data.find((item) => item.key === `warehouse:read:${slugs.active}`)).toMatchObject({
                description: "Lihat gudang PRT Gudang Aktif",
                module: "warehouse",
            });
            expect(new Set(keys).size).toBe(keys.length);
            expect(body.data.every((item) => ResponsePermissionItemSchema.safeParse(item).success)).toBe(true);
            // The static catalog is unchanged and still comes first.
            expect(keys.slice(0, ALL_PERMS.length)).toEqual(ALL_PERMS);
        } finally {
            await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "prt-wh-" } } });
        }
    });

    test("a Warehouse key is listed for a reader without warehouse:read (RBAC_READ_KEYS only)", async () => {
        await prisma.warehouse.create({ data: { slug: "prt-wh-reader", name: "PRT Reader", type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
        try {
            const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:role:manage"], is_system: false, email: "staff@test.local" });
            const body = (await (await app.request("/api/app/rbac/permissions", { headers: auth(token) })).json()) as { data: Array<{ key: string }> };
            expect(body.data.some((item) => item.key === "warehouse:read:prt-wh-reader")).toBe(true);
        } finally {
            await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "prt-wh-" } } });
        }
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/rbac/permissions");
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        const res = await app.request("/api/app/rbac/permissions", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("200 for each RBAC_READ_KEYS key alone", async () => {
        for (const key of ["system:division:manage", "system:position:manage", "system:role:manage", "system:account:assign"]) {
            const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [key], is_system: false, email: "staff@test.local" });
            expect((await app.request("/api/app/rbac/permissions", { headers: auth(token) })).status).toBe(200);
        }
    });
});
