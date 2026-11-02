import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { loadRmPlanningSource } from "../../../../modules/application/forecast/rm/internal/rm-planning.source.shared.js";
import { cleanupQcIncoming, jakartaPeriod, seedKtContext, seedQcContext } from "../../../qc/incoming/incoming.fixture.js";
import { receiveAndCount } from "../../../qc/qc-flow.fixture.js";

// README handover-to-fg BR11, AC7: Kertas Tester member RM still in QC counts like the FG it becomes.
const GROUP_PREFIX = "AGQC group";
const ANCHOR_PREFIX = "AGQC-A-";
const cleanup = async (): Promise<void> => {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: GROUP_PREFIX } } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: "QCKT-FG-" } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { code: { startsWith: "QCKT-FG-" } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: "QCKT-FG-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: ANCHOR_PREFIX } } });
    await cleanupQcIncoming();
};
beforeEach(cleanup);
afterEach(cleanup);

// The receipt of receiveAndCount lands in the current Jakarta month, so each test reads that month.
// Read it per call, not once at import: a run that crosses a month boundary must still match (review r3 F1).
const currentPeriod = () => {
    const month = jakartaPeriod();
    return { month: month.getUTCMonth() + 1, year: month.getUTCFullYear(), horizon: 2 };
};
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

/** A group whose member is the PO RM of the QC context and whose paired FG has the given forecast. */
const groupOf = async (memberRmId: string, fgId: string, multiplier: number, forecast: number, period = currentPeriod()) => {
    const anchor = await prisma.rawMaterial.create({ data: { barcode: `${ANCHOR_PREFIX}${crypto.randomUUID().slice(0, 6)}`, slug: `agqc-a-${crypto.randomUUID().slice(0, 8)}`, name: "AGQC anchor" } });
    await prisma.fGRecipe.upsert({ where: { fg_id: fgId }, create: { fg_id: fgId, updated_by: "agqc" }, update: {} });
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: memberRmId, quantity: new Prisma.Decimal(multiplier) } });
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
    test.each([
        { multiplier: 1, sheets: 30, inQc: 100 },
        { multiplier: 2, sheets: 20, inQc: 200 },
        { multiplier: 0.5, sheets: 35, inQc: 50 },
    ])("AC7: 100 member RM in QC of kind FG with multiplier $multiplier gives $sheets sheets", async ({ multiplier, sheets, inQc }) => {
        const ctx = await seedKtContext({ ordered: [100] });
        await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const period = currentPeriod();
        // FG demand 400 ÷ multiplier → member RM need 400; covered by 100 in QC × multiplier.
        const anchor = await groupOf(memberRmId, ctx.fgIds[0]!, multiplier, 400 / multiplier, period);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], period);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(inQc);
        expect(source.get(memberRmId)!.anchor!.sheets[0]).toBe(sheets);
    });

    test("BR11: a month before the receipt does not count the lot received later", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const anchor = await groupOf(memberRmId, ctx.fgIds[0]!, 1, 400);
        const receivedMonth = jakartaPeriod();
        const before = { month: receivedMonth.getUTCMonth() === 0 ? 12 : receivedMonth.getUTCMonth(), year: receivedMonth.getUTCMonth() === 0 ? receivedMonth.getUTCFullYear() - 1 : receivedMonth.getUTCFullYear(), horizon: 2 };

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], before);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(0);
    });

    test("BR11: a later outflow of the lot does not change the month snapshot", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { lotSlug } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const anchor = await groupOf(memberRmId, ctx.fgIds[0]!, 1, 400);
        // A handover in a later month empties the lot; the snapshot of the read month keeps 100.
        await prisma.qCLot.update({ where: { slug: lotSlug }, data: { hold_qty: 0, handed_over_qty: 100 } });
        const received = jakartaPeriod();

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], { month: received.getUTCMonth() + 1, year: received.getUTCFullYear(), horizon: 2 });

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(100);
    });

    test("BR11: member RM in QC of kind RM is not counted", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const fg = await prisma.finishGood.create({ data: { code: `QCKT-FG-RM${crypto.randomUUID().slice(0, 6)}`, slug: `qckt-fg-rm${crypto.randomUUID().slice(0, 6)}`, name: "KT FG RM", status: "ACTIVE", updated_by: "agqc" } });
        await prisma.rawMaterial.update({ where: { id: memberRmId }, data: { paired_fg_id: fg.id } });
        const period = currentPeriod();
        const anchor = await groupOf(memberRmId, fg.id, 1, 400, period);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], period);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(0);
        expect(source.get(memberRmId)!.anchor!.sheets[0]).toBe(40);
    });
});
