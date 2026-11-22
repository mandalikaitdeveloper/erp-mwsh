import { afterEach, describe, test, expect, beforeAll, spyOn } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { ResponsePermissionItemSchema } from "../../modules/application/rbac/permission/permission.schema.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";
import { logger } from "../../lib/logger.js";
import { listPermissionItems } from "../../modules/application/rbac/permission/permission.service.js";
import { OIDC_CLIENT_PREFIX, createOidcClient } from "../oidc/oidc.fixture.js";
import { IN_TRANSIT_SLUG, ensureSystemWarehouse } from "../fixtures/system-warehouse.js";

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
            // A scoped key takes the level and prerequisites of warehouse:read, not the default rule of its slug.
            expect(body.data.find((item) => item.key === `warehouse:read:${slugs.active}`)).toMatchObject({
                description: "Lihat gudang PRT Gudang Aktif",
                module: "warehouse",
                level: "view",
                depends_on: [],
            });
            expect(new Set(keys).size).toBe(keys.length);
            expect(body.data.every((item) => ResponsePermissionItemSchema.safeParse(item).success)).toBe(true);
            // The static catalog is unchanged and still comes first.
            expect(keys.slice(0, ALL_PERMS.length)).toEqual(ALL_PERMS);
        } finally {
            await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "prt-wh-" } } });
        }
    });

    test("the system Warehouse has no warehouse:read:<slug> item (ADR 0009)", async () => {
        await ensureSystemWarehouse();
        const res = await app.request("/api/app/rbac/permissions", { headers: auth(superToken) });
        const body = (await res.json()) as { data: Array<{ key: string }> };
        expect(body.data.map((item) => item.key)).not.toContain(`warehouse:read:${IN_TRANSIT_SLUG}`);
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

type Item = { key: string; module: string; level?: string; depends_on?: string[]; retired?: boolean; app?: { code: string; name: string } };

describe("GET /api/app/rbac/permissions: app items from data (BR22, AC25, AC49)", () => {
    afterEach(async () => {
        await prisma.integrationSsoPermission.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
        await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
        await prisma.integrationClient.deleteMany({ where: { code: { startsWith: OIDC_CLIENT_PREFIX } } });
    });

    const list = async (): Promise<Item[]> => {
        const res = await app.request("/api/app/rbac/permissions", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        return ((await res.json()) as { data: Item[] }).data;
    };

    test("one item per access key and per catalog key, with app, level, depends_on, and retired", async () => {
        const client = await createOidcClient("permlist", {}, ["order:read"]);
        await prisma.integrationSsoPermission.create({
            data: { client_id: client.clientId, key: client.key("order:refund"), description: "Refund", group_label: "Order", level: "full", depends_on: [client.key("order:read")], retired_at: new Date() },
        });

        const items = (await list()).filter((item) => item.app?.code === client.code);

        expect(items.map((item) => item.key).sort()).toEqual([client.accessKey, client.key("order:read"), client.key("order:refund")].sort());
        const access = items.find((item) => item.key === client.accessKey);
        expect(access).toMatchObject({ level: "view", depends_on: [], retired: false, app: { code: client.code, name: "App permlist" } });
        const refund = items.find((item) => item.key === client.key("order:refund"));
        expect(refund).toMatchObject({ level: "full", depends_on: [client.key("order:read")], retired: true });
        for (const item of items) expect(ResponsePermissionItemSchema.safeParse(item).success).toBe(true);
    });

    test("a client without an access key adds no item, and no key appears twice", async () => {
        await createOidcClient("permnone", { sso_access_permission: null, sso_enabled: false });

        const items = await list();

        expect(items.some((item) => item.app?.code === `${OIDC_CLIENT_PREFIX}_permnone`)).toBe(false);
        expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
    });

    test("static items keep module and group and now carry level and depends_on", async () => {
        const items = await list();

        const refund = items.find((item) => item.key === "supplier:read");
        expect(refund).toMatchObject({ module: "supplier", level: "view", depends_on: [] });
        expect(items.filter((item) => !item.app).every((item) => item.level !== undefined && Array.isArray(item.depends_on))).toBe(true);
    });
});

// CODE review be r1 F1 (S22, D10, API4): the list has hard take maximums and a deterministic order.
describe("listPermissionItems: hard take caps", () => {
    afterEach(async () => {
        await prisma.integrationSsoPermission.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
        await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
        await prisma.integrationClient.deleteMany({ where: { code: { startsWith: OIDC_CLIENT_PREFIX } } });
    });

    const appCodes = (items: Awaited<ReturnType<typeof listPermissionItems>>) => [...new Set(items.flatMap((item) => (item.app ? [item.app.code] : [])))];

    test("at most `clients` clients, ordered by code, and one warn line that names the cap and no key", async () => {
        for (const suffix of ["capc", "capa", "capb"]) await createOidcClient(suffix, {}, ["order:read"]);
        const warn = spyOn(logger, "warn");
        warn.mockClear();

        const items = await listPermissionItems({ clients: 2, catalogRows: 100 });

        expect(appCodes(items)).toEqual([`${OIDC_CLIENT_PREFIX}_capa`, `${OIDC_CLIENT_PREFIX}_capb`]);
        const lines = warn.mock.calls.map((call) => String(call[0]));
        warn.mockRestore();
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain("client");
        expect(lines[0]).not.toContain("order:read");
    });

    test("at most `catalogRows` catalog rows, in client then key order, and one warn line", async () => {
        const first = await createOidcClient("capr1", {}, ["a:read", "b:read"]);
        await createOidcClient("capr2", {}, ["a:read", "b:read"]);
        const warn = spyOn(logger, "warn");
        warn.mockClear();

        const items = await listPermissionItems({ clients: 100, catalogRows: 3 });

        const catalog = items.filter((item) => item.app && item.group !== "Akses").map((item) => item.key);
        expect(catalog).toEqual([first.key("a:read"), first.key("b:read"), `${OIDC_CLIENT_PREFIX}_capr2:a:read`]);
        const lines = warn.mock.calls.map((call) => String(call[0]));
        warn.mockRestore();
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain("catalog");
    });

    test("at most `warehouses` Warehouse items, and one warn line that names the cap and no key", async () => {
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "prt-wh-cap" } } });
        for (const suffix of ["a", "b", "c"]) {
            await prisma.warehouse.create({ data: { slug: `prt-wh-cap${suffix}`, name: `PRT Cap ${suffix}`, type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
        }
        const warn = spyOn(logger, "warn");
        warn.mockClear();
        try {
            const items = await listPermissionItems({ clients: 100, catalogRows: 100, warehouses: 1 });

            expect(items.filter((item) => item.key.startsWith("warehouse:read:"))).toHaveLength(1);
            const lines = warn.mock.calls.map((call) => String(call[0]));
            expect(lines).toHaveLength(1);
            expect(lines[0]).toContain("warehouse");
            expect(lines[0]).not.toContain("prt-wh-cap");
        } finally {
            warn.mockRestore();
            await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "prt-wh-cap" } } });
        }
    });

    test("under the caps: no warn line, every client and key", async () => {
        await createOidcClient("capu", {}, ["a:read"]);
        const warn = spyOn(logger, "warn");
        warn.mockClear();

        const items = await listPermissionItems({ clients: 100, catalogRows: 100 });

        expect(items.some((item) => item.key === `${OIDC_CLIENT_PREFIX}_capu:a:read`)).toBe(true);
        expect(warn).not.toHaveBeenCalled();
        warn.mockRestore();
    });
});
