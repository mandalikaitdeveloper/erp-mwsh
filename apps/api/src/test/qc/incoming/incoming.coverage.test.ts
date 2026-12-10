import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { cancelPurchaseOrder } from "../../../modules/application/purchase/po/po.service.js";
import { amendPurchaseOrder } from "../../../modules/application/purchase/po/amend/amend.service.js";
import { balanceOf, createInput, jakartaDate, jakartaPeriod, seedQcContext, SYSTEM_ACTOR, cleanupQcIncoming } from "./incoming.fixture.js";
import {
    arriveRaw,
    arriveShipmentOf,
    cleanupCoverage,
    countInputOf,
    countLot,
    coverageOf,
    incomingOf,
    raceBehindPoLock,
    receivePhysical,
    seedCountPo,
    seedCoverageWarehouse,
} from "./incoming.coverage.fixture.js";
import { day, seedShipment } from "../../purchase/tracking/tracking.fixture.js";
import { attachSjFile } from "../qc.fixture.js";
import { arrivalRoomQty, toItemQuantities } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";

// bun test --serial src/test/qc/incoming/incoming.coverage.test.ts
// Receipt flow T5: a COUNT incoming posts HOLD at the physical receipt and supplier coverage at the QC count
// (BR3, BR4, BR5); a LEGACY incoming keeps today's postings (BR12).
beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

const num = (value: { toNumber: () => number }) => value.toNumber();

describe("AC4: physical receipt of a COUNT incoming leaves Open", () => {
    test("receiving 600 posts HOLD 600, no supplier coverage, and an unchanged PO status", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        const awaiting = await incomingOf(incomingSlug);
        expect(awaiting.coverage_rule).toBe("COUNT");

        const received = await receivePhysical(po, incomingSlug, 600);

        const coverage = await coverageOf(po);
        expect(num(coverage.open_qty)).toBe(1000);
        expect(num(coverage.supplier_received_qty)).toBe(0);
        expect(num(coverage.hold_qty)).toBe(600);
        expect(num(coverage.uncounted_received_qty)).toBe(600);
        expect(received.po.status).toBe("ORDERED");
        expect(received.status).toBe("QUANTITY_CHECK");
        const qcWarehouse = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incomingSlug }, select: { qc_warehouse_id: true } });
        expect(await balanceOf(po.rm_ids[0]!, qcWarehouse.qc_warehouse_id, "HOLD", jakartaPeriod())).toBe(600);
    });
});

describe("AC5: the QC count lowers Open by the counted quantity", () => {
    test("counting 580 of 600 gives Diterima 580 and Open 420", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);

        const counted = await countLot(incomingSlug, { matches_sj: false, actual_qty: 580, reason: "Kurang 20 saat hitung" });

        const coverage = await coverageOf(po);
        expect(num(coverage.supplier_received_qty)).toBe(580);
        expect(num(coverage.open_qty)).toBe(420);
        expect(num(coverage.hold_qty)).toBe(580);
        expect(num(coverage.uncounted_received_qty)).toBe(0);
        expect(counted.po.status).toBe("PARTIALLY_RECEIVED");
        const correction = await prisma.purchaseReceiptQuantityCorrection.findFirstOrThrow({ where: { po_id: po.po_id } });
        expect(correction).toMatchObject({ source_kind: "COUNT" });
        expect(Number(correction.delta_qty)).toBe(580);
    });

    test("a count that matches the SJ posts the full quantity as coverage even though HOLD does not move", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);

        await countLot(incomingSlug, { matches_sj: true });

        const coverage = await coverageOf(po);
        expect([num(coverage.supplier_received_qty), num(coverage.open_qty), num(coverage.hold_qty)]).toEqual([600, 400, 600]);
    });

    test("a correction reverses the coverage of a count; the lot is then counted again with the new quantity (BR7)", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        const first = await countLot(incomingSlug, { matches_sj: false, actual_qty: 580, reason: "Kurang 20" });
        expect(num((await coverageOf(po)).supplier_received_qty)).toBe(580);

        const firstCount = first.items![0]!.lots[0]!.counts.at(-1)!;
        await incomingService.correct(incomingSlug, {
            expected_version: first.version, expected_po_version: first.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: firstCount.slug, reason: "Salah hitung",
        }, SYSTEM_ACTOR);
        const reversed = await coverageOf(po);
        expect([num(reversed.supplier_received_qty), num(reversed.open_qty), num(reversed.uncounted_received_qty)]).toEqual([0, 1000, 600]);

        const recounted = await countLot(incomingSlug, { matches_sj: false, actual_qty: 590, reason: "Hitung ulang" });
        expect(num((await coverageOf(po)).supplier_received_qty)).toBe(590);

        const lastCount = recounted.items![0]!.lots[0]!.counts.at(-1)!;
        await incomingService.correct(incomingSlug, {
            expected_version: recounted.version, expected_po_version: recounted.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: lastCount.slug, reason: "Hitung batal",
        }, SYSTEM_ACTOR);
        const after = await coverageOf(po);
        expect([num(after.supplier_received_qty), num(after.open_qty), num(after.uncounted_received_qty)]).toEqual([0, 1000, 600]);
    });

    test("a count on a counted lot gives 409 QC_LOT_ALREADY_COUNTED and the coverage stays at the first count (AC14)", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        await countLot(incomingSlug, { matches_sj: false, actual_qty: 580, reason: "Kurang 20" });

        await expect(countLot(incomingSlug, { matches_sj: false, actual_qty: 590, reason: "Hitung ulang" })).rejects.toMatchObject({ statusCode: 409, code: "QC_LOT_ALREADY_COUNTED" });

        const coverage = await coverageOf(po);
        expect([num(coverage.supplier_received_qty), num(coverage.hold_qty)]).toEqual([580, 580]);
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: po.po_id } })).toBe(1);
    });
});

