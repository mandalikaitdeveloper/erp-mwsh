import { describe, test, expect, beforeAll, afterAll, afterEach } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseOutletSchema } from "../../modules/application/outlet/outlet.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;
let fgSlug: string;
let rmSlug: string;
let fg2Slug: string;
let trashedFgSlug: string;

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { name: { startsWith: "RT-OUT-" } } });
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
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "outrt-wh-" } } });
    const fg = await prisma.warehouse.create({
        data: { slug: "outrt-wh-fg", name: "OUTRT WH FG", type: ["FINISH_GOODS"], updated_by: "superadmin@test.local" },
    });
    const rm = await prisma.warehouse.create({
        data: { slug: "outrt-wh-rm", name: "OUTRT WH RM", type: ["RAW_MATERIAL"], updated_by: "superadmin@test.local" },
    });
    const fg2 = await prisma.warehouse.create({
        data: { slug: "outrt-wh-fg2", name: "OUTRT WH FG2", type: ["FINISH_GOODS"], updated_by: "superadmin@test.local" },
    });
    const trashedFg = await prisma.warehouse.create({
        data: { slug: "outrt-wh-fg-trashed", name: "OUTRT WH FG TRASHED", type: ["FINISH_GOODS"], updated_by: "superadmin@test.local", deleted_at: new Date() },
    });
    fgSlug = fg.slug;
    rmSlug = rm.slug;
    fg2Slug = fg2.slug;
    trashedFgSlug = trashedFg.slug;
});

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "outrt-wh-" } } });
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

// Fixture only: the create path gives one Warehouse (BR23). A second supplier is a junction row, as Detail Gudang writes it.
async function addSupplier(outletSlug: string, warehouseSlug: string, priority: number) {
    const outlet = await prisma.outlet.findUniqueOrThrow({ where: { slug: outletSlug }, select: { id: true } });
    const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: warehouseSlug }, select: { id: true } });
    await prisma.outletWarehouse.create({ data: { outlet_id: outlet.id, warehouse_id: warehouse.id, priority } });
}

