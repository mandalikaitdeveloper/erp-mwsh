import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import type { WarehouseType } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseWarehouseSchema } from "../../../modules/application/warehouse/warehouse.schema.js";
import { TEST_STAFF_ID } from "../../setup.js";

// PUT /api/app/warehouse/:slug/outlet-supplies (api.md): AC10 (activity), AC11, AC12, AC13, AB1, and the
// 401, 403, 422, and 400 cases. Warehouse slugs and Outlet slugs use the prefix `ostest-`.
const BASE = "/api/app/warehouse";
const PREFIX = "ostest-";
const STAFF_EMAIL = "outlet-supply.staff@test.local";
const FG: WarehouseType[] = ["FINISH_GOODS"];
const EXACT = ["warehouse:read", "warehouse:update", "outlet:update"];

// encryptAccess is async: the token is awaited inside put.
const tokenWith = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: STAFF_EMAIL });
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const put = async (token: Promise<string> | null, slug: string, body: object) => {
    const value = token ? await token : null;
    return app.request(`${BASE}/${slug}/outlet-supplies`, {
        method: "PUT",
        headers: value ? auth(value) : { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
};

type Fx = { id: string; slug: string; name: string };

async function warehouse(key: string, name: string, type: WarehouseType[] = FG): Promise<Fx> {
    return prisma.warehouse.create({
        data: { slug: `${PREFIX}${key}`, name, type },
        select: { id: true, slug: true, name: true },
    });
}

async function outlet(key: string, name: string): Promise<Fx> {
    return prisma.outlet.create({
        data: { slug: `${PREFIX}${key}`, code: `OSTEST-${key.toUpperCase()}`, name },
        select: { id: true, slug: true, name: true },
    });
}

async function link(o: Fx, w: Fx, priority: number): Promise<void> {
    await prisma.outletWarehouse.create({ data: { outlet_id: o.id, warehouse_id: w.id, priority } });
}

async function rowsOf(outletId: string): Promise<string[]> {
    const rows = await prisma.outletWarehouse.findMany({
        where: { outlet_id: outletId },
        orderBy: { priority: "asc" },
        select: { priority: true, warehouse: { select: { slug: true } } },
    });
    return rows.map((r) => `${r.warehouse.slug}:${r.priority}`);
}

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: STAFF_EMAIL } });
}
beforeEach(cleanup);
afterEach(cleanup);

// Pusat SBY (sby), Cibubur (cbb), Bali (bali), Bdg (bdg) are FG; Kandangan (kdg) is RM only.
async function seedNetwork() {
    const bdg = await warehouse("bdg", "OSTEST Bdg");
    const bali = await warehouse("bali", "OSTEST Bali");
    const sby = await warehouse("sby", "OSTEST Pusat SBY");
    const cbb = await warehouse("cbb", "OSTEST Cibubur");
    const kdg = await warehouse("kdg", "OSTEST Kandangan", ["RAW_MATERIAL"]);
    const o1 = await outlet("o1", "OSTEST O1");
    const o2 = await outlet("o2", "OSTEST O2");
    await link(o1, sby, 1);
    await link(o2, bdg, 1);
    await link(o2, bali, 2);
    return { bdg, bali, sby, cbb, kdg, o1, o2 };
}

