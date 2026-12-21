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
import { countBody, countedAs, countItem, MATCHES_SJ, NO_WEIGHT, type CountRow } from "./incoming.count-body.fixture.js";

// The surplus of a lot against the remainder of its PO item (lot-inspection BR22-BR24). These cases replace the rule of
// the arrival document that asked the reason on the excess rows of one request with several lots: a request counts one lot.
beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

const REASON_REQUIRED = {
    statusCode: 422,
    code: "VALIDATION_ERROR",
    details: [{ path: ["count_items", 0, "over_receipt_reason"], message: "Alasan jumlah melebihi sisa PO wajib diisi" }],
};

type Po = Awaited<ReturnType<typeof seedCountPo>>;

/** Receives one shipment as several batches (one lot per batch) of the single PO item. */
const receiveBatches = async (po: Po, incomingSlug: string, rows: Array<{ batch: string; qty: number }>): Promise<IncomingView> => {
    const current = await incomingOf(incomingSlug);
    return (await incomingService.receive(incomingSlug, {
        expected_version: current.version,
        expected_po_version: current.po.version,
        idempotency_key: crypto.randomUUID(),
        received_on: jakartaDate(),
        items: rows.map((row) => ({ po_item_slug: po.po_item_slugs[0]!, received_qty: row.qty, supplier_batch: row.batch })),
    }, SYSTEM_ACTOR)).incoming;
};

const countBatch = async (incomingSlug: string, batch: string, row: CountRow): Promise<IncomingView> => {
    const current = await incomingOf(incomingSlug);
    const lot = current.items![0]!.lots.find((candidate) => candidate.supplier_batch === batch)!;
    return (await incomingService.recordCounts(incomingSlug, countBody(current, [countItem(lot, { ...row, ...NO_WEIGHT })]), SYSTEM_ACTOR)).incoming;
};

const reasonsOf = async (poId: string) =>
    (await prisma.purchaseReceiptQuantityCorrection.findMany({ where: { po_id: poId, over_receipt_reason: { not: null } } })).map((row) => row.over_receipt_reason);

describe("the reason of a surplus above the PO remainder (BR24)", () => {
    const seedTwoBatches = async () => {
        const po = await seedCountPo(50);
        const { incomingSlug } = await arriveShipmentOf(po, 50, await seedCoverageWarehouse());
        await receiveBatches(po, incomingSlug, [{ batch: "B1", qty: 30 }, { batch: "B2", qty: 20 }]);
        return { po, incomingSlug };
    };

    test("B1 30 of 30 needs no reason; B2 22 of 20 on PO 50 needs one, and the reason is stored with the coverage row", async () => {
        const { po, incomingSlug } = await seedTwoBatches();
        await countBatch(incomingSlug, "B1", countedAs(30));

        await expect(countBatch(incomingSlug, "B2", countedAs(22, "Lebih 2"))).rejects.toMatchObject(REASON_REQUIRED);
        expect(await prisma.qCCount.count({ where: { lot: { incoming: { slug: incomingSlug } } } })).toBe(1);

        const incoming = await countBatch(incomingSlug, "B2", countedAs(22, "Lebih 2", "Bonus supplier"));
        expect(incoming.items![0]!.lots.map((lot) => [lot.supplier_batch, lot.accepted_qty]).sort()).toEqual([["B1", 30], ["B2", 22]]);
        expect(await reasonsOf(po.po_id)).toEqual(["Bonus supplier"]);
    });

    test("the received but not counted quantity of another lot is not a remainder", async () => {
        const { incomingSlug } = await seedTwoBatches();

        await expect(countBatch(incomingSlug, "B2", countedAs(22, "Lebih 2"))).rejects.toMatchObject(REASON_REQUIRED);
    });

    test("a shortage of another lot becomes the remainder that a surplus can use without a reason", async () => {
        const { po, incomingSlug } = await seedTwoBatches();
        await countBatch(incomingSlug, "B1", countedAs(28, "Kurang 2"));

        await countBatch(incomingSlug, "B2", countedAs(22, "Lebih 2"));

        expect((await coverageOf(po)).open_qty.toNumber()).toBe(0);
        expect(await reasonsOf(po.po_id)).toEqual([]);
    });
});

describe("a surplus is always posted (BR22)", () => {
    test("no PO remainder: the surplus posts with its reason", async () => {
        const po = await seedCountPo(100);
        const { incomingSlug } = await arriveShipmentOf(po, 100, await seedCoverageWarehouse());
        await receivePhysical(po, incomingSlug, 100);

        await countLot(incomingSlug, countedAs(105, "Lebih 5", "Bonus supplier"));

        const coverage = await coverageOf(po);
        expect([coverage.supplier_received_qty.toNumber(), coverage.open_qty.toNumber(), coverage.count_surplus_qty.toNumber()]).toEqual([105, 0, 5]);
    });

    test("more than 10% above the PO remainder: the surplus posts with its reason", async () => {
        const po = await seedCountPo(112);
        const { incomingSlug } = await arriveShipmentOf(po, 100, await seedCoverageWarehouse());
        await receivePhysical(po, incomingSlug, 100);

        // Remainder 12, surplus 30. The count is also above 110% of 100, so it needs the confirmation (BR25).
        await countLot(incomingSlug, { ...countedAs(130, "Lebih 30", "Bonus supplier"), confirm_over_tolerance: true });

        expect((await coverageOf(po)).supplier_received_qty.toNumber()).toBe(130);
        expect(await reasonsOf(po.po_id)).toEqual(["Bonus supplier"]);
    });
});

describe("Koreksi Hitung compares the new count with Jumlah diterima", () => {
    test("a replacement above the remainder needs the reason; the old difference of the lot is not counted twice", async () => {
        // PO 50: shipment A (28) counted 28. The lot of shipment B was received as 22 and counted 20, so 2 is open.
        const po = await seedCountPo(50);
        const warehouse = await seedCoverageWarehouse();
        const first = await arriveShipmentOf(po, 28, warehouse);
        const second = await arriveShipmentOf(po, 22, warehouse);
        await receivePhysical(po, first.incomingSlug, 28);
        await countLot(first.incomingSlug, MATCHES_SJ);
        await receivePhysical(po, second.incomingSlug, 22);
        const counted = await countLot(second.incomingSlug, countedAs(20, "Kurang 2"));
        const lot = counted.items![0]!.lots[0]!;
        const correct = (replacement: CountRow) => incomingService.correct(second.incomingSlug, {
            expected_version: counted.version,
            expected_po_version: counted.po.version,
            idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT",
            source_event_slug: lot.counts.at(-1)!.slug,
            reason: "Salah hitung",
            count_items: [countItem(lot, { ...replacement, ...NO_WEIGHT })],
        }, SYSTEM_ACTOR);

        await expect(correct(countedAs(23, "Lebih 1"))).rejects.toMatchObject(REASON_REQUIRED);

        const { incoming } = await correct(countedAs(23, "Lebih 1", "Bonus supplier"));
        expect(incoming.items![0]!.lots[0]).toMatchObject({ accepted_qty: 23 });
        expect(await reasonsOf(po.po_id)).toEqual(["Bonus supplier"]);
    });
});
