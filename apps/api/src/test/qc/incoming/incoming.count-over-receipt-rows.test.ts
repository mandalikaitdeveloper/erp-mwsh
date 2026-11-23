import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    arriveShipmentOf,
    cleanupCoverage,
    countLot,
    coverageOf,
    incomingOf,
    receivePhysical,
    seedCountPo,
    seedCoverageWarehouse,
    type IncomingView,
} from "./incoming.coverage.fixture.js";

// BR16 (QA Q5): the over-receipt reason is required only on the excess rows of a PO item in the request,
// or on the last row of that item when no row is in excess. The 422 names only those rows.
beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

const MESSAGE = "Alasan kelebihan terhadap sisa PO wajib diisi";
const detailAt = (...rows: number[]) => rows.map((row) => ({ path: ["count_items", row, "over_receipt_reason"], message: MESSAGE }));

type Po = Awaited<ReturnType<typeof seedCountPo>>;
type BatchRow = { batch: string; qty: number; over_receipt_reason?: string };
type CountRow = { matches_sj: boolean; actual_qty?: number; reason?: string; over_receipt_reason?: string };

/** Receives one shipment as several batches (one lot per batch) of the single PO item. */
const receiveBatches = async (po: Po, incomingSlug: string, rows: BatchRow[]): Promise<IncomingView> => {
    const current = await incomingOf(incomingSlug);
    return (await incomingService.receive(incomingSlug, {
        expected_version: current.version,
        expected_po_version: current.po.version,
        idempotency_key: crypto.randomUUID(),
        received_on: jakartaDate(),
        items: rows.map((row) => ({
            po_item_slug: po.po_item_slugs[0]!,
            received_qty: row.qty,
            supplier_batch: row.batch,
            ...(row.over_receipt_reason !== undefined && { over_receipt_reason: row.over_receipt_reason }),
        })),
    }, SYSTEM_ACTOR)).incoming;
};

/** A count request over the lots of the Incoming, in the order of `rows`, keyed by supplier batch. */
const countBatches = async (incomingSlug: string, rows: Array<CountRow & { batch: string }>) => {
    const current = await incomingOf(incomingSlug);
    const lots = current.items![0]!.lots;
    return incomingService.recordCounts(incomingSlug, {
        expected_version: current.version,
        expected_po_version: current.po.version,
        idempotency_key: crypto.randomUUID(),
        count_items: rows.map(({ batch, ...row }) => {
            const lot = lots.find((candidate) => candidate.supplier_batch === batch)!;
            return { lot_slug: lot.slug, expected_lot_version: lot.version, ...row };
        }),
    }, SYSTEM_ACTOR);
};

const reasonsOf = async (poId: string) =>
    (await prisma.purchaseReceiptQuantityCorrection.findMany({ where: { po_id: poId, over_receipt_reason: { not: null } } })).map((row) => row.over_receipt_reason);

describe("BR16: the reason sits on the excess rows of the item", () => {
    test("AC32: B1 Sesuai Diterima 30 and B2 Lebih 2 make 52 of PO 50; the 422 names only B2, and the reason on B2 alone posts", async () => {
        const po = await seedCountPo(50);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 50, warehouse);
        await receiveBatches(po, incomingSlug, [{ batch: "B1", qty: 30 }, { batch: "B2", qty: 20 }]);
        const rows = [
            { batch: "B1", matches_sj: false, actual_qty: 30 },
            { batch: "B2", matches_sj: false, actual_qty: 22, reason: "Lebih 2" },
        ];

        const failure = await countBatches(incomingSlug, rows).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: detailAt(1) });
        expect(await prisma.qCCount.count({ where: { lot: { incoming: { slug: incomingSlug } } } })).toBe(0);

        const { incoming } = await countBatches(incomingSlug, [rows[0]!, { ...rows[1]!, over_receipt_reason: "Bonus supplier" }]);

        expect(incoming.items![0]!.lots.map((lot) => [lot.supplier_batch, lot.accepted_qty]).sort()).toEqual([["B1", 30], ["B2", 22]]);
        expect(await reasonsOf(po.po_id)).toEqual(["Bonus supplier"]);
    });

    test("a single-lot Sesuai SJ above the remainder: its own row is the excess row", async () => {
        // PO 50: SJ 18 arrives first. Shipment A (SJ 30) counts 33 with its reason, so 17 stays open.
        // The SJ 18 lot was received as 16; Sesuai SJ counts 18, above the remainder 17 and above its 16.
        const po = await seedCountPo(50);
        const warehouse = await seedCoverageWarehouse();
        const second = await arriveShipmentOf(po, 18, warehouse);
        const first = await arriveShipmentOf(po, 30, warehouse);
        await receiveBatches(po, first.incomingSlug, [{ batch: "A", qty: 30 }]);
        await countBatches(first.incomingSlug, [{ batch: "A", matches_sj: false, actual_qty: 33, reason: "Lebih 3", over_receipt_reason: "Bonus A" }]);
        await receiveBatches(po, second.incomingSlug, [{ batch: "B", qty: 16 }]);

        const failure = await countBatches(second.incomingSlug, [{ batch: "B", matches_sj: true }]).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: detailAt(0) });
        const { incoming } = await countBatches(second.incomingSlug, [{ batch: "B", matches_sj: true, over_receipt_reason: "Bonus B" }]);
        expect(incoming.items![0]!.lots[0]!.accepted_qty).toBe(18);
    });

    test("an item with no excess row above the remainder: the reason sits on the last row of the item", async () => {
        // PO 100: SJ 50 arrives first. Shipment A (SJ 50) counts 54, so 46 stays open. Shipment B received 25 + 25 and
        // counts 25 + 25 = 50: above 46, inside the 10% tolerance, and no row counts above its lot quantity.
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const second = await arriveShipmentOf(po, 50, warehouse);
        const first = await arriveShipmentOf(po, 50, warehouse);
        await receiveBatches(po, first.incomingSlug, [{ batch: "A", qty: 50 }]);
        await countBatches(first.incomingSlug, [{ batch: "A", matches_sj: false, actual_qty: 54, reason: "Lebih 4", over_receipt_reason: "Bonus A" }]);
        await receiveBatches(po, second.incomingSlug, [
            { batch: "B1", qty: 25, over_receipt_reason: "Sisa PO terlampaui" },
            { batch: "B2", qty: 25, over_receipt_reason: "Sisa PO terlampaui" },
        ]);
        const rows = [{ batch: "B1", matches_sj: false, actual_qty: 25 }, { batch: "B2", matches_sj: false, actual_qty: 25 }];

        const failure = await countBatches(second.incomingSlug, rows).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: detailAt(1) });

        await countBatches(second.incomingSlug, [rows[0]!, { ...rows[1]!, over_receipt_reason: "Bonus B" }]);

        expect(await reasonsOf(po.po_id)).toContain("Bonus B");
        expect((await coverageOf(po)).supplier_received_qty.toNumber()).toBe(104);
    });
});

