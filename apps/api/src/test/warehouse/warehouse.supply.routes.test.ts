import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

// Supply relation routes (docs/modules/warehouse/supply/api.md): AC1, AC2, AC3, AC5, AC6, AC9, AC10, AC13, AB1, AB4.
const PREFIX = "rt-sup-";
const BASE = "/api/app/warehouse";
const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
const tokenWith = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

const put = (token: string, slug: string, body: object) =>
    app.request(`${BASE}/${slug}`, { method: "PUT", headers: auth(token), body: JSON.stringify(body) });

async function seed(key: string, type: Array<"RAW_MATERIAL" | "FINISH_GOODS"> = ["RAW_MATERIAL"]) {
    return prisma.warehouse.create({
        data: { slug: `${PREFIX}${key}`, name: `RT-SUP-${key.toUpperCase()}`, type },
        select: { id: true, slug: true },
    });
}

async function cleanup() {
    await prisma.warehouseSupply.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouseSupply.deleteMany({ where: { supplier_warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { OR: [{ slug: { startsWith: PREFIX } }, { name: { startsWith: "RT-SUP-" } }] } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    await cleanup();
});
afterEach(cleanup);

describe("PUT /warehouse/:slug with a relation field", () => {
    test("AC1, AC2: sets both sides and answers the shared response with both lists", async () => {
        const a = await seed("a");
        await seed("b");
        await seed("c");

        const res = await put(superToken, a.slug, { supplies_to_warehouse_slugs: [`${PREFIX}b`] });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: unknown };
        const parsed = ResponseWarehouseSchema.safeParse(body.data);
        expect(parsed.success).toBe(true);
        expect(parsed.data?.supplies_to).toEqual([{ slug: `${PREFIX}b`, name: "RT-SUP-B", type: ["RAW_MATERIAL"] }]);

        const both = await put(superToken, a.slug, { supplies_to_warehouse_slugs: [`${PREFIX}b`, `${PREFIX}c`] });
        expect(both.status).toBe(200);
        const detailC = await app.request(`${BASE}/${PREFIX}c`, { headers: auth(superToken) });
        const c = ResponseWarehouseSchema.parse((await detailC.json() as { data: unknown }).data);
        expect(c.supplied_from?.map((w) => w.slug)).toEqual([a.slug]);

        const none = await put(superToken, a.slug, { supplies_to_warehouse_slugs: [] });
        expect(none.status).toBe(200);
        expect(await prisma.warehouseSupply.count({ where: { supplier_warehouse_id: a.id } })).toBe(0);
    });

    test("AC4 (decision l): an RM Warehouse sets an FG-type Warehouse as Gudang yang Dipasok and answers 200", async () => {
        const rm = await seed("rm");
        const fg = await seed("fg", ["FINISH_GOODS"]);

        const res = await put(superToken, rm.slug, { supplies_to_warehouse_slugs: [fg.slug] });

        expect(res.status).toBe(200);
        const parsed = ResponseWarehouseSchema.parse((await res.json() as { data: unknown }).data);
        expect(parsed.supplies_to).toEqual([{ slug: fg.slug, name: "RT-SUP-FG", type: ["FINISH_GOODS"] }]);
        expect(await prisma.warehouseSupply.count({ where: { supplier_warehouse_id: rm.id, warehouse_id: fg.id } })).toBe(1);
    });

    test("AC3: a missing slug answers 400 WAREHOUSE_SUPPLY_INVALID, a duplicate or 51 slugs answer 422", async () => {
        const a = await seed("a");
        await seed("b");

        const missing = await put(superToken, a.slug, { supplies_to_warehouse_slugs: ["rt-sup-missing"] });
        expect(missing.status).toBe(400);
        expect((await missing.json() as { code: string }).code).toBe("WAREHOUSE_SUPPLY_INVALID");

        const duplicate = await put(superToken, a.slug, { supplies_to_warehouse_slugs: [`${PREFIX}b`, `${PREFIX}b`] });
        expect(duplicate.status).toBe(422);
        const tooMany = await put(superToken, a.slug, { supplies_to_warehouse_slugs: Array.from({ length: 51 }, (_, i) => `rt-sup-x${i}`) });
        expect(tooMany.status).toBe(422);
        const blank = await put(superToken, a.slug, { supplies_to_warehouse_slugs: ["  "] });
        expect(blank.status).toBe(422);
        expect(await prisma.warehouseSupply.count({ where: { OR: [{ warehouse_id: a.id }, { supplier_warehouse_id: a.id }] } })).toBe(0);
    });

    test("401 without a token", async () => {
        const res = await app.request(`${BASE}/${PREFIX}b`, {
            method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ supplies_to_warehouse_slugs: [] }),
        });
        expect(res.status).toBe(401);
    });

    test("403 without warehouse:update, and a missing warehouse slug answers 404", async () => {
        const a = await seed("a");
        const b = await seed("b");

        const readOnly = await put(await tokenWith(["warehouse:read"]), b.slug, { supplies_to_warehouse_slugs: [a.slug] });
        expect(readOnly.status).toBe(403);
        const unknown = await put(superToken, "rt-sup-nope", { supplies_to_warehouse_slugs: [] });
        expect(unknown.status).toBe(404);
        expect(await prisma.warehouseSupply.count({ where: { supplier_warehouse_id: b.id } })).toBe(0);
    });

    test("AC5, AB1: a Role with only warehouse:read:<slug> and warehouse:update answers 403 and changes nothing", async () => {
        const a = await seed("a");
        const b = await seed("b");

        const scoped = await put(await tokenWith([`warehouse:read:${b.slug}`, "warehouse:update"]), b.slug, { supplies_to_warehouse_slugs: [a.slug] });

        expect(scoped.status).toBe(403);
        expect(await prisma.warehouseSupply.count({ where: { supplier_warehouse_id: b.id } })).toBe(0);
    });

    test("a token with warehouse:read and warehouse:update only (no all-keys) sets the relation", async () => {
        const a = await seed("a");
        const b = await seed("b");

        const res = await put(await tokenWith(["warehouse:read", "warehouse:update"]), b.slug, { supplies_to_warehouse_slugs: [a.slug] });

        expect(res.status).toBe(200);
        expect(await prisma.warehouseSupply.count({ where: { supplier_warehouse_id: b.id, warehouse_id: a.id } })).toBe(1);
    });

    test("AC9: a request with supplied_from_warehouse_slugs answers 200 and changes no relation", async () => {
        const a = await seed("a");
        const b = await seed("b");
        const c = await seed("c");
        await prisma.warehouseSupply.create({ data: { warehouse_id: b.id, supplier_warehouse_id: a.id } });

        const res = await put(superToken, b.slug, { supplied_from_warehouse_slugs: [c.slug] });

        expect(res.status).toBe(200);
        expect(await prisma.warehouseSupply.findMany({ where: { warehouse_id: b.id }, select: { supplier_warehouse_id: true } })).toEqual([{ supplier_warehouse_id: a.id }]);
        expect(await prisma.warehouseSupply.count({ where: { supplier_warehouse_id: c.id } })).toBe(0);
    });
});

