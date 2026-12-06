import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { create, listOutletOptions, reverse } from "../../../../modules/application/warehouse/item-stock/outlet-return/outlet-return.service.js";
import {
    BDG_SLUG,
    GFG_SLUG,
    IOR_PREFIX,
    JKT_SLUG,
    TEST_ACTOR,
    TRASH_OUTLET_SLUG,
    balanceQty,
    cleanupOutletReturns,
    newOutletReturnFixture,
    outletReturnBody,
    receiptsOf,
    seedOutletReturn,
    type OutletReturnFixture,
} from "./outlet-return.fixture.js";

// Service tests of the outlet return receipt, create part (api.md → S7e delta and S7f; flow.md → S7e receipt retirement;
// README BR83, AC158). From S7f a new "Terima Retur Outlet" is refused whole. Reads and the reversal of an old document stay.
// Real Postgres. Each assertion reads the rows back.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: OutletReturnFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newOutletReturnFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupOutletReturns();
});

const reverseBody = () => ({ expected_version: 1, reason: "Salah input", idempotency_key: crypto.randomUUID() });

describe("outlet return create is retired (BR83, AC158, AB36)", () => {
    test("refuses a valid receipt with 409 STOCK_OUTLET_RETURN_RETIRED and writes no header, line, or balance", async () => {
        await expect(create(outletReturnBody(fixture), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_OUTLET_RETURN_RETIRED" });

        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
        expect(await prisma.itemStockOutletReturnLine.count({ where: { item: { sku: { startsWith: IOR_PREFIX } } } })).toBe(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await prisma.itemStockMovement.count({ where: { item: { sku: { startsWith: IOR_PREFIX } }, outlet_return_id: { not: null } } })).toBe(0);
    });

    test("refuses with the same 409 for a body that the old rules also refused: an unsupplied outlet and an RM line", async () => {
        await expect(create(outletReturnBody(fixture, { outlet_slug: JKT_SLUG }), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_OUTLET_RETURN_RETIRED" });
        await expect(create(outletReturnBody(fixture, { lines: [{ item_id: fixture.rmId, qty: 1 }] }), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_OUTLET_RETURN_RETIRED" });

        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
    });

    test("an old receipt of 5 RETURN with Sisa 5 still reverses, and the RETURN goes out (AC158)", async () => {
        const { document } = await seedOutletReturn(fixture, { lines: [{ item_id: fixture.fgId, qty: 5 }] });
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(5);

        const result = await reverse(document.slug, reverseBody(), TEST_ACTOR);

        expect(result.document).toMatchObject({ slug: document.slug, status: "REVERSED", version: 2 });
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
    });
});

describe("outlet return options (BR83 keeps the read)", () => {
    test("lists only the live outlets that this Warehouse supplies, in one query", async () => {
        const trash = await prisma.outlet.findUniqueOrThrow({ where: { slug: TRASH_OUTLET_SLUG } });
        await prisma.outletWarehouse.create({ data: { outlet_id: trash.id, warehouse_id: fixture.gfgId, priority: 2 } });
        await prisma.outletWarehouse.create({ data: { outlet_id: fixture.jktId, warehouse_id: fixture.otherId, priority: 1 } });

        const options = await listOutletOptions({ location_slug: GFG_SLUG });

        expect(options).toEqual([{ slug: BDG_SLUG, code: "ior-out-bdg", name: "IOR Outlet Bandung" }]);
        expect(await listOutletOptions({ location_slug: `${IOR_PREFIX}none` })).toEqual([]);
    });
});