describe("AC6: the arrival room subtracts received but uncounted quantities", () => {
    const seedReceivedUncounted = async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const first = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, first.incomingSlug, 600);
        return { po, warehouse, first };
    };

    test("an arrival of 500 is refused because only 400 can arrive; 400 is accepted", async () => {
        const { po, warehouse } = await seedReceivedUncounted();
        // The room comes from Open (still 1000) minus the 600 received but not counted, not from a lowered Open.
        const coverage = await coverageOf(po);
        expect([num(coverage.open_qty), num(coverage.uncounted_received_qty)]).toEqual([1000, 600]);
        const tooBig =await seedShipment(po, { reference: "SJ-02", shipped_on: day("2026-11-11"), items: [{ index: 0, qty: 500 }] });
        await expect(arriveRaw(po, tooBig.slug, warehouse, "SJ-02")).rejects.toMatchObject({ statusCode: 422, code: "ARRIVAL_ROOM_EXCEEDED" });

        const fits = await seedShipment(po, { reference: "SJ-03", shipped_on: day("2026-11-11"), items: [{ index: 0, qty: 400 }] });
        const arrived = await arriveRaw(po, fits.slug, warehouse, "SJ-03");

        expect(arrived.arrival.qc_incoming.slug).toBeTruthy();
    });

    test("after the count the room is Open again: counting 580 leaves 420", async () => {
        const { po, warehouse, first } = await seedReceivedUncounted();
        await countLot(first.incomingSlug, { matches_sj: false, actual_qty: 580, reason: "Kurang 20" });
        const big = await seedShipment(po, { reference: "SJ-04", shipped_on: day("2026-11-11"), items: [{ index: 0, qty: 421 }] });
        await expect(arriveRaw(po, big.slug, warehouse, "SJ-04")).rejects.toMatchObject({ statusCode: 422 });
        const fits = await seedShipment(po, { reference: "SJ-05", shipped_on: day("2026-11-11"), items: [{ index: 0, qty: 420 }] });

        await expect(arriveRaw(po, fits.slug, warehouse, "SJ-05")).resolves.toBeTruthy();
    });

    test("the supplier remainder cancel stops at Open minus received but uncounted goods", async () => {
        const { po } = await seedReceivedUncounted();
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.po_id }, select: { slug: true } });
        const cancel = async (qty: number) => {
            const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
            return cancelPurchaseOrder(po.po_slug, {
                expected_version: stored.version, reason: "Sisa batal",
                cancellations: [{ item_slug: item.slug, cancel_qty: qty, allocation_cancellations: [], manual_cancel_qty: qty }],
            }, SYSTEM_ACTOR, "cov5@test.local");
        };

        await expect(cancel(401)).rejects.toMatchObject({ message: expect.stringContaining("melebihi sisa") });
        await expect(cancel(400)).resolves.toBeTruthy();
    });

    test("the amend quantity floor includes received but uncounted goods", async () => {
        const { po } = await seedReceivedUncounted();
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.po_id }, select: { slug: true, unit_price: true } });

        await expect(amendPurchaseOrder(po.po_slug, {
            expected_version: stored.version, reason: "Kurangi qty", idempotency_key: crypto.randomUUID(),
            items: [{ item_slug: item.slug, ordered_qty: 599 }],
        } as never, SYSTEM_ACTOR, "cov5@test.local")).rejects.toMatchObject({ message: expect.stringContaining("Qty minimal 600.00") });
    });
});

