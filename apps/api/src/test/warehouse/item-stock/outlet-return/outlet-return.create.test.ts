import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { create, listOutletOptions } from "../../../../modules/application/warehouse/item-stock/outlet-return/outlet-return.service.js";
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
    type OutletReturnFixture,
} from "./outlet-return.fixture.js";

// Service tests of the outlet return receipt, create part (api.md → S7e delta; flow.md → Outlet return receipt (create);
// README BR69, AC132, AC133, AC140 receipt part). Real Postgres. Each assertion reads the rows back.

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

describe("outlet return create: RETURN in per line (AC132)", () => {
    test("posts RETURN +qty per line, keeps GOOD, and answers the document with before and after", async () => {
        const fgStocksBefore = await prisma.fGStock.count({ where: { location_id: fixture.bdgId } });

        const result = await create(outletReturnBody(fixture), TEST_ACTOR);

        expect(result.replayed).toBe(false);
        expect(result.document.status).toBe("POSTED");
        expect(result.document.version).toBe(1);
        expect(result.document.document_number).toMatch(/^IRO-202612-\d+$/);
        expect(result.document.location.slug).toBe(GFG_SLUG);
        expect(result.document.outlet.slug).toBe(BDG_SLUG);
        expect(result.document.line_count).toBe(2);
        expect(result.document.total_qty).toBe(3);
        const lineOfA = result.document.lines.find((line) => line.item.id === fixture.fgId);
        expect(lineOfA).toMatchObject({ qty: 2, return_before: 0, return_after: 2 });
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(2);
        expect(await balanceQty(fixture.fgTwoId, GFG_SLUG, "RETURN")).toBe(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgTwoId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await prisma.fGStock.count({ where: { location_id: fixture.bdgId } })).toBe(fgStocksBefore);
    });

    test("writes one header and two lines, and the lines keep the item, the quantity, and the outlet's document date", async () => {
        const result = await create(outletReturnBody(fixture), TEST_ACTOR);

        const [header] = await receiptsOf(GFG_SLUG);
        const lines = await prisma.itemStockOutletReturnLine.findMany({ where: { outlet_return_id: header!.id }, orderBy: { item_id: "asc" } });
        expect(header!.slug).toBe(result.document.slug);
        expect(header!.occurred_on.toISOString().slice(0, 10)).toBe("2026-12-01");
        expect(header!.created_by).toBe(TEST_ACTOR.email);
        expect(lines.map((line) => Number(line.qty)).sort()).toEqual([1, 2]);
    });

    test("refuses an RM item line, and the header and balances stay unchanged (AC133)", async () => {
        const body = outletReturnBody(fixture, { lines: [{ item_id: fixture.rmId, qty: 1 }] });

        await expect(create(body, TEST_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });

        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
    });

    test("answers 404 for a line with an item that does not exist", async () => {
        const body = outletReturnBody(fixture, { lines: [{ item_id: randomUUID(), qty: 1 }] });

        await expect(create(body, TEST_ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
    });
});

describe("outlet return create: the outlet must be supplied (AC133)", () => {
    test("refuses an outlet that the Warehouse does not supply, and posts nothing", async () => {
        const body = outletReturnBody(fixture, { outlet_slug: JKT_SLUG });

        await expect(create(body, TEST_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_OUTLET_NOT_SUPPLIED" });

        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
    });

    test("refuses a trashed outlet even when the Warehouse supplied it", async () => {
        const trash = await prisma.outlet.findUniqueOrThrow({ where: { slug: TRASH_OUTLET_SLUG } });
        await prisma.outletWarehouse.create({ data: { outlet_id: trash.id, warehouse_id: fixture.gfgId, priority: 2 } });

        await expect(create(outletReturnBody(fixture, { outlet_slug: TRASH_OUTLET_SLUG }), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_OUTLET_NOT_SUPPLIED" });
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
    });

    test("lists only the live outlets that this Warehouse supplies, in one query (AC132)", async () => {
        const trash = await prisma.outlet.findUniqueOrThrow({ where: { slug: TRASH_OUTLET_SLUG } });
        await prisma.outletWarehouse.create({ data: { outlet_id: trash.id, warehouse_id: fixture.gfgId, priority: 2 } });
        await prisma.outletWarehouse.create({ data: { outlet_id: fixture.jktId, warehouse_id: fixture.otherId, priority: 1 } });

        const options = await listOutletOptions({ location_slug: GFG_SLUG });

        expect(options).toEqual([{ slug: BDG_SLUG, code: "ior-out-bdg", name: "IOR Outlet Bandung" }]);
        expect(await listOutletOptions({ location_slug: `${IOR_PREFIX}none` })).toEqual([]);
    });
});

describe("outlet return create: replay (S11, AB32)", () => {
    test("an identical retry answers the first receipt and posts nothing more", async () => {
        const body = outletReturnBody(fixture);
        const first = await create(body, TEST_ACTOR);

        const second = await create(body, TEST_ACTOR);

        expect(second.replayed).toBe(true);
        expect(second.document.slug).toBe(first.document.slug);
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(2);
    });

    test("the same key with another body answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const body = outletReturnBody(fixture);
        await create(body, TEST_ACTOR);

        await expect(create({ ...body, reason: "Alasan lain" }, TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(1);
    });
});
