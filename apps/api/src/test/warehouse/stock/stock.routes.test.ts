import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseWarehouseStockSchema } from "@erp/shared/warehouse/stock/stock.schema";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { IN_TRANSIT_SLUG, ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";

// GET /api/app/warehouse/:slug/stock (access-scope AC10-AC12, AC20, AB1, 401, 403, 404, 422).
const P = "WSTKR-";
const FG_WH = "wstkr-fg";
const RM_WH = "wstkr-rm";
const PERIOD = new Date("2026-11-01T00:00:00.000Z");
const STOCK = "warehouse:stock:read";

const token = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email: "staff@test.local", perms, is_system: false });
const get = (slug: string, auth?: string, search = "?period_month=2026-11") =>
    app.request(`/api/app/warehouse/${slug}/stock${search}`, { headers: auth ? { Authorization: `Bearer ${auth}` } : {} });

let tokens: Record<string, string>;

async function cleanup() {
    const warehouses = await prisma.warehouse.findMany({ where: { slug: { startsWith: "wstkr-" } }, select: { id: true } });
    const ids = warehouses.map((w) => w.id);
    await prisma.fGStock.deleteMany({ where: { location_id: { in: ids } } });
    await prisma.rMStock.deleteMany({ where: { location_id: { in: ids } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "wstkr-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "wstkr-" } } });
}

beforeAll(async () => {
    await cleanup();
    const fgWh = await prisma.warehouse.create({ data: { slug: FG_WH, name: `${P}FG`, type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
    const rmWh = await prisma.warehouse.create({ data: { slug: RM_WH, name: `${P}RM`, type: ["RAW_MATERIAL"], updated_by: "t@test.local" } });
    const fg = await prisma.finishGood.create({ data: { code: `${P}FG-A`, slug: "wstkr-fg-a", name: "Wstkr Parfum A" } });
    const rm = await prisma.rawMaterial.create({ data: { barcode: `${P}RM-A`, slug: "wstkr-rm-a", name: "Wstkr Bibit A" } });
    await prisma.fGStock.createMany({
        data: [
            { fg_id: fg.id, location_id: fgWh.id, stock_condition: "GOOD", period_month: PERIOD, qty: 10 },
            { fg_id: fg.id, location_id: fgWh.id, stock_condition: "REJECT", period_month: PERIOD, qty: 2 },
        ],
    });
    await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: rmWh.id, stock_condition: "HOLD", period_month: PERIOD, qty: "3.50" } });
    tokens = {
        onlyFg: await token([`warehouse:read:${FG_WH}`, STOCK]),
        all: await token(["warehouse:read", STOCK]),
        noStock: await token(["warehouse:read"]),
        stockOnly: await token([STOCK]),
        none: await token([]),
        system: await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", email: "superadmin@test.local", perms: [], is_system: true }),
    };
});

afterAll(cleanup);

describe("GET /api/app/warehouse/:slug/stock", () => {
    test("401 without a token", async () => {
        expect((await get(FG_WH)).status).toBe(401);
    });

    test("AC11: 403 for a token without warehouse:stock:read, whatever its read keys", async () => {
        expect((await get(FG_WH, tokens.noStock!)).status).toBe(403);
        expect((await get(FG_WH, tokens.none!)).status).toBe(403);
    });

    test("AC10: a scoped key plus warehouse:stock:read returns a contract-valid body", async () => {
        const res = await get(FG_WH, tokens.onlyFg!);
        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        const body = await res.json();
        expect(ResponseWarehouseStockSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.items).toEqual([
            expect.objectContaining({ code: `${P}FG-A`, good_qty: 10, reject_qty: 2, hold_qty: null, total_qty: 12 }),
        ]);
    });

    test("AC12/AB1: a Warehouse outside the scope answers 404, like a missing one", async () => {
        const out = await get(RM_WH, tokens.onlyFg!);
        const missing = await get("wstkr-missing", tokens.onlyFg!);
        expect(out.status).toBe(404);
        expect(missing.status).toBe(404);
        expect((await out.json()).code).toBe((await missing.json()).code);
    });

    test("ADR 0009: the system Warehouse has no stock view, even for a system token", async () => {
        await ensureSystemWarehouse();
        const res = await get(IN_TRANSIT_SLUG, tokens.system!);
        expect(res.status).toBe(404);
        expect((await res.json()).code).toBe("NOT_FOUND");
    });

    test("warehouse:stock:read alone, with no read key, reaches no Warehouse", async () => {
        expect((await get(FG_WH, tokens.stockOnly!)).status).toBe(404);
    });

    test("warehouse:read plus the stock key reads every Warehouse; the RM body has HOLD", async () => {
        const res = await get(RM_WH, tokens.all!);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(ResponseWarehouseStockSchema.safeParse(body.data).success).toBe(true);
        expect(body.data).toMatchObject({ item_type: "RM", totals: { total_hold: 3.5 } });
    });

    test("AC20: a system position with no keys reads the stock", async () => {
        expect((await get(FG_WH, tokens.system!)).status).toBe(200);
    });

    test("take: 500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
        const max = await get(FG_WH, tokens.all!, "?period_month=2026-11&take=500");
        expect(max.status).toBe(200);
        expect((await max.json()).data.take).toBe(500);
        const over = await get(FG_WH, tokens.all!, "?period_month=2026-11&take=501");
        expect(over.status).toBe(422);
        expect((await over.json()).code).toBe("VALIDATION_ERROR");
        expect((await (await get(FG_WH, tokens.all!)).json()).data.take).toBe(25);
    });

    test("422 for an item_type the Warehouse does not have, a bad period, a bad take, and a bad sort", async () => {
        expect((await get(FG_WH, tokens.all!, "?item_type=RM")).status).toBe(422);
        expect((await get(FG_WH, tokens.all!, "?period_month=2026-13")).status).toBe(422);
        expect((await get(FG_WH, tokens.all!, "?take=501")).status).toBe(422);
        expect((await get(FG_WH, tokens.all!, "?sortBy=updated_by;drop")).status).toBe(422);
    });
});
