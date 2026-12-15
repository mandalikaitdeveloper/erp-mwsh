import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { itemBalance } from "../../fixtures/transfer.js";
import {
    arriveShipmentOf,
    cleanupCoverage,
    countLot,
    coverageOf,
    incomingOf,
    raceBehindPoLock,
    receivePhysical,
    seedCountPo,
    seedCoverageWarehouse,
    type IncomingView,
} from "./incoming.coverage.fixture.js";

// Change 2 (BR12, BR14) on a COUNT incoming: the receipt flow of production. A COUNT lot earns its supplier coverage
// at the count, so the reversal gives the whole counted quantity back and the replacement posts the new quantity.
beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

const num = (value: { toNumber: () => number }) => value.toNumber();
const overReceiptDetail = [{ path: ["count_items", 0, "over_receipt_reason"], message: "Alasan kelebihan terhadap sisa PO wajib diisi" }];

const correctionWith = (counted: IncomingView, replacement: { matches_sj: boolean; actual_qty?: number; reason?: string; over_receipt_reason?: string }) => {
    const lot = counted.items![0]!.lots[0]!;
    return {
        expected_version: counted.version,
        expected_po_version: counted.po.version,
        idempotency_key: crypto.randomUUID(),
        correction_kind: "COUNT" as const,
        source_event_slug: lot.counts.at(-1)!.slug,
        reason: "Salah hitung",
        count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, ...replacement }],
    };
};

const stateOf = async (po: Awaited<ReturnType<typeof seedCountPo>>, incomingSlug: string) => {
    const coverage = await coverageOf(po);
    const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incomingSlug } } });
    return {
        supplier_received: num(coverage.supplier_received_qty),
        open: num(coverage.open_qty),
        hold: Number(lot.hold_qty),
        counted_at: lot.counted_at,
        lot_version: lot.version,
        coverage_rows: await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: po.po_id } }),
        counts: await prisma.qCCount.count({ where: { lot_id: lot.id } }),
        corrections: await prisma.qCIncomingCorrection.count({ where: { incoming: { slug: incomingSlug } } }),
        movements: await prisma.itemStockMovement.count({ where: { item_id: po.item_ids[0]! } }),
        po_version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } })).version,
    };
};

describe("Koreksi Hitung with a replacement on a COUNT incoming (BR12)", () => {
    test("AC24: the coverage of the old count reverses and the replacement posts its quantity in one PO version step", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        const counted = await countLot(incomingSlug, { matches_sj: false, actual_qty: 580, reason: "Kurang 20" });
        const before = await stateOf(po, incomingSlug);

        const { incoming } = await incomingService.correct(incomingSlug, correctionWith(counted, { matches_sj: false, actual_qty: 590, reason: "Salah hitung" }), SYSTEM_ACTOR);

        const lot = incoming.items![0]!.lots[0]!;
        expect(lot).toMatchObject({ accepted_qty: 590, hold_qty: 590 });
        expect(lot.counted_at).not.toBeNull();
        expect(lot.counts.map((count) => [count.actual_qty, count.reversed])).toEqual([[580, true], [590, false]]);
        const after = await stateOf(po, incomingSlug);
        expect([after.supplier_received, after.open, after.hold]).toEqual([590, 410, 590]);
        expect(after.coverage_rows).toBe(before.coverage_rows + 2);
        expect(after.po_version).toBe(before.po_version + 1);
        // BR14: the counted quantity is GOOD at Q (the item ledger), in the item unit.
        const qc = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incomingSlug }, select: { qc_warehouse_id: true } });
        expect((await itemBalance(po.item_ids[0]!, qc.qc_warehouse_id, "GOOD")).qty).toBe(590);
    });

    test("AC25: a replacement that matches the SJ posts the whole SJ quantity with delta 0 against the reversed HOLD", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        const counted = await countLot(incomingSlug, { matches_sj: false, actual_qty: 580, reason: "Kurang 20" });

        const { incoming } = await incomingService.correct(incomingSlug, correctionWith(counted, { matches_sj: true }), SYSTEM_ACTOR);

        expect(incoming.items![0]!.lots[0]!.counts.at(-1)).toMatchObject({ expected_qty: 600, previous_qty: 600, actual_qty: 600, delta_qty: 0, reversed: false });
        const after = await stateOf(po, incomingSlug);
        expect([after.supplier_received, after.open, after.hold]).toEqual([600, 400, 600]);
    });

    test("AC26, AB8: a replacement above the remainder without a reason rolls back the reversal; HOLD and coverage stay", async () => {
        // PO 50: lot 1 counted 30 (remainder 20); lot 2 received 20 and counted 20. A replacement of 22 for lot 2
        // exceeds the remainder 20 and stays inside the 10% tolerance, so it needs an over-receipt reason.
        const po = await seedCountPo(50);
        const warehouse = await seedCoverageWarehouse();
        const first = await arriveShipmentOf(po, 30, warehouse);
        await receivePhysical(po, first.incomingSlug, 30);
        await countLot(first.incomingSlug, { matches_sj: true });
        const second = await arriveShipmentOf(po, 20, warehouse);
        await receivePhysical(po, second.incomingSlug, 20);
        const counted = await countLot(second.incomingSlug, { matches_sj: true });
        const before = await stateOf(po, second.incomingSlug);

        const failure = await incomingService.correct(second.incomingSlug, correctionWith(counted, { matches_sj: false, actual_qty: 22, reason: "Lebih 2" }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: overReceiptDetail });
        expect(await stateOf(po, second.incomingSlug)).toEqual(before);

        const { incoming } = await incomingService.correct(second.incomingSlug, correctionWith(counted, { matches_sj: false, actual_qty: 22, reason: "Lebih 2", over_receipt_reason: "Bonus supplier" }), SYSTEM_ACTOR);
        expect(incoming.items![0]!.lots[0]).toMatchObject({ accepted_qty: 22, hold_qty: 22 });
        const rows = await prisma.purchaseReceiptQuantityCorrection.findMany({ where: { po_id: po.po_id, over_receipt_reason: { not: null } } });
        expect(rows.map((row) => row.over_receipt_reason)).toEqual(["Bonus supplier"]);
    });

    test("AB9: the same key with another replacement quantity gets 409 IDEMPOTENCY_CONFLICT; an identical replay returns the stored result", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        const counted = await countLot(incomingSlug, { matches_sj: false, actual_qty: 580, reason: "Kurang 20" });
        const input = correctionWith(counted, { matches_sj: false, actual_qty: 590, reason: "Salah hitung" });

        const first = await incomingService.correct(incomingSlug, input, SYSTEM_ACTOR);
        const retry = await incomingService.correct(incomingSlug, input, SYSTEM_ACTOR);
        const settled = await stateOf(po, incomingSlug);

        expect([first.replayed, retry.replayed]).toEqual([false, true]);
        await expect(incomingService.correct(incomingSlug, { ...input, count_items: [{ ...input.count_items[0]!, actual_qty: 595 }] }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await stateOf(po, incomingSlug)).toEqual(settled);
        expect((await incomingOf(incomingSlug)).items![0]!.lots[0]!.counts).toHaveLength(2);
    });
});

