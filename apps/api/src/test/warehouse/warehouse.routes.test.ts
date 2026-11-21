import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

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
