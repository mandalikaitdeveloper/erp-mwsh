import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";
import { cleanupRbacFixtures, createRoleFixture } from "../fixtures/rbac.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

async function cleanup() {
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: "RT-WH-" } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: [], is_system: false, email: "staff@test.local",
    });
    await cleanup();
});
afterAll(cleanup);

const auth = (t: string) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

describe("warehouse routes", () => {
    test("GET / without perm → 403", async () => {
        const res = await app.request("/api/app/warehouse", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("POST / creates → 201 and valid Response shape", async () => {
        const res = await app.request("/api/app/warehouse", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-WH-Jakarta", type: ["RAW_MATERIAL"] }),
        });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(ResponseWarehouseSchema.safeParse(body.data).success).toBe(true);
    });

    test("GET /:slug → 200; unknown → 404", async () => {
        const ok = await app.request("/api/app/warehouse/rt-wh-jakarta", { headers: auth(superToken) });
        expect(ok.status).toBe(200);
        const miss = await app.request("/api/app/warehouse/does-not-exist", { headers: auth(superToken) });
        expect(miss.status).toBe(404);
    });

    test("PUT /:slug updates → 200", async () => {
        const res = await app.request("/api/app/warehouse/rt-wh-jakarta", {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-WH-Jakarta Pusat" }),
        });
        expect(res.status).toBe(200);
    });

    test("DELETE /:slug soft-deletes → 200, then PATCH /restore/:slug → 200, then DELETE /clean → 200", async () => {
        const del = await app.request("/api/app/warehouse/rt-wh-jakarta", {
            method: "DELETE", headers: auth(superToken),
        });
        expect(del.status).toBe(200);

        const restore = await app.request("/api/app/warehouse/restore/rt-wh-jakarta", {
            method: "PATCH", headers: auth(superToken),
        });
        expect(restore.status).toBe(200);

        // soft-delete again so /clean has something to purge
        await app.request("/api/app/warehouse/rt-wh-jakarta", { method: "DELETE", headers: auth(superToken) });
        const clean = await app.request("/api/app/warehouse/clean", {
            method: "DELETE", headers: auth(superToken),
        });
        expect(clean.status).toBe(200);
    });
});

// T02: every route of warehouse.route.ts answers 401 without a token and 403 for a non-system token that lacks its key.
describe("warehouse routes: 401 and 403 per endpoint", () => {
    const ROUTES: Array<{ name: string; method: string; path: string; key: string; body?: object }> = [
        { name: "GET /", method: "GET", path: "", key: "warehouse:read" },
        { name: "GET /:slug", method: "GET", path: "/rt-wh-auth", key: "warehouse:read" },
        { name: "POST /", method: "POST", path: "", key: "warehouse:create", body: { name: "RT-WH-Auth", type: ["RAW_MATERIAL"] } },
        { name: "PUT /:slug", method: "PUT", path: "/rt-wh-auth", key: "warehouse:update", body: { name: "RT-WH-Auth 2" } },
        { name: "DELETE /:slug", method: "DELETE", path: "/rt-wh-auth", key: "warehouse:delete" },
        { name: "PATCH /restore/:slug", method: "PATCH", path: "/restore/rt-wh-auth", key: "warehouse:restore" },
        { name: "DELETE /clean", method: "DELETE", path: "/clean", key: "warehouse:delete" },
    ];
    const call = (route: (typeof ROUTES)[number], token?: string) =>
        app.request(`/api/app/warehouse${route.path}`, {
            method: route.method,
            headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            ...(route.body ? { body: JSON.stringify(route.body) } : {}),
        });
    const tokenWith = (perms: string[]) =>
        encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

    for (const route of ROUTES) {
        test(`${route.name}: 401 without a token`, async () => {
            expect((await call(route)).status).toBe(401);
        });

        test(`${route.name}: 403 for a token without ${route.key}`, async () => {
            // The token holds every other warehouse key, so only the missing key can be the reason.
            const others = ["warehouse:read", "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore", "warehouse:stock:read"]
                .filter((key) => key !== route.key);
            expect((await call(route, await tokenWith(others))).status).toBe(403);
        });
    }
});

// Warehouse access scope (docs/modules/warehouse/access-scope): AC1-AC9, AC17, AC18, AC20, AC22, AB1-AB3, AB6.
describe("warehouse access scope", () => {
    const SC = "rtsc";
    const A = "rt-wh-sc-a";
    const B = "rt-wh-sc-b";
    let tokens: Record<string, string>;

    const tokenFor = (perms: string[]) =>
        encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
    const get = (path: string, token: string) => app.request(`/api/app/warehouse${path}`, { headers: auth(token) });
    const send = (method: string, path: string, token: string, body?: unknown) =>
        app.request(`/api/app/warehouse${path}`, { method, headers: auth(token), ...(body ? { body: JSON.stringify(body) } : {}) });
    const slugsOf = async (res: Response) => ((await res.json()).data.items as { slug: string }[]).map((i) => i.slug).sort();

    async function scCleanup() {
        await prisma.warehouse.deleteMany({ where: { name: { startsWith: "RT-WH-Sc" } } });
        await cleanupRbacFixtures(SC);
    }

    beforeAll(async () => {
        await scCleanup();
        await prisma.warehouse.create({ data: { slug: A, name: "RT-WH-Sc A", type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
        await prisma.warehouse.create({ data: { slug: B, name: "RT-WH-Sc B", type: ["RAW_MATERIAL"], updated_by: "t@test.local" } });
        tokens = {
            all: await tokenFor(["warehouse:read"]),
            onlyA: await tokenFor([`warehouse:read:${A}`]),
            both: await tokenFor([`warehouse:read:${A}`, `warehouse:read:${B}`]),
            none: await tokenFor(["warehouse:update"]),
            aWrite: await tokenFor([`warehouse:read:${A}`, "warehouse:update", "warehouse:delete", "warehouse:restore"]),
            aCreate: await tokenFor([`warehouse:read:${A}`, "warehouse:create"]),
            wildcard: await tokenFor(["warehouse:read:*"]),
            empty: await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" }),
        };
    });
    afterAll(scCleanup);

    test("AC1: warehouse:read lists every Warehouse", async () => {
        const res = await get("?search=RT-WH-Sc", tokens.all!);
        expect(res.status).toBe(200);
        expect(await slugsOf(res)).toEqual([A, B]);
    });

    test("AC2: one scoped key lists that Warehouse alone, total 1", async () => {
        const res = await get("?search=RT-WH-Sc", tokens.onlyA!);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.items.map((i: { slug: string }) => i.slug)).toEqual([A]);
        expect(body.data.total).toBe(1);
    });

    test("AC3: two scoped keys list those two", async () => {
        expect(await slugsOf(await get("?search=RT-WH-Sc", tokens.both!))).toEqual([A, B]);
    });

    test("AC4/AB1: a Warehouse outside the scope answers 404, like a missing one", async () => {
        const out = await get(`/${B}`, tokens.onlyA!);
        expect(out.status).toBe(404);
        const missing = await get("/rt-wh-sc-missing", tokens.onlyA!);
        expect(missing.status).toBe(404);
        expect((await out.json()).code).toBe((await missing.json()).code);
        expect((await get(`/${A}`, tokens.onlyA!)).status).toBe(200);
    });

    test("AC5: no Warehouse read key answers 403 on list and detail", async () => {
        expect((await get("", tokens.none!)).status).toBe(403);
        expect((await get(`/${A}`, tokens.none!)).status).toBe(403);
    });

    test("AC6: a scoped key plus warehouse:update updates the Warehouse in scope", async () => {
        const res = await send("PUT", `/${A}`, tokens.aWrite!, { name: "RT-WH-Sc A" });
        expect(res.status).toBe(200);
    });

    test("AC7/AB2: update, delete, and restore outside the scope answer 404 and change nothing", async () => {
        expect((await send("PUT", `/${B}`, tokens.aWrite!, { name: "RT-WH-Sc Hacked" })).status).toBe(404);
        expect((await send("DELETE", `/${B}`, tokens.aWrite!)).status).toBe(404);
        const stillThere = await prisma.warehouse.findUniqueOrThrow({ where: { slug: B } });
        expect(stillThere).toMatchObject({ name: "RT-WH-Sc B", deleted_at: null });

        await prisma.warehouse.update({ where: { slug: B }, data: { deleted_at: new Date() } });
        expect((await send("PATCH", `/restore/${B}`, tokens.aWrite!)).status).toBe(404);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug: B } })).deleted_at).not.toBeNull();
        await prisma.warehouse.update({ where: { slug: B }, data: { deleted_at: null } });
    });

    test("AC8: a scoped key without warehouse:update answers 403 on update", async () => {
        expect((await send("PUT", `/${A}`, tokens.onlyA!, { name: "RT-WH-Sc A2" })).status).toBe(403);
    });

    test("AC9/BR7: create needs only its key, whatever the scope", async () => {
        const res = await send("POST", "", tokens.aCreate!, { name: "RT-WH-Xc Created", type: ["RAW_MATERIAL"] });
        expect(res.status).toBe(201);
        const clean = await send("DELETE", "/clean", tokens.aCreate!);
        expect(clean.status).toBe(403);
    });

    test("AB3: search, sort, and trash filters never widen the scope", async () => {
        const search = await get("?search=RT-WH-Sc B", tokens.onlyA!);
        expect(search.status).toBe(200);
        expect(await slugsOf(search)).toEqual([]);

        const sorted = await get("?search=RT-WH-Sc&sortBy=name&sortOrder=desc&take=100", tokens.onlyA!);
        const sortedBody = await sorted.json();
        expect(sortedBody.data.items.map((i: { slug: string }) => i.slug)).toEqual([A]);
        expect(sortedBody.data.total).toBe(1);

        await prisma.warehouse.update({ where: { slug: B }, data: { deleted_at: new Date() } });
        const trash = await get("?trash=true&search=RT-WH-Sc", tokens.onlyA!);
        expect(await slugsOf(trash)).toEqual([]);
        expect((await (await get("?trash=true&search=RT-WH-Sc", tokens.all!)).json()).data.total).toBe(1);
        await prisma.warehouse.update({ where: { slug: B }, data: { deleted_at: null } });
    });

    test("AC22: a literal warehouse:read:* key grants nothing", async () => {
        const list = await get("?search=RT-WH-Sc", tokens.wildcard!);
        expect(list.status).toBe(200);
        expect((await list.json()).data.items).toEqual([]);
        expect((await get(`/${A}`, tokens.wildcard!)).status).toBe(404);
    });

    test("AC20: a system position with no keys lists and opens every Warehouse", async () => {
        expect(await slugsOf(await get("?search=RT-WH-Sc", tokens.empty!))).toEqual([A, B]);
        expect((await get(`/${B}`, tokens.empty!)).status).toBe(200);
    });

    test("AC17/AB6: soft delete is refused with 409 while a Role holds the key, and the message names the Role", async () => {
        const role = await createRoleFixture(SC, "holder", { permissions: [`warehouse:read:${A}`] });
        const res = await send("DELETE", `/${A}`, tokens.aWrite!);
        expect(res.status).toBe(409);
        const body = await res.json();
        expect(body.code).toBe("CONFLICT");
        expect(body.message).toContain(`${SC} holder Divisi · ${SC} holder Posisi`);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug: A } })).deleted_at).toBeNull();
        await prisma.role.delete({ where: { id: role.roleId } });
    });

    test("AC18: soft delete works when no Role holds the key", async () => {
        const res = await send("DELETE", `/${B}`, tokens.empty!);
        expect(res.status).toBe(200);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug: B } })).deleted_at).not.toBeNull();
        expect((await send("PATCH", `/restore/${B}`, tokens.empty!)).status).toBe(200);
    });
});
