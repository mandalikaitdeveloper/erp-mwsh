import { afterEach, describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";
import prisma from "../../config/prisma.js";
import { ResponsePermissionItemSchema } from "@erp/shared/rbac/permission/permission.schema";
import { OIDC_CLIENT_PREFIX, createOidcClient } from "../oidc/oidc.fixture.js";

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
