import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { lockIncoming, lockIncomingLots, updatePurchaseOrderCoverage } from "../../../modules/application/qc/incoming/internal/incoming-lock.shared.js";
import { cleanupRealQcLots, seedRealQcLot } from "../internal/qc-lot.fixture.js";

// T6a: the Incoming locks of #995 on the item lots and the BR15 names, with the coverage step from `lib/purchase-coverage` (R2).
beforeEach(cleanupRealQcLots);
afterEach(cleanupRealQcLots);
afterAll(cleanupRealQcLots);

describe("incoming-lock on items (T6a)", () => {
    test("lockIncoming returns the delivery note number and date of the Incoming", async () => {
        const lot = await seedRealQcLot({ qty: 10 });
        const row = await prisma.$transaction((tx) => lockIncoming(tx, lot.incoming_id));
        expect(row).toMatchObject({ id: lot.incoming_id, qc_warehouse_id: lot.qc_warehouse_id, coverage_rule: "COUNT" });
        expect(row.delivery_note_number).toMatch(/^SJ-/);
        expect(row.delivery_note_date).toBeInstanceOf(Date);
        expect(row).not.toHaveProperty("sj_number");
    });

    test("lockIncomingLots returns the item lots by slug and checks the expected version", async () => {
        const lot = await seedRealQcLot({ qty: 10 });
        const locked = await prisma.$transaction((tx) => lockIncomingLots(tx, lot.incoming_id, [{ lot_slug: lot.lot_slug, expected_lot_version: 1 }]));
        expect(locked.get(lot.lot_slug)).toMatchObject({ id: lot.lot_id, item_id: lot.item_id, item_type: "RM" });
        await expect(prisma.$transaction((tx) => lockIncomingLots(tx, lot.incoming_id, [{ lot_slug: lot.lot_slug, expected_lot_version: 99 }]))).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    });

    test("lockIncomingLots refuses a lot that is not on the Incoming", async () => {
        const [a, b] = [await seedRealQcLot({ qty: 10 }), await seedRealQcLot({ qty: 10 })];
        await expect(prisma.$transaction((tx) => lockIncomingLots(tx, a.incoming_id, [{ lot_slug: b.lot_slug, expected_lot_version: 1 }]))).rejects.toMatchObject({ statusCode: 404 });
    });

    test("updatePurchaseOrderCoverage steps the PO version under the expected version", async () => {
        const lot = await seedRealQcLot({ qty: 10 });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: lot.po.po_id }, select: { version: true } });
        await prisma.$transaction((tx) => updatePurchaseOrderCoverage(tx, lot.po.po_id, po.version, "qc-lock-test@test.local"));
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: lot.po.po_id }, select: { version: true } })).version).toBe(po.version + 1);
        await expect(prisma.$transaction((tx) => updatePurchaseOrderCoverage(tx, lot.po.po_id, po.version, "qc-lock-test@test.local"))).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    });
});
