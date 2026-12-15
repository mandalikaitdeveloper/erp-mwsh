import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";
import { setMainWarehouse } from "../fixtures/main-warehouse.js";
import { demoteQcWarehouse, ensureQcWarehouse } from "../fixtures/qc-warehouse.js";

// Route tests of the main-mark guards (supply README AC20, AC21, AC23; plan S4-2a, QA1, lesson L558).
// Real Postgres through app.request(): each test proves the HTTP status and the error code.

const BASE = "/api/app/warehouse";
const PREFIX = "RT-MG-";
const slugOf = (key: string) => `${PREFIX.toLowerCase()}${key}`;
const ALL_PERMS = getAllPermissions().map((p) => p.key);
const RM = ["RAW_MATERIAL"] as Array<"RAW_MATERIAL" | "FINISH_GOODS">;

let superToken: string;
const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${superToken}` });
const put = (slug: string, body: object) =>
    app.request(`${BASE}/${slug}`, { method: "PUT", headers: headers(), body: JSON.stringify(body) });
const del = (slug: string) => app.request(`${BASE}/${slug}`, { method: "DELETE", headers: headers() });
const postMain = (slug: string, body: object) =>
    app.request(`${BASE}/${slug}/main`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
const detail = async (slug: string) => {
    const res = await app.request(`${BASE}/${slug}`, { headers: headers() });
    expect(res.status).toBe(200);
    return ResponseWarehouseSchema.parse((await res.json() as { data: unknown }).data);
};
const errorOf = async (res: Response) => await res.json() as { code: string; message: string; details?: unknown };

const seed = (key: string, type = RM) =>
    prisma.warehouse.create({
        data: { slug: slugOf(key), name: `${PREFIX}${key}`, type },
        select: { id: true, slug: true },
    });

async function cleanup() {
    await prisma.warehouse.updateMany({ where: { name: { startsWith: PREFIX } }, data: { main_kind: null } });
    await prisma.warehouseSupply.deleteMany({ where: { warehouse: { name: { startsWith: PREFIX } } } });
    await prisma.warehouseSupply.deleteMany({ where: { supplier_warehouse: { name: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: PREFIX }, stock_role: "STANDARD" } });
    await prisma.loggingActivity.deleteMany({ where: { description: { contains: PREFIX.toLowerCase() } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    await cleanup();
});
beforeEach(async () => {
    // The mark is global: another file of the run can leave a holder.
    await prisma.warehouse.updateMany({ where: { main_kind: { not: null } }, data: { main_kind: null } });
});
afterEach(cleanup);
afterAll(cleanup);

describe("AC20: a main Warehouse is never the receiver of a relation", () => {
    test("AC20: PUT C with supplies_to [A] answers 400 WAREHOUSE_SUPPLY_INVALID and changes no relation; PUT A with supplies_to [C] answers 200 and C shows A", async () => {
        const a = await seed("a");
        const c = await seed("c");
        await setMainWarehouse("RAW_MATERIAL", a.id);

        const refused = await put(c.slug, { supplies_to_warehouse_slugs: [a.slug] });
        expect(refused.status).toBe(400);
        expect((await errorOf(refused)).code).toBe("WAREHOUSE_SUPPLY_INVALID");
        expect(await prisma.warehouseSupply.count({ where: { OR: [{ warehouse_id: { in: [a.id, c.id] } }, { supplier_warehouse_id: { in: [a.id, c.id] } }] } })).toBe(0);

        const saved = await put(a.slug, { supplies_to_warehouse_slugs: [c.slug] });
        expect(saved.status).toBe(200);
        const shown = await detail(c.slug);
        expect(shown.supplied_from?.map((w) => w.slug)).toEqual([a.slug]);
    });
});

describe("AC21: a Warehouse with 'Dipasok dari' cannot take the mark", () => {
    test("AC21: POST B/main answers 409 WAREHOUSE_HAS_SUPPLY naming C, and passes after the relation goes", async () => {
        const b = await seed("b");
        const c = await seed("c");
        const link = await put(c.slug, { supplies_to_warehouse_slugs: [b.slug] });
        expect(link.status).toBe(200);

        const refused = await postMain(b.slug, { main_kind: "RAW_MATERIAL" });
        expect(refused.status).toBe(409);
        const body = await errorOf(refused);
        expect(body.code).toBe("WAREHOUSE_HAS_SUPPLY");
        expect(`${body.message} ${JSON.stringify(body.details ?? "")}`).toContain(`${PREFIX}c`);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } })).main_kind).toBeNull();

        const unlink = await put(c.slug, { supplies_to_warehouse_slugs: [] });
        expect(unlink.status).toBe(200);
        const passed = await postMain(b.slug, { main_kind: "RAW_MATERIAL" });
        expect(passed.status).toBe(200);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } })).main_kind).toBe("RAW_MATERIAL");
    });
});

describe("AC23: a main Warehouse keeps its type, role, and row", () => {
    test("AC23: DELETE A answers 409 WAREHOUSE_MAIN_LOCKED, A is unchanged, and after the mark moves to B the delete answers 200", async () => {
        const a = await seed("a");
        const b = await seed("b");
        await setMainWarehouse("RAW_MATERIAL", a.id);

        const refused = await del(a.slug);
        expect(refused.status).toBe(409);
        expect((await errorOf(refused)).code).toBe("WAREHOUSE_MAIN_LOCKED");
        const after = await detail(a.slug);
        expect(after.main_kind).toBe("RAW_MATERIAL");
        expect(after.type).toEqual(RM);

        const moved = await postMain(b.slug, { main_kind: "RAW_MATERIAL" });
        expect(moved.status).toBe(200);
        const passed = await del(a.slug);
        expect(passed.status).toBe(200);
    });

    test("AC23: PUT A with a type list without RAW_MATERIAL answers 409 WAREHOUSE_MAIN_LOCKED and A is unchanged", async () => {
        const a = await seed("a", ["RAW_MATERIAL", "FINISH_GOODS"]);
        await setMainWarehouse("RAW_MATERIAL", a.id);

        const refused = await put(a.slug, { type: ["FINISH_GOODS"] });
        expect(refused.status).toBe(409);
        expect((await errorOf(refused)).code).toBe("WAREHOUSE_MAIN_LOCKED");
        const after = await detail(a.slug);
        expect(after.type).toEqual(["RAW_MATERIAL", "FINISH_GOODS"]);
        expect(after.main_kind).toBe("RAW_MATERIAL");
    });

    test("AC23: PUT A with stock_role QC_INCOMING answers 409 WAREHOUSE_MAIN_LOCKED and A keeps STANDARD", async () => {
        await ensureQcWarehouse();
        await demoteQcWarehouse();
        const a = await seed("a");
        await setMainWarehouse("RAW_MATERIAL", a.id);

        const refused = await put(a.slug, { stock_role: "QC_INCOMING" });
        expect(refused.status).toBe(409);
        expect((await errorOf(refused)).code).toBe("WAREHOUSE_MAIN_LOCKED");
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).stock_role).toBe("STANDARD");
        expect((await detail(a.slug)).main_kind).toBe("RAW_MATERIAL");
    });
});