describe("BR16: the fallback row has a positive coverage change", () => {
    test("the last row of the request has a zero coverage change: the detail names the last row with a positive change", async () => {
        // PO 100: SJ 50 arrives first. Shipment A (SJ 50) counts 55, so 45 stays open. Shipment B received 24 + 24 + 1 and
        // counts 24 + 24 + 0 = 48 (above 45, inside 10%). No row is in excess; row 2 changes the coverage by zero.
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const second = await arriveShipmentOf(po, 50, warehouse);
        const first = await arriveShipmentOf(po, 50, warehouse);
        await receiveBatches(po, first.incomingSlug, [{ batch: "A", qty: 50 }]);
        await countBatches(first.incomingSlug, [{ batch: "A", matches_sj: false, actual_qty: 55, reason: "Lebih 5", over_receipt_reason: "Bonus A" }]);
        await receiveBatches(po, second.incomingSlug, [
            { batch: "B1", qty: 24, over_receipt_reason: "Sisa PO terlampaui" },
            { batch: "B2", qty: 24, over_receipt_reason: "Sisa PO terlampaui" },
            { batch: "B3", qty: 1, over_receipt_reason: "Sisa PO terlampaui" },
        ]);
        const rows = [
            { batch: "B1", matches_sj: false, actual_qty: 24 },
            { batch: "B2", matches_sj: false, actual_qty: 24 },
            { batch: "B3", matches_sj: false, actual_qty: 0, reason: "Hilang" },
        ];

        const failure = await countBatches(second.incomingSlug, rows).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: detailAt(1) });

        await countBatches(second.incomingSlug, [rows[0]!, { ...rows[1]!, over_receipt_reason: "Bonus B" }, rows[2]!]);

        expect(await reasonsOf(po.po_id)).toContain("Bonus B");
    });
});

describe("BR16: Koreksi Hitung uses previous_qty", () => {
    const correct = async (incomingSlug: string, counted: IncomingView, replacement: CountRow) => {
        const lot = counted.items![0]!.lots[0]!;
        return incomingService.correct(incomingSlug, {
            expected_version: counted.version,
            expected_po_version: counted.po.version,
            idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT" as const,
            source_event_slug: lot.counts.at(-1)!.slug,
            reason: "Salah hitung",
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, ...replacement }],
        }, SYSTEM_ACTOR);
    };

    test("a replacement above the previous_qty of the source count is the excess row and needs the reason", async () => {
        // PO 50: SJ 22 arrives first; shipment A (SJ 28) counts 28, so 22 stays open. The SJ 22 lot was received as 22
        // and counted 20 (previous_qty 22). The replacement 23 is above 22 and above the remainder 22.
        const po = await seedCountPo(50);
        const warehouse = await seedCoverageWarehouse();
        const second = await arriveShipmentOf(po, 22, warehouse);
        const first = await arriveShipmentOf(po, 28, warehouse);
        await receivePhysical(po, first.incomingSlug, 28);
        await countLot(first.incomingSlug, { matches_sj: true });
        await receivePhysical(po, second.incomingSlug, 22);
        const counted = await countLot(second.incomingSlug, { matches_sj: false, actual_qty: 20, reason: "Kurang 2" });
        const replacement = { matches_sj: false, actual_qty: 23, reason: "Lebih 1" };

        const failure = await correct(second.incomingSlug, counted, replacement).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: detailAt(0) });
        const { incoming } = await correct(second.incomingSlug, counted, { ...replacement, over_receipt_reason: "Bonus supplier" });
        expect(incoming.items![0]!.lots[0]).toMatchObject({ accepted_qty: 23 });
        expect(await reasonsOf(po.po_id)).toEqual(["Bonus supplier"]);
    });
});
