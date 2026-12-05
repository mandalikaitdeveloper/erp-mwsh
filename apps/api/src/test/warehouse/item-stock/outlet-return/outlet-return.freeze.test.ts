import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { create, reverse } from "../../../../modules/application/warehouse/item-stock/outlet-return/outlet-return.service.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupOpnames, createItemOpnameRow } from "../../stock-opname/fixtures.js";
import {
    GFG_SLUG,
    IOR_PREFIX,
    TEST_ACTOR,
    balanceQty,
    cleanupOutletReturns,
    newOutletReturnFixture,
    outletReturnBody,
    receiptsOf,
    type OutletReturnFixture,
} from "./outlet-return.fixture.js";

// Freeze of the outlet return receipt (README BR73, AC140 receipt part). An active ITEM opname at the Warehouse refuses the
// receipt and the receipt reversal with 409, because both change qty. A posted or cancelled opname lifts the freeze.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: OutletReturnFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    await cleanupOpnames(IOR_PREFIX);
    fixture = await newOutletReturnFixture();
});

afterEach(async () => {
    setSystemTime();
    await cleanupOpnames(IOR_PREFIX);
});

afterAll(async () => {
    await cleanupOpnames(IOR_PREFIX);
    await cleanupOutletReturns();
});

const reverseBody = () => ({ expected_version: 1, reason: "Salah input", idempotency_key: crypto.randomUUID() });

describe("outlet return: freeze at the Warehouse (AC140)", () => {
    test("an active opname refuses a receipt with 409 and writes no header or balance", async () => {
        const opname = await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(create(outletReturnBody(fixture), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await receiptsOf(GFG_SLUG)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "POSTED" } });
        expect((await create(outletReturnBody(fixture), TEST_ACTOR)).replayed).toBe(false);
    });

    test("an active opname refuses the reversal of a receipt with 409, and the receipt stays POSTED", async () => {
        const { document } = await create(outletReturnBody(fixture), TEST_ACTOR);
        await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(reverse(document.slug, reverseBody(), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(2);
        const [row] = await receiptsOf(GFG_SLUG);
        expect(row).toMatchObject({ status: "POSTED", version: 1 });
    });
});
