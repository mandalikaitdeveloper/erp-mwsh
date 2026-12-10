import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadQcRmStock } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
import { fetchOpenPoQuantityMap } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedDirectScenario, receiveRequest, type Scenario } from "../../qc/incoming/incoming.direct.fixture.js";
import { cleanupQcIncoming, jakartaPeriod, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";

// README qc arrival-document BR21 (forecast: a DIRECT incoming counts as stock of its destination, not Open PO and not
// "Di QC"), BR6 (the uncounted subtraction stays for old-flow incomings only), with AC38.
// Scenario of AC33 (directs): RM-1 ordered 100 kg, 60 kg received DIRECT into Gudang RM A. Other GOOD stock of RM-1
// in Gudang RM B is 50 kg. The RM need of the month is 200 kg (safety 200 kg in the Recommendation formula of AC38).
const ACTOR = "rm-open-po.direct@test.local";
const OTHER_STOCK = 50;
const RECEIVED = 60;

const cleanup = async (): Promise<void> => {
    await prisma.rMStock.deleteMany({ where: { updated_by: ACTOR } });
    await cleanupQcIncoming();
};
beforeEach(cleanup);
afterEach(cleanup);

/** Receives the 60 kg of RM-1 DIRECT and adds the other 50 kg of GOOD stock in Gudang RM B. */
const seedDirectRm = async (): Promise<{ s: Scenario; rmId: string; month: number; year: number }> => {
    const s = await seedDirectScenario();
    await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: RECEIVED }]), SYSTEM_ACTOR);
    const period = jakartaPeriod();
    const rmId = s.po.rm_ids[0]!;
    await prisma.rMStock.create({
        data: { rm_id: rmId, location_id: s.gudangRmB.id, stock_condition: "GOOD", period_month: period, qty: OTHER_STOCK, updated_by: ACTOR },
    });
    return { s, rmId, month: period.getUTCMonth() + 1, year: period.getUTCFullYear() };
};

/** The RM stock of the read month, the destination stock and the Di QC stock are read from the stock rows. */
const goodStockOf = async (rmId: string, locationId: string): Promise<number> => {
    const rows = await prisma.rMStock.findMany({ where: { rm_id: rmId, location_id: locationId, stock_condition: "GOOD" }, select: { qty: true } });
    return rows.reduce((total, row) => total + Number(row.qty), 0);
};

describe("AC38: a DIRECT receipt counts as stock of its destination, not Open PO and not Di QC (BR21)", () => {
    test("AC38: RM-1 with 60 kg DIRECT at Gudang RM A gives stock +60 at the destination, Open PO 40, and Di QC 0", async () => {
        const { s, rmId, month, year } = await seedDirectRm();

        const open = await fetchOpenPoQuantityMap(prisma, [rmId]);
        const inQc = await loadQcRmStock(prisma, [rmId], month, year);

        expect(await goodStockOf(rmId, s.gudangRmA.id)).toBe(RECEIVED);
        expect(open.get(rmId)).toBe(40);
        expect(inQc.get(rmId) ?? 0).toBe(0);
    });

    test("AC38 (BR6 guard): the DIRECT receipt is not subtracted from Open PO, so Open PO is 40 and not 40 − 60", async () => {
        const { rmId } = await seedDirectRm();

        const open = await fetchOpenPoQuantityMap(prisma, [rmId]);

        expect(open.get(rmId)).toBe(40);
        expect(open.get(rmId)).not.toBe(40 - RECEIVED);
    });
});
