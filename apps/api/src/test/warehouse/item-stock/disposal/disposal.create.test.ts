import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { create } from "../../../../modules/application/warehouse/item-stock/disposal/disposal.service.js";
import { cleanupOpnames, createItemOpnameRow } from "../../stock-opname/fixtures.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import {
    CREATOR,
    GFG_SLUG,
    IPM_PREFIX,
    cleanupDisposals,
    disposalBody,
    disposalsOf,
    newDisposalFixture,
    rejectBalance,
    reserveReject,
    type DisposalFixture,
} from "./disposal.fixture.js";

// Service tests of the disposal create (README AC134, AC135, AC139, AC140, AB32; api.md → S7e delta, Endpoints and Error cases;
// flow.md → S7e, Disposal lifecycle). Real Postgres. Each assertion reads the balances and the documents back (T07).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: DisposalFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    await cleanupOpnames(IPM_PREFIX);
    fixture = await newDisposalFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupOpnames(IPM_PREFIX);
    await cleanupDisposals();
});

describe("disposal create: reservation of REJECT (AC134, BR70, BR72)", () => {
    test("creates 4 of REJECT 5: REJECT on hand stays 5, Dipesan is 4, Sisa is 1, and the document waits for approval", async () => {
        const result = await create(disposalBody(fixture), CREATOR);

        expect(result.replayed).toBe(false);
        expect(result.document).toMatchObject({ status: "WAITING_APPROVAL", version: 1, line_count: 1, total_qty: 4 });
        expect(result.document.document_number).toMatch(/^IPM-202612-\d{5}$/);
        expect(result.document.lines[0]).toMatchObject({ qty: 4, reserved_qty: 4, reject_qty: 5, reject_reserved_qty: 4 });
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
    });

    test("writes no movement: a create only reserves stock", async () => {
        const result = await create(disposalBody(fixture), CREATOR);
        const movements = await prisma.itemStockMovement.count({ where: { disposal_id: { not: null } } });

        expect(result.document.status).toBe("WAITING_APPROVAL");
        expect(movements).toBe(0);
    });
});

describe("disposal create: refusals (AC135, AC139, AC140)", () => {
    test("asks for 6 of REJECT 5: refused with STOCK_INSUFFICIENT, no document, and no reservation", async () => {
        await expect(create(disposalBody(fixture, { lines: [{ item_id: fixture.fgId, qty: 6 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await disposalsOf(GFG_SLUG)).toHaveLength(0);
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 0 });
    });

    test("with a transfer draft that reserves REJECT 3, a disposal of 3 is refused (Sisa 2) and a disposal of 2 is accepted (AC139)", async () => {
        await reserveReject(fixture.gfgId, fixture.fgId, 3);

        await expect(create(disposalBody(fixture, { lines: [{ item_id: fixture.fgId, qty: 3 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        const accepted = await create(disposalBody(fixture, { lines: [{ item_id: fixture.fgId, qty: 2 }] }), CREATOR);

        expect(accepted.document.status).toBe("WAITING_APPROVAL");
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 5 });
    });

    test("during an active opname at the Warehouse, create answers 409 STOCK_WAREHOUSE_FROZEN and reserves nothing (AC140)", async () => {
        await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(create(disposalBody(fixture), CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await disposalsOf(GFG_SLUG)).toHaveLength(0);
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 0 });
    });

    test("an RM item gives 400 STOCK_CONDITION_INVALID and no document (BR70, FG only)", async () => {
        await expect(create(disposalBody(fixture, { lines: [{ item_id: fixture.rmId, qty: 1 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });

        expect(await disposalsOf(GFG_SLUG)).toHaveLength(0);
    });

    test("a trashed FG item gives 404 STOCK_ITEM_NOT_FOUND and no document", async () => {
        await prisma.item.update({ where: { id: fixture.fgId }, data: { deleted_at: new Date() } });

        await expect(create(disposalBody(fixture), CREATOR))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });

        expect(await disposalsOf(GFG_SLUG)).toHaveLength(0);
    });
});

describe("disposal create: replay (AB32, S11)", () => {
    test("an identical retry returns the first document and reserves once", async () => {
        const body = disposalBody(fixture);
        const first = await create(body, CREATOR);
        const retry = await create(body, CREATOR);

        expect(retry.replayed).toBe(true);
        expect(retry.document.slug).toBe(first.document.slug);
        expect(await disposalsOf(GFG_SLUG)).toHaveLength(1);
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
    });

    test("the same key with another body answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const body = disposalBody(fixture);
        await create(body, CREATOR);

        await expect(create({ ...body, reason: "Alasan lain" }, CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });
});
