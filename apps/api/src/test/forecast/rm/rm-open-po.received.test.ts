import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadQcRmStock } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
import { fetchOpenPoQuantityMap } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import { arriveShipmentOf, cleanupCoverage, countLot, receivePhysical, seedCountPo, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { jakartaPeriod } from "../../qc/incoming/incoming.fixture.js";
import type { TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";

// README purchase/qc arrival-document BR6 (forecast Open PO excludes the physically received, uncounted quantity)
// and BR8 (Discontinue supply), with AC15-AC17. On staging the RM Recommendation read moved to items, so the rules are
// asserted on the units that carry them: fetchOpenPoQuantityMap (Open PO) and loadQcRmStock (Di QC).
// AC18 (monthly Open PO) is dropped: the monthly Open PO no longer exists on staging.
const cleanup = async (): Promise<void> => {
    await cleanupCoverage();
};
beforeEach(cleanup);
afterEach(cleanup);

/** The Open PO (total outstanding) and the Di QC stock of the current month for the RM of the PO. */
const readRm = async (po: TrackingPoFixture) => {
    const rmId = po.rm_ids[0]!;
    const period = jakartaPeriod();
    const openMap = await fetchOpenPoQuantityMap(prisma, [rmId]);
    const qcMap = await loadQcRmStock(prisma, [rmId], period.getUTCMonth() + 1, period.getUTCFullYear());
    return { open_po_quantity: openMap.get(rmId) ?? 0, in_qc_quantity: qcMap.get(rmId) ?? 0 };
};

describe("AC15: a received, uncounted quantity leaves the forecast Open PO (BR6)", () => {
    test("AC15: PO-A with 60 received by Terima Fisik and not counted gives Open 40, Di QC 60", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 60, warehouse);
        await receivePhysical(po, incomingSlug, 60);

        const rm = await readRm(po);

        expect(rm.open_po_quantity).toBe(40);
        expect(rm.in_qc_quantity).toBe(60);
    });
});

describe("AC16: the QC count moves the quantity from Di QC to Open PO (BR6)", () => {
    test("AC16: QC counts 58 of the 60 received, before the QC decision: Open 42, Di QC 58", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 60, warehouse);
        await receivePhysical(po, incomingSlug, 60);
        await countLot(incomingSlug, { matches_sj: false, actual_qty: 58, reason: "Kurang 2 saat hitung" });

        const rm = await readRm(po);

        expect(rm.open_po_quantity).toBe(42);
        expect(rm.in_qc_quantity).toBe(58);
    });
});

describe("AC17: an arrived shipment that is not received yet stays in Open PO (BR6)", () => {
    test("AC17: SH-01 arrived and not received gives Open 100 and Di QC 0", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        await arriveShipmentOf(po, 100, warehouse);

        const rm = await readRm(po);

        expect(rm.open_po_quantity).toBe(100);
        expect(rm.in_qc_quantity).toBe(0);
    });
});