describe("AC17: a LEGACY incoming keeps today's postings (BR12)", () => {
    test("receiving 300 drops Open by 300 at the receipt; the count posts only its delta", async () => {
        const ctx = await seedQcContext({ ordered: [1000] });
        try {
            const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 300 }] }), SYSTEM_ACTOR);
            await attachSjFile(incoming.slug);
            const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { coverage_rule: true } });
            expect(stored.coverage_rule).toBe("LEGACY");

            const received = (await incomingService.receive(incoming.slug, {
                expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
                items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 300 }],
            }, SYSTEM_ACTOR)).incoming;

            expect(received.summary.supplier_open_qty).toBe(700);
            expect(received.po.status).toBe("PARTIALLY_RECEIVED");
            const lot = received.items![0]!.lots[0]!;
            const counted = (await incomingService.recordCounts(incoming.slug, {
                expected_version: received.version, expected_po_version: received.po.version, idempotency_key: crypto.randomUUID(),
                count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 290, reason: "Kurang 10" }],
            }, SYSTEM_ACTOR)).incoming;
            expect(counted.summary.supplier_open_qty).toBe(710);
            const corrections = await prisma.purchaseReceiptQuantityCorrection.findMany({ where: { po_id: ctx.po.po_id } });
            expect(corrections.map((row) => Number(row.delta_qty))).toEqual([-10]);
        } finally {
            await cleanupQcIncoming();
        }
    });
});

