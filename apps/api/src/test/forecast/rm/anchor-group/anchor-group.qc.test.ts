import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { loadRmPlanningSource } from "../../../../modules/application/forecast/rm/internal/rm-planning.source.shared.js";
import { cleanupQcIncoming, seedKtContext, seedQcContext } from "../../../qc/incoming/incoming.fixture.js";
import { RECEIPT_PREFIX } from "../../../purchase/receipt/receipt.fixtures.js";
import { createRmItem, rmItems } from "../../../purchase/purchase-item.fixture.js";
import { receiveAndCount } from "../../../qc/qc-flow.fixture.js";

// README handover-to-fg BR11, AC7: a dual-role member item still in QC counts like the FG it becomes (item master: own demand, line multiplier 1).
const GROUP_PREFIX = "AGQC group";
const ANCHOR_PREFIX = "AGQC-A-";
const cleanup = async (): Promise<void> => {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: GROUP_PREFIX } } });
    await prisma.forecast.deleteMany({ where: { fg: { item: { sku: { startsWith: RECEIPT_PREFIX } } } } });
    await rmItems.deleteMany({ where: { barcode: { startsWith: ANCHOR_PREFIX } } });
    await cleanupQcIncoming();
};
beforeEach(cleanup);
afterEach(cleanup);

// The read period is the month of the receipt's business date, so the stock snapshot, the forecast row,
// and the read always agree, also when a run crosses a month boundary (review r3 F1, r4 F3).
const periodOf = (receivedOn: string | null | undefined, shift = 0) => {
    if (!receivedOn) throw new Error("the fixture receipt has no received_on");
    const date = new Date(`${receivedOn.slice(0, 7)}-01T00:00:00.000Z`);
    date.setUTCMonth(date.getUTCMonth() + shift);
    return { month: date.getUTCMonth() + 1, year: date.getUTCFullYear(), horizon: 2 };
};
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

/** A group whose member is the PO item of the QC context (a dual-role item) and whose own FG role has the given forecast. */
const groupOf = async (memberRmId: string, forecast: number, period: { month: number; year: number }) => {
    const fgId = memberRmId;
    const anchor = await createRmItem({ barcode: `${ANCHOR_PREFIX}${crypto.randomUUID().slice(0, 6)}`, slug: `agqc-a-${crypto.randomUUID().slice(0, 8)}`, name: "AGQC anchor" });
    await prisma.forecast.create({
        data: {
            fg_id: fgId, month: period.month, year: period.year, base_forecast: new Prisma.Decimal(forecast), final_forecast: new Prisma.Decimal(forecast),
            model_used: "LINEAR_REGRESSION", status: "DRAFT", forecast_for: monthDate(period.month, period.year), generated_in: monthDate(period.month, period.year),
        },
    });
    await prisma.rmAnchorGroup.create({
        data: {
            name: `${GROUP_PREFIX} ${crypto.randomUUID().slice(0, 6)}`, anchor_unit_label: "lembar", units_per_pack: 100,
            stock_per_anchor_unit: new Prisma.Decimal(1), safety_percentage: new Prisma.Decimal(0),
            items: { create: [
                { rm_id: anchor.id, role: "ANCHOR" },
                { rm_id: memberRmId, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(10) },
            ] },
        },
    });
    return anchor;
};

describe("Kertas Tester member RM in QC (README handover-to-fg BR11)", () => {
    test("AC7: 100 member item in QC of kind FG with line multiplier 1 gives 30 sheets", async () => {
        const multiplier = 1;
        const sheets = 30;
        const inQc = 100;
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const period = periodOf(incoming.received_on);
        // FG demand 400 ÷ multiplier → member RM need 400; covered by 100 in QC × multiplier.
        const anchor = await groupOf(memberRmId, 400 / multiplier, period);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], period);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(inQc);
        expect(source.get(memberRmId)!.anchor!.sheets[0]).toBe(sheets);
    });

    test("BR11: a month before the receipt does not count the lot received later", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const before = periodOf(incoming.received_on, -1);
        const anchor = await groupOf(memberRmId, 400, before);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], before);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(0);
    });

    test("BR11: a later outflow of the lot does not change the month snapshot", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { lotSlug, incoming } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const received = periodOf(incoming.received_on);
        const anchor = await groupOf(memberRmId, 400, received);
        // A handover in a later month empties the lot; the snapshot of the read month keeps 100.
        await prisma.qCLot.update({ where: { slug: lotSlug }, data: { hold_qty: 0, handed_over_qty: 100 } });

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], received);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(100);
    });

    test("BR11: member RM in QC of kind RM is not counted", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        await prisma.finishGoodDetail.create({ data: { item_id: memberRmId } });
        const period = periodOf(incoming.received_on);
        const anchor = await groupOf(memberRmId, 400, period);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], period);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(0);
        expect(source.get(memberRmId)!.anchor!.sheets[0]).toBe(40);
    });
});