describe("Koreksi Hitung races behind the PO lock (T07, T08, D12, D14)", () => {
    const seedCounted = async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        const counted = await countLot(incomingSlug, { matches_sj: false, actual_qty: 580, reason: "Kurang 20" });
        return { po, incomingSlug, counted };
    };

    test("two identical requests with one key in parallel: one effect, the other returns the stored result", async () => {
        const { po, incomingSlug, counted } = await seedCounted();
        const before = await stateOf(po, incomingSlug);
        const input = correctionWith(counted, { matches_sj: false, actual_qty: 590, reason: "Salah hitung" });

        const [a, b] = await raceBehindPoLock(po.po_id, () => incomingService.correct(incomingSlug, input, SYSTEM_ACTOR), () => incomingService.correct(incomingSlug, input, SYSTEM_ACTOR));

        expect(a.ok && b.ok).toBe(true);
        const replayed = [a, b].map((outcome) => outcome.ok && outcome.value.replayed);
        expect(replayed.filter(Boolean)).toHaveLength(1);
        const after = await stateOf(po, incomingSlug);
        expect([after.supplier_received, after.open, after.hold]).toEqual([590, 410, 590]);
        expect(after.counts).toBe(before.counts + 1);
        expect(after.corrections).toBe(before.corrections + 1);
        expect(after.coverage_rows).toBe(before.coverage_rows + 2);
        expect(after.movements).toBe(before.movements + 2);
        expect(after.po_version).toBe(before.po_version + 1);
    });

    test("two different requests for the same source count in parallel: one succeeds, the other is refused, state equals the single success", async () => {
        const { po, incomingSlug, counted } = await seedCounted();
        const before = await stateOf(po, incomingSlug);
        const first = correctionWith(counted, { matches_sj: false, actual_qty: 590, reason: "Salah hitung" });
        const second = correctionWith(counted, { matches_sj: false, actual_qty: 595, reason: "Salah hitung" });

        const [a, b] = await raceBehindPoLock(po.po_id, () => incomingService.correct(incomingSlug, first, SYSTEM_ACTOR), () => incomingService.correct(incomingSlug, second, SYSTEM_ACTOR));

        expect(a.ok).toBe(true);
        expect(b.ok).toBe(false);
        if (!b.ok) expect(b.error).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        const after = await stateOf(po, incomingSlug);
        expect([after.supplier_received, after.open, after.hold]).toEqual([590, 410, 590]);
        expect(after.counts).toBe(before.counts + 1);
        expect(after.corrections).toBe(before.corrections + 1);
        expect(after.coverage_rows).toBe(before.coverage_rows + 2);
        expect(after.movements).toBe(before.movements + 2);
    });
});

describe("Over-receipt reason at the field on a COUNT incoming (BR14)", () => {
    test("AC30: Holy Sweet 50, B1 counted 30, B2 counted 22 without a reason gives 422 on count_items.0.over_receipt_reason", async () => {
        const po = await seedCountPo(50);
        const warehouse = await seedCoverageWarehouse();
        const first = await arriveShipmentOf(po, 30, warehouse);
        await receivePhysical(po, first.incomingSlug, 30);
        await countLot(first.incomingSlug, { matches_sj: true });
        const second = await arriveShipmentOf(po, 20, warehouse);
        await receivePhysical(po, second.incomingSlug, 20);
        const before = await stateOf(po, second.incomingSlug);

        const failure = await countLot(second.incomingSlug, { matches_sj: false, actual_qty: 22, reason: "Lebih 2" }).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: overReceiptDetail });
        expect(await stateOf(po, second.incomingSlug)).toEqual(before);
    });
});