describe("T07: held-lock races on the PO row", () => {
    const capacityUsed = async (poId: string) => {
        const [allocated, uncounted, received] = await Promise.all([
            prisma.qCIncomingItem.aggregate({ where: { po_id: poId, incoming: { status: "AWAITING_RECEIPT" } }, _sum: { allocated_qty: true } }),
            prisma.qCLot.aggregate({ where: { incoming: { po_id: poId }, counted_at: null }, _sum: { received_qty: true } }),
            prisma.purchaseReceiptQuantityCorrection.aggregate({ where: { po_id: poId }, _sum: { delta_qty: true } }),
        ]);
        return Number(allocated._sum.allocated_qty ?? 0) + Number(uncounted._sum.received_qty ?? 0) + Number(received._sum.delta_qty ?? 0);
    };

    test("a receive racing an arrival never passes the cap, in both orders", async () => {
        for (const receiveFirst of [true, false]) {
            await cleanupCoverage();
            const po = await seedCountPo(1000);
            const warehouse = await seedCoverageWarehouse();
            const first = await arriveShipmentOf(po, 600, warehouse);
            const second = await seedShipment(po, { reference: "SJ-RACE", shipped_on: day("2026-11-11"), items: [{ index: 0, qty: 400 }] });
            const current = await incomingOf(first.incomingSlug);
            const receive = () => incomingService.receive(first.incomingSlug, {
                expected_version: current.version, expected_po_version: current.po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
                items: [{ po_item_slug: po.po_item_slugs[0]!, received_qty: 600 }],
            }, SYSTEM_ACTOR);
            const arrive = () => arriveRaw(po, second.slug, warehouse, "SJ-RACE");

            const [a, b] = receiveFirst ? await raceBehindPoLock(po.po_id, receive, arrive) : await raceBehindPoLock(po.po_id, arrive, receive);

            // The arrival changes the PO version only through its own rows, so the receive may answer 409 when it ran second.
            const results = receiveFirst ? { receive: a, arrive: b } : { receive: b, arrive: a };
            expect(results.arrive.ok).toBe(true);
            expect(await capacityUsed(po.po_id)).toBeLessThanOrEqual(1000);
            if (!results.receive.ok) expect(results.receive.error).toMatchObject({ statusCode: 409 });
        }
    });

    test("a count racing a remainder cancel keeps Open at zero or more, in both orders", async () => {
        for (const countFirst of [true, false]) {
            await cleanupCoverage();
            const po = await seedCountPo(1000);
            const warehouse = await seedCoverageWarehouse();
            const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
            await receivePhysical(po, incomingSlug, 600);
            const current = await incomingOf(incomingSlug);
            const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.po_id }, select: { slug: true } });
            const count = () => incomingService.recordCounts(incomingSlug, countInputOf(current, { matches_sj: true }), SYSTEM_ACTOR);
            const cancel = () => cancelPurchaseOrder(po.po_slug, {
                expected_version: current.po.version, reason: "Sisa batal",
                cancellations: [{ item_slug: item.slug, cancel_qty: 400, allocation_cancellations: [], manual_cancel_qty: 400 }],
            }, SYSTEM_ACTOR, "cov5@test.local");

            const [a, b] = countFirst ? await raceBehindPoLock(po.po_id, count, cancel) : await raceBehindPoLock(po.po_id, cancel, count);

            const coverage = await coverageOf(po);
            expect(num(coverage.open_qty)).toBeGreaterThanOrEqual(0);
            const outcomes = countFirst ? [a, b] : [b, a];
            // Both carry the same expected PO version, so the second writer answers a stale-version conflict; no write is lost or doubled.
            expect(outcomes.filter((outcome) => outcome.ok).length).toBeGreaterThanOrEqual(1);
            const counted = num(coverage.supplier_received_qty);
            const cancelled = Number((await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.po_id }, select: { cancelled_qty: true } })).cancelled_qty);
            expect(counted + cancelled).toBeLessThanOrEqual(1000);
        }
    });

    test("cancelling 400 and counting 600 in either order ends with Open 0, never below", async () => {
        for (const countFirst of [true, false]) {
            await cleanupCoverage();
            const po = await seedCountPo(1000);
            const warehouse = await seedCoverageWarehouse();
            const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
            await receivePhysical(po, incomingSlug, 600);
            const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.po_id }, select: { slug: true } });
            const count = () => countLot(incomingSlug, { matches_sj: true });
            const cancel = async () => {
                const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
                return cancelPurchaseOrder(po.po_slug, {
                    expected_version: stored.version, reason: "Sisa batal",
                    cancellations: [{ item_slug: item.slug, cancel_qty: 400, allocation_cancellations: [], manual_cancel_qty: 400 }],
                }, SYSTEM_ACTOR, "cov5@test.local");
            };

            if (countFirst) { await count(); await cancel(); } else { await cancel(); await count(); }

            const coverage = await coverageOf(po);
            expect([num(coverage.open_qty), num(coverage.supplier_received_qty)]).toEqual([0, 600]);
        }
    });

    test("two counts of one lot post coverage once", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        const current = await incomingOf(incomingSlug);

        const [a, b] = await raceBehindPoLock(
            po.po_id,
            () => incomingService.recordCounts(incomingSlug, countInputOf(current, { matches_sj: false, actual_qty: 580, reason: "A" }), SYSTEM_ACTOR),
            () => incomingService.recordCounts(incomingSlug, countInputOf(current, { matches_sj: false, actual_qty: 580, reason: "B" }), SYSTEM_ACTOR),
        );

        expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
        const failure = a.ok ? b : a;
        if (!failure.ok) expect(failure.error).toMatchObject({ statusCode: 409 });
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: po.po_id } })).toBe(1);
        expect(num((await coverageOf(po)).supplier_received_qty)).toBe(580);
    });
});

describe("AC19: the Purchase, Tracking, and QC Incoming Open quantity does not change (BR7)", () => {
    test("AC19: PO-A with 60 received and not counted shows Open 100 and Dalam QC 60 in the coverage read and the arrival room", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 60, warehouse);
        await receivePhysical(po, incomingSlug, 60);

        const coverage = await coverageOf(po);
        const quantities = toItemQuantities(coverage);

        expect([quantities.open_qty, quantities.in_qc_qty]).toEqual([100, 60]);
        expect(num(coverage.open_qty)).toBe(100);
        expect(num(coverage.hold_qty)).toBe(60);
        expect(num(arrivalRoomQty(coverage))).toBe(40);
    });
});