describe("PUT /warehouse/:slug/outlet-supplies: authentication and permissions", () => {
    test("401 without a token, no row changes", async () => {
        const { sby, o2 } = await seedNetwork();

        const res = await put(null, sby.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(401);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("AC13: 403 for a Role with warehouse:read and warehouse:update but no outlet:update, no row changes", async () => {
        const { sby, o2 } = await seedNetwork();

        const res = await put(tokenWith(["warehouse:read", "warehouse:update"]), sby.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(403);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("AB1: 403 for a scoped warehouse:read:<slug> key instead of warehouse:read, no row changes", async () => {
        const { sby, o2 } = await seedNetwork();

        const res = await put(tokenWith([`warehouse:read:${sby.slug}`, "warehouse:update", "outlet:update"]), sby.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(403);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("403 for a Role with warehouse:read and outlet:update but no warehouse:update, no row changes", async () => {
        const { sby, o2 } = await seedNetwork();

        const res = await put(tokenWith(["warehouse:read", "outlet:update"]), sby.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(403);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("403 for a Role with outlet:update and warehouse:update but no warehouse:read", async () => {
        const { sby, o2 } = await seedNetwork();

        const res = await put(tokenWith(["warehouse:update", "outlet:update"]), sby.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(403);
    });
});

describe("PUT /warehouse/:slug/outlet-supplies: validation and refusals", () => {
    test("422 for a duplicate Outlet slug, no row changes", async () => {
        const { sby, o2 } = await seedNetwork();

        const res = await put(tokenWith(EXACT), sby.slug, { outlet_slugs: [o2.slug, o2.slug] });

        expect(res.status).toBe(422);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("AC11: removing the only supplier of O1 from Pusat SBY answers 400, names O1, and O1 keeps gfg-sby", async () => {
        const { sby, o1 } = await seedNetwork();

        const res = await put(tokenWith(EXACT), sby.slug, { outlet_slugs: [] });

        expect(res.status).toBe(400);
        const body = await res.json() as { code: string; message: string };
        expect(body.code).toBe("WAREHOUSE_OUTLET_SUPPLY_INVALID");
        expect(body.message).toBe(
            "Outlet OSTEST O1 hanya disuplai gudang ini. Tambahkan outlet ini di Detail Gudang lain lebih dulu, lalu lepas dari gudang ini.",
        );
        expect(await rowsOf(o1.id)).toEqual([`${PREFIX}sby:1`]);
    });

    test("AC12: adding Outlet O3 that already has 20 supplying Warehouses from Cibubur answers 400, names it, no row changes", async () => {
        const { cbb } = await seedNetwork();
        const o3 = await outlet("o3", "OSTEST O3");
        const many = await prisma.warehouse.createManyAndReturn({
            data: Array.from({ length: 20 }, (_, i) => ({ slug: `${PREFIX}pemasok-${i}`, name: `OSTEST PEMASOK ${i}`, type: FG })),
            select: { id: true, slug: true, name: true },
        });
        await prisma.outletWarehouse.createMany({ data: many.map((w, i) => ({ outlet_id: o3.id, warehouse_id: w.id, priority: i + 1 })) });
        const before = await rowsOf(o3.id);

        const res = await put(tokenWith(EXACT), cbb.slug, { outlet_slugs: [o3.slug] });

        expect(res.status).toBe(400);
        const body = await res.json() as { code: string; message: string };
        expect(body.code).toBe("WAREHOUSE_OUTLET_SUPPLY_INVALID");
        expect(body.message).toContain("OSTEST O3");
        expect(await rowsOf(o3.id)).toEqual(before);
    });

    test("AC12: Kandangan (RM only) answers 400 and names the Warehouse, no row changes", async () => {
        const { kdg, o2 } = await seedNetwork();

        const res = await put(tokenWith(EXACT), kdg.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(400);
        const body = await res.json() as { code: string; message: string };
        expect(body.code).toBe("WAREHOUSE_OUTLET_SUPPLY_INVALID");
        expect(body.message).toContain("OSTEST Kandangan");
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("400 for a trashed Warehouse, no row changes", async () => {
        const { sby, o2 } = await seedNetwork();
        await prisma.warehouse.update({ where: { id: sby.id }, data: { deleted_at: new Date() } });

        const res = await put(tokenWith(EXACT), sby.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(400);
        expect((await res.json() as { code: string }).code).toBe("WAREHOUSE_OUTLET_SUPPLY_INVALID");
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("400 for a trashed Outlet slug, names it, no row changes", async () => {
        const { sby, o2 } = await seedNetwork();
        await prisma.outlet.update({ where: { id: o2.id }, data: { deleted_at: new Date() } });

        const res = await put(tokenWith(EXACT), sby.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(400);
        const body = await res.json() as { code: string; message: string };
        expect(body.code).toBe("WAREHOUSE_OUTLET_SUPPLY_INVALID");
        expect(body.message).toContain(o2.slug);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("400 for a missing Outlet slug, names it, no row changes", async () => {
        const { sby, o2 } = await seedNetwork();

        const res = await put(tokenWith(EXACT), sby.slug, { outlet_slugs: [o2.slug, `${PREFIX}missing`] });

        expect(res.status).toBe(400);
        const body = await res.json() as { code: string; message: string };
        expect(body.code).toBe("WAREHOUSE_OUTLET_SUPPLY_INVALID");
        expect(body.message).toContain(`${PREFIX}missing`);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });
});

describe("PUT /warehouse/:slug/outlet-supplies: not found", () => {
    test("404 for an unknown Warehouse slug, no row changes", async () => {
        const { o2 } = await seedNetwork();

        const res = await put(tokenWith(EXACT), `${PREFIX}missing-wh`, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(404);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });

    test("404 for the system Warehouse dalam-perjalanan, no row changes", async () => {
        const { o2 } = await seedNetwork();
        // The system Warehouse of stock in transit comes from the migration. The test database must hold it.
        expect(await prisma.warehouse.findUnique({ where: { slug: "dalam-perjalanan" }, select: { id: true } })).not.toBeNull();

        const res = await put(tokenWith(EXACT), "dalam-perjalanan", { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(404);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });
});

describe("PUT /warehouse/:slug/outlet-supplies: body limit (SEC-3)", () => {
    test("SEC-3: 413 for a body over 256 KB, no row changes", async () => {
        const { sby, o1, o2 } = await seedNetwork();

        // Valid JSON with trailing spaces and a valid set (keeps O1): only the size is over the limit.
        const body = `${JSON.stringify({ outlet_slugs: [o1.slug, o2.slug] })}${" ".repeat(300 * 1024)}`;
        const res = await app.request(`${BASE}/${sby.slug}/outlet-supplies`, {
            method: "PUT",
            headers: auth(await tokenWith(EXACT)),
            body,
        });

        expect(res.status).toBe(413);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });
});

describe("PUT /warehouse/:slug/outlet-supplies: success and activity log", () => {
    test("adds O2 to Pusat SBY next to O1, answers the detail with its outlets, writes one activity row", async () => {
        const { sby, o1, o2 } = await seedNetwork();

        const res = await put(tokenWith(EXACT), sby.slug, { outlet_slugs: [o1.slug, o2.slug] });

        expect(res.status).toBe(200);
        const parsed = ResponseWarehouseSchema.safeParse((await res.json() as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data?.main_kind).toBeNull();
        expect(parsed.data?.outlets?.map((o) => [o.slug, o.priority])).toEqual([[o1.slug, 1], [o2.slug, 3]]);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`, `${PREFIX}sby:3`]);

        const logs = await prisma.loggingActivity.findMany({ where: { email: STAFF_EMAIL, description: { startsWith: `Warehouse #${sby.slug}` } } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!.description).toContain(`+${o2.slug}`);
    });

    test("a save with no change writes no Outlet row change and still answers 200", async () => {
        const { bdg, o2 } = await seedNetwork();

        const res = await put(tokenWith(EXACT), bdg.slug, { outlet_slugs: [o2.slug] });

        expect(res.status).toBe(200);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });
});

// Jadikan utama (BR25, AC33): O2 has gfg-bdg 1, gfg-bali 2, gfg-cbb 3 before the save.
async function seedPrimaryNetwork() {
    const bdg = await warehouse("bdg", "OSTEST Bdg");
    const bali = await warehouse("bali", "OSTEST Bali");
    const cbb = await warehouse("cbb", "OSTEST Cibubur");
    const o2 = await outlet("o2", "OSTEST O2");
    await link(o2, bdg, 1);
    await link(o2, bali, 2);
    await link(o2, cbb, 3);
    return { bdg, bali, cbb, o2 };
}

describe("PUT /warehouse/:slug/outlet-supplies: Jadikan utama (AC33, BR25)", () => {
    test("AC33: primary_outlet_slugs makes Cibubur priority 1 of O2; the others keep their order after it", async () => {
        const { cbb, o2 } = await seedPrimaryNetwork();

        const res = await put(tokenWith(EXACT), cbb.slug, { outlet_slugs: [o2.slug], primary_outlet_slugs: [o2.slug] });

        expect(res.status).toBe(200);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}cbb:1`, `${PREFIX}bdg:2`, `${PREFIX}bali:3`]);
    });

    test("AC33: 422 when a primary Outlet is not in outlet_slugs, no row changes", async () => {
        const { cbb, o2 } = await seedPrimaryNetwork();
        const o1 = await outlet("o1", "OSTEST O1");
        await link(o1, cbb, 1);

        const res = await put(tokenWith(EXACT), cbb.slug, { outlet_slugs: [o2.slug], primary_outlet_slugs: [o1.slug] });

        expect(res.status).toBe(422);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`, `${PREFIX}cbb:3`]);
        expect(await rowsOf(o1.id)).toEqual([`${PREFIX}cbb:1`]);
    });

    test("AC33: a save that only makes an Outlet primary logs the Outlet slug, not tanpa perubahan", async () => {
        const { cbb, o2 } = await seedPrimaryNetwork();

        await put(tokenWith(EXACT), cbb.slug, { outlet_slugs: [o2.slug], primary_outlet_slugs: [o2.slug] });

        const logs = await prisma.loggingActivity.findMany({
            where: { email: STAFF_EMAIL, description: { startsWith: `Warehouse #${cbb.slug}` } },
            select: { description: true },
        });
        expect(logs.map((l) => l.description)).toEqual([`Warehouse #${cbb.slug}: outlet dijadikan utama ${o2.slug}`]);
    });
});