describe("Warehouse relation visibility and lifecycle", () => {
    test("AC9, AC10, AB4: a reader of B sees A as data in B, and Detail A answers 404", async () => {
        const a = await seed("a");
        const b = await seed("b");
        await prisma.warehouseSupply.create({ data: { warehouse_id: b.id, supplier_warehouse_id: a.id } });
        const reader = await tokenWith([`warehouse:read:${b.slug}`]);

        const ownDetail = await app.request(`${BASE}/${b.slug}`, { headers: auth(reader) });
        expect(ownDetail.status).toBe(200);
        const parsed = ResponseWarehouseSchema.parse((await ownDetail.json() as { data: unknown }).data);
        expect(parsed.supplied_from).toEqual([{ slug: a.slug, name: "RT-SUP-A", type: ["RAW_MATERIAL"] }]);

        const other = await app.request(`${BASE}/${a.slug}`, { headers: auth(reader) });
        expect(other.status).toBe(404);
        expect(JSON.stringify(await other.json())).not.toContain("RT-SUP-B");
    });

    test("AC6: DELETE /:slug answers 409 WAREHOUSE_HAS_SUPPLY, then succeeds once the relation is gone", async () => {
        const a = await seed("a");
        const b = await seed("b");
        await prisma.warehouseSupply.create({ data: { warehouse_id: b.id, supplier_warehouse_id: a.id } });

        const refused = await app.request(`${BASE}/${a.slug}`, { method: "DELETE", headers: auth(superToken) });
        expect(refused.status).toBe(409);
        const body = await refused.json() as { code: string; message: string };
        expect(body.code).toBe("WAREHOUSE_HAS_SUPPLY");
        expect(body.message).toBe("Gudang masih terhubung di jaringan pasokan: RT-SUP-B. Keluarkan hubungan itu dulu.");

        await put(superToken, a.slug, { supplies_to_warehouse_slugs: [] });
        const ok = await app.request(`${BASE}/${a.slug}`, { method: "DELETE", headers: auth(superToken) });
        expect(ok.status).toBe(200);
    });

    test("DELETE /clean answers 409 WAREHOUSE_HAS_SUPPLY while a relation names a trashed Warehouse", async () => {
        const a = await seed("a");
        const b = await seed("b");
        await prisma.warehouseSupply.create({ data: { warehouse_id: b.id, supplier_warehouse_id: a.id } });
        await prisma.warehouse.update({ where: { id: a.id }, data: { deleted_at: new Date() } });

        const res = await app.request(`${BASE}/clean`, { method: "DELETE", headers: auth(superToken) });

        expect(res.status).toBe(409);
        const body = await res.json() as { code: string; message: string };
        expect(body.code).toBe("WAREHOUSE_HAS_SUPPLY");
        expect(body.message).toBe(`Gudang masih terhubung di jaringan pasokan: ${a.slug}. Keluarkan hubungan itu dulu.`);
        expect(await prisma.warehouse.count({ where: { id: a.id } })).toBe(1);
    });

    test("AC13: a create body with relation fields makes the Warehouse without a relation", async () => {
        const a = await seed("a");

        const res = await app.request(BASE, {
            method: "POST", headers: auth(superToken),
            body: JSON.stringify({ name: "RT-SUP-New", type: ["RAW_MATERIAL"], supplies_to_warehouse_slugs: [a.slug] }),
        });

        expect(res.status).toBe(201);
        expect(await prisma.warehouseSupply.count({ where: { OR: [{ warehouse_id: a.id }, { supplier_warehouse_id: a.id }] } })).toBe(0);
    });
});

describe("activity log of a relation save (security F1, S14)", () => {
    const lastLog = async () => (await prisma.loggingActivity.findFirstOrThrow({
        where: { email: "superadmin@test.local", activity: "UPDATE", description: { contains: "RT-SUP-B" } },
        orderBy: { created_at: "desc" },
    })).description;

    test("names the slugs added and removed on the supplies side", async () => {
        const a = await seed("a");
        const c = await seed("c");
        const b = await seed("b");
        await prisma.warehouseSupply.create({ data: { warehouse_id: c.id, supplier_warehouse_id: b.id } });

        const res = await put(superToken, b.slug, { supplies_to_warehouse_slugs: [a.slug] });
        expect(res.status).toBe(200);

        expect(await lastLog()).toContain(`memasok -${c.slug} +${a.slug}`);
    });

    test("a save without a relation field adds no relation text", async () => {
        await seed("b");
        await put(superToken, `${PREFIX}b`, { name: "RT-SUP-B" });
        expect(await lastLog()).not.toContain("dipasok dari");
    });
});