describe("outlet routes integration", () => {
    test("RBAC: staff without outlet:read → 403 on GET; without outlet:create → 403 on POST", async () => {
        const getRes = await app.request("/api/app/outlet", { headers: auth(noPermToken) });
        expect(getRes.status).toBe(403);

        const postRes = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(noPermToken),
            body: JSON.stringify({ name: "RT-OUT-NoPerm", primary_warehouse_slug: fgSlug }),
        });
        expect(postRes.status).toBe(403);
    });

    test("Validation: POST with the removed supply_warehouse_slugs and no primary → 422 and no Outlet", async () => {
        const res = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-SupplyOnly", supply_warehouse_slugs: [fgSlug] }),
        });
        expect(res.status).toBe(422);
        expect(await prisma.outlet.count({ where: { name: "RT-OUT-SupplyOnly" } })).toBe(0);
    });

    test("Validation: POST with a primary slug that is unknown → 400; non-FG warehouse slug → 400", async () => {
        const unknownRes = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-Unknown", primary_warehouse_slug: "unknown-wh" }),
        });
        expect(unknownRes.status).toBe(400);

        const nonFgRes = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-NonFG", primary_warehouse_slug: rmSlug }),
        });
        expect(nonFgRes.status).toBe(400);
    });

    test("AC30: POST with primary_warehouse_slug → 201 and one supply at priority 1", async () => {
        const res = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-Primary", primary_warehouse_slug: fgSlug }),
        });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(body.data.supplies).toEqual([{ warehouse_slug: fgSlug, name: "OUTRT WH FG", priority: 1 }]);
    });

    test("AC30: POST with primary_warehouse_slug naming an RM Warehouse → 400 and no Outlet is created", async () => {
        const res = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-PrimaryRM", primary_warehouse_slug: rmSlug }),
        });
        expect(res.status).toBe(400);
        expect(await prisma.outlet.count({ where: { name: "RT-OUT-PrimaryRM" } })).toBe(0);
    });

    test("AC30: POST with primary_warehouse_slug naming a trashed Warehouse → 400 and no Outlet is created", async () => {
        const res = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-PrimaryTrash", primary_warehouse_slug: trashedFgSlug }),
        });
        expect(res.status).toBe(400);
        expect(await prisma.outlet.count({ where: { name: "RT-OUT-PrimaryTrash" } })).toBe(0);
    });

    test("AC30: POST with primary_warehouse_slug naming a missing Warehouse → 400 and no Outlet is created", async () => {
        const res = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-PrimaryMissing", primary_warehouse_slug: "unknown-wh" }),
        });
        expect(res.status).toBe(400);
        expect(await prisma.outlet.count({ where: { name: "RT-OUT-PrimaryMissing" } })).toBe(0);
    });

    test("AC30: POST with no Warehouse field → 422", async () => {
        const res = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-NoWarehouse" }),
        });
        expect(res.status).toBe(422);
        expect(await prisma.outlet.count({ where: { name: "RT-OUT-NoWarehouse" } })).toBe(0);
    });

    test("AC31: PUT with a new name keeps the supply rows and their priorities", async () => {
        const createRes = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-Keep A", primary_warehouse_slug: fgSlug }),
        });
        expect(createRes.status).toBe(201);
        const slug = (await createRes.json()).data.slug;
        await addSupplier(slug, fg2Slug, 2);

        const updateRes = await app.request(`/api/app/outlet/${slug}`, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-Keep A Baru" }),
        });
        expect(updateRes.status).toBe(200);
        const body = await updateRes.json();
        expect(body.data.name).toBe("RT-OUT-Keep A Baru");
        expect(body.data.supplies).toEqual([
            { warehouse_slug: fgSlug, name: "OUTRT WH FG", priority: 1 },
            { warehouse_slug: fg2Slug, name: "OUTRT WH FG2", priority: 2 },
        ]);
    });

    test("AC31: PUT that still sends supply_warehouse_slugs changes no row", async () => {
        const createRes = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-Keep B", primary_warehouse_slug: fgSlug }),
        });
        expect(createRes.status).toBe(201);
        const created = (await createRes.json()).data;
        await addSupplier(created.slug, fg2Slug, 2);

        const updateRes = await app.request(`/api/app/outlet/${created.slug}`, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-Keep B", supply_warehouse_slugs: [fg2Slug] }),
        });
        expect(updateRes.status).toBe(200);
        const body = await updateRes.json();
        expect(body.data.supplies).toEqual([
            { warehouse_slug: fgSlug, name: "OUTRT WH FG", priority: 1 },
            { warehouse_slug: fg2Slug, name: "OUTRT WH FG2", priority: 2 },
        ]);
        const rows = await prisma.outletWarehouse.findMany({
            where: { outlet_id: (await prisma.outlet.findFirstOrThrow({ where: { slug: created.slug }, select: { id: true } })).id },
            orderBy: { priority: "asc" },
            select: { priority: true },
        });
        expect(rows.map((r) => r.priority)).toEqual([1, 2]);
    });

    test("CRUD happy path: POST 201 → GET detail 200 → PUT 200 → DELETE 200 → PATCH restore 200 → DELETE clean 200", async () => {
        // 1. POST create
        const createRes = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-Surabaya", type: "RETAIL", primary_warehouse_slug: fgSlug }),
        });
        expect(createRes.status).toBe(201);
        const createBody = await createRes.json();
        expect(ResponseOutletSchema.safeParse(createBody.data).success).toBe(true);
        const slug = createBody.data.slug;

        // 2. GET detail
        const detailRes = await app.request(`/api/app/outlet/${slug}`, { headers: auth(superToken) });
        expect(detailRes.status).toBe(200);

        // 3. PUT update
        const updateRes = await app.request(`/api/app/outlet/${slug}`, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-OUT-Surabaya Pusat" }),
        });
        expect(updateRes.status).toBe(200);
        const updateBody = await updateRes.json();
        expect(updateBody.data.name).toBe("RT-OUT-Surabaya Pusat");

        // 4. DELETE softDelete
        const delRes = await app.request(`/api/app/outlet/${slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(delRes.status).toBe(200);

        // 5. PATCH restore
        const restoreRes = await app.request(`/api/app/outlet/restore/${slug}`, {
            method: "PATCH",
            headers: auth(superToken),
        });
        expect(restoreRes.status).toBe(200);

        // Soft delete again for clean
        await app.request(`/api/app/outlet/${slug}`, { method: "DELETE", headers: auth(superToken) });

        // 6. DELETE clean
        const cleanRes = await app.request("/api/app/outlet/clean", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(cleanRes.status).toBe(200);
    });

    test("Concurrency: 2 parallel POST with same manual code → 1 x 201 + 1 x 400", async () => {
        const results = await Promise.all([
            app.request("/api/app/outlet", {
                method: "POST",
                headers: auth(superToken),
                body: JSON.stringify({ name: "RT-OUT-Race 1", code: "OUT_RACE_RT", primary_warehouse_slug: fgSlug }),
            }),
            app.request("/api/app/outlet", {
                method: "POST",
                headers: auth(superToken),
                body: JSON.stringify({ name: "RT-OUT-Race 2", code: "OUT_RACE_RT", primary_warehouse_slug: fgSlug }),
            }),
        ]);
        const statuses = results.map((r) => r.status);
        expect(statuses).toContain(201);
        expect(statuses).toContain(400);
    });

    test("Route ordering: DELETE /api/app/outlet/clean does NOT match /:slug handler when trash is empty → 400 not 404", async () => {
        // Ensure trash is empty
        await prisma.outlet.deleteMany({ where: { deleted_at: { not: null } } });

        const cleanRes = await app.request("/api/app/outlet/clean", {
            method: "DELETE",
            headers: auth(superToken),
        });
        // If it matched /:slug, it would look for slug="clean" and return 404 "Outlet tidak ditemukan".
        // Since it correctly matches /clean, it checks trash count === 0 and throws BadRequestError -> 400 "Tidak ada outlet di trash".
        expect(cleanRes.status).toBe(400);
        const body = await cleanRes.json();
        expect(body.message).toContain("Tidak ada outlet di trash");
    });
});
