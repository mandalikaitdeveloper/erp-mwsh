import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";
import { cleanupRbacFixtures, createRoleFixture } from "../fixtures/rbac.js";
import { demoteQcWarehouse } from "../fixtures/qc-warehouse.js";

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

    test("GET /:slug → 200 with the opname tolerance (default 0); unknown → 404", async () => {
        const ok = await app.request("/api/app/warehouse/rt-wh-jakarta", { headers: auth(superToken) });
        expect(ok.status).toBe(200);
        const detail = (await ok.json()).data;
        expect(detail.opname_tolerance_pct).toBe(0);
        expect(detail.main_kind).toBeNull();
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

// T8 (warehouse transfer): the system Warehouse "Dalam Perjalanan" never shows and never changes (ADR 0009).
describe("warehouse routes and the system Warehouse", () => {
    const SYSTEM = "/api/app/warehouse/dalam-perjalanan";

    test("GET / hides the system row and answers 401 without a token", async () => {
        const res = await app.request("/api/app/warehouse?take=500", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { items: Array<{ slug: string; stock_role: string }> } };
        expect(body.data.items.some((w) => w.slug === "dalam-perjalanan" || w.stock_role === "IN_TRANSIT")).toBe(false);

        const anonymous = await app.request("/api/app/warehouse");
        expect(anonymous.status).toBe(401);
    });

    test("GET / refuses the IN_TRANSIT role filter with 422", async () => {
        const res = await app.request("/api/app/warehouse?stock_role=IN_TRANSIT", { headers: auth(superToken) });
        expect(res.status).toBe(422);
        for (const role of ["STANDARD", "QC_INCOMING"]) {
            const ok = await app.request(`/api/app/warehouse?stock_role=${role}`, { headers: auth(superToken) });
            expect(ok.status).toBe(200);
        }
    });

    test("detail, update, delete, and restore of the system Warehouse answer 404", async () => {
        const detail = await app.request(SYSTEM, { headers: auth(superToken) });
        expect(detail.status).toBe(404);
        const update = await app.request(SYSTEM, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ name: "Dicuri" }) });
        expect(update.status).toBe(404);
        const del = await app.request(SYSTEM, { method: "DELETE", headers: auth(superToken) });
        expect(del.status).toBe(404);
        const restore = await app.request("/api/app/warehouse/restore/dalam-perjalanan", { method: "PATCH", headers: auth(superToken) });
        expect(restore.status).toBe(404);
        expect(await prisma.warehouse.count({ where: { stock_role: "IN_TRANSIT", name: "Dalam Perjalanan", deleted_at: null } })).toBe(1);
    });

    test("POST / and PUT /:slug refuse stock_role IN_TRANSIT with 400", async () => {
        const created = await app.request("/api/app/warehouse", {
            method: "POST", headers: auth(superToken),
            body: JSON.stringify({ name: "RT-WH-Transit", type: ["RAW_MATERIAL"], stock_role: "IN_TRANSIT" }),
        });
        expect(created.status).toBe(400);
        expect((await created.json() as { code: string }).code).toBe("WAREHOUSE_STOCK_ROLE_INVALID");
        expect(await prisma.warehouse.count({ where: { name: "RT-WH-Transit" } })).toBe(0);

        const own = await app.request("/api/app/warehouse", {
            method: "POST", headers: auth(superToken), body: JSON.stringify({ name: "RT-WH-Transit-Own", type: ["RAW_MATERIAL"] }),
        });
        expect(own.status).toBe(201);
        const slug = (await own.json() as { data: { slug: string } }).data.slug;
        const updated = await app.request(`/api/app/warehouse/${slug}`, {
            method: "PUT", headers: auth(superToken), body: JSON.stringify({ stock_role: "IN_TRANSIT" }),
        });
        expect(updated.status).toBe(400);
    });

    test("DELETE /:slug answers 409 WAREHOUSE_HAS_TRANSFER while an open transfer names the Warehouse", async () => {
        const a = await prisma.warehouse.create({ data: { slug: "rt-wh-t8-a", name: "RT-WH-T8-A", type: ["RAW_MATERIAL"] } });
        const b = await prisma.warehouse.create({ data: { slug: "rt-wh-t8-b", name: "RT-WH-T8-B", type: ["RAW_MATERIAL"] } });
        await prisma.stockTransfer.create({
            data: {
                slug: "rt-wh-t8-trf", document_number: "TRF-209901-88888-T8", entity_type: "RM", status: "PACKING_LIST",
                source_warehouse_id: a.id, destination_warehouse_id: b.id, created_by_id: "u1", created_by: "u1@test.local",
            },
        });
        try {
            const res = await app.request("/api/app/warehouse/rt-wh-t8-a", { method: "DELETE", headers: auth(superToken) });
            expect(res.status).toBe(409);
            expect((await res.json() as { code: string }).code).toBe("WAREHOUSE_HAS_TRANSFER");
            const denied = await app.request("/api/app/warehouse/rt-wh-t8-a", { method: "DELETE", headers: auth(noPermToken) });
            expect(denied.status).toBe(403);
        } finally {
            await prisma.stockTransfer.deleteMany({ where: { slug: "rt-wh-t8-trf" } });
            await prisma.warehouse.deleteMany({ where: { slug: { in: ["rt-wh-t8-a", "rt-wh-t8-b"] } } });
        }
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
            aClean: await tokenFor([`warehouse:read:${A}`, "warehouse:delete"]),
            allWrite: await tokenFor(["warehouse:read", "warehouse:update"]),
            allDelete: await tokenFor(["warehouse:read", "warehouse:delete"]),
            updateOnly: await tokenFor(["warehouse:update"]),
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

    test("AC6: warehouse:read plus warehouse:update updates the Warehouse", async () => {
        const res = await send("PUT", `/${A}`, tokens.allWrite!, { name: "RT-WH-Sc A" });
        expect(res.status).toBe(200);
    });

    test("AC7/AB2: a scoped key with write keys gets 403 on update, delete, and restore, in scope and out, and nothing changes", async () => {
        for (const slug of [A, B]) {
            expect((await send("PUT", `/${slug}`, tokens.aWrite!, { name: "RT-WH-Sc Hacked" })).status).toBe(403);
            expect((await send("DELETE", `/${slug}`, tokens.aWrite!)).status).toBe(403);
        }
        for (const slug of [A, B]) {
            expect(await prisma.warehouse.findUniqueOrThrow({ where: { slug } })).toMatchObject({ deleted_at: null });
        }
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug: B } })).name).toBe("RT-WH-Sc B");

        for (const slug of [A, B]) {
            await prisma.warehouse.update({ where: { slug }, data: { deleted_at: new Date() } });
            expect((await send("PATCH", `/restore/${slug}`, tokens.aWrite!)).status).toBe(403);
            expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug } })).deleted_at).not.toBeNull();
            await prisma.warehouse.update({ where: { slug }, data: { deleted_at: null } });
        }
    });

    test("AC8: warehouse:read without warehouse:update answers 403 on update", async () => {
        expect((await send("PUT", `/${A}`, tokens.all!, { name: "RT-WH-Sc A2" })).status).toBe(403);
        expect((await send("PUT", `/${A}`, tokens.onlyA!, { name: "RT-WH-Sc A2" })).status).toBe(403);
        expect((await send("PUT", `/${A}`, tokens.updateOnly!, { name: "RT-WH-Sc A2" })).status).toBe(403);
    });

    test("AC9/BR7: create with only a scoped read key answers 403 and adds no Warehouse", async () => {
        const res = await send("POST", "", tokens.aCreate!, { name: "RT-WH-Xc Created", type: ["RAW_MATERIAL"] });
        expect(res.status).toBe(403);
        expect(await prisma.warehouse.count({ where: { name: "RT-WH-Xc Created" } })).toBe(0);
    });

    test("AC29/AB8: a scoped key with warehouse:delete cannot clean the trash, and the trashed row stays", async () => {
        const slug = "rt-wh-sc-trash";
        await prisma.warehouse.create({ data: { slug, name: "RT-WH-Sc Trash", type: ["RAW_MATERIAL"], updated_by: "t@test.local", deleted_at: new Date() } });
        expect((await send("DELETE", "/clean", tokens.aClean!)).status).toBe(403);
        expect(await prisma.warehouse.count({ where: { slug } })).toBe(1);
    });

    test("AC30: warehouse:read plus warehouse:delete cleans the trash", async () => {
        const slug = "rt-wh-sc-trash2";
        await prisma.warehouse.create({ data: { slug, name: "RT-WH-Sc Trash2", type: ["RAW_MATERIAL"], updated_by: "t@test.local", deleted_at: new Date() } });
        expect((await send("DELETE", "/clean", tokens.allDelete!)).status).toBe(200);
        expect(await prisma.warehouse.count({ where: { slug } })).toBe(0);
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
        const res = await send("DELETE", `/${A}`, tokens.allDelete!);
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

// Po-qc-items BR35, AC47: one QC_INCOMING Warehouse, answered through the route (L558: validate() runs before the service).
describe("warehouse routes: one QC Warehouse (BR35, AC47)", () => {
    const NAME = "RT-WH-QC-ONE";
    beforeAll(async () => { await demoteQcWarehouse(); });
    afterAll(async () => {
        await prisma.warehouse.deleteMany({ where: { name: { startsWith: NAME } } });
        await demoteQcWarehouse();
    });

    test("POST / with QC_INCOMING while one exists → 409 WAREHOUSE_QC_INCOMING_EXISTS, and with none → 201", async () => {
        const first = await app.request("/api/app/warehouse", {
            method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${NAME}-1`, type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" }),
        });
        expect(first.status).toBe(201);
        const second = await app.request("/api/app/warehouse", {
            method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${NAME}-2`, type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" }),
        });
        expect(second.status).toBe(409);
        const body = await second.json();
        expect(body.code).toBe("WAREHOUSE_QC_INCOMING_EXISTS");
        expect(body.message).toBe("Gudang QC sudah ada");
        expect(await prisma.warehouse.count({ where: { name: `${NAME}-2` } })).toBe(0);
    });

    test("PUT /:slug to QC_INCOMING while one exists → 409 WAREHOUSE_QC_INCOMING_EXISTS", async () => {
        const plain = await app.request("/api/app/warehouse", {
            method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${NAME}-3`, type: ["RAW_MATERIAL"] }),
        });
        expect(plain.status).toBe(201);
        const slug = (await plain.json()).data.slug as string;
        const res = await app.request(`/api/app/warehouse/${slug}`, {
            method: "PUT", headers: auth(superToken), body: JSON.stringify({ stock_role: "QC_INCOMING" }),
        });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("WAREHOUSE_QC_INCOMING_EXISTS");
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug } })).stock_role).toBe("STANDARD");
    });
});
