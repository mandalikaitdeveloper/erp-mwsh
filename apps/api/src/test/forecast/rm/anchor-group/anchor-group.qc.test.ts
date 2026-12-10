import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { loadRmPlanningSource } from "../../../../modules/application/forecast/rm/internal/rm-planning.source.shared.js";
import { cleanupQcIncoming, createArrivalWithFile, jakartaDate, seedKtContext, seedQcContext, SYSTEM_ACTOR } from "../../../qc/incoming/incoming.fixture.js";
import * as incomingService from "../../../../modules/application/qc/incoming/incoming.service.js";
import { receiveAndCount } from "../../../qc/qc-flow.fixture.js";
import { givePairUnit } from "../../../fixtures/pair-unit.js";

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

// The read period is the month of the receipt's business date, so the stock snapshot, the forecast row,
// and the read always agree, also when a run crosses a month boundary (review r3 F1, r4 F3).
const periodOf = (receivedOn: string | null | undefined, shift = 0) => {
    if (!receivedOn) throw new Error("the fixture receipt has no received_on");
    const date = new Date(`${receivedOn.slice(0, 7)}-01T00:00:00.000Z`);
    date.setUTCMonth(date.getUTCMonth() + shift);
    return { month: date.getUTCMonth() + 1, year: date.getUTCFullYear(), horizon: 2 };
};
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

/** A group whose member is the PO RM of the QC context and whose paired FG has the given forecast. */
const groupOf = async (memberRmId: string, fgId: string, multiplier: number, forecast: number, period: { month: number; year: number }) => {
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
        const { incoming } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const period = periodOf(incoming.received_on);
        // FG demand 400 ÷ multiplier → member RM need 400; covered by 100 in QC × multiplier.
        const anchor = await groupOf(memberRmId, ctx.fgIds[0]!, multiplier, 400 / multiplier, period);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], period);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(inQc);
        expect(source.get(memberRmId)!.anchor!.sheets[0]).toBe(sheets);
    });

    test("BR11: a month before the receipt does not count the lot received later", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const before = periodOf(incoming.received_on, -1);
        const anchor = await groupOf(memberRmId, ctx.fgIds[0]!, 1, 400, before);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], before);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(0);
    });

    test("BR11: a later outflow of the lot does not change the month snapshot", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { lotSlug, incoming } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const received = periodOf(incoming.received_on);
        const anchor = await groupOf(memberRmId, ctx.fgIds[0]!, 1, 400, received);
        // A handover in a later month empties the lot; the snapshot of the read month keeps 100.
        await prisma.qCLot.update({ where: { slug: lotSlug }, data: { hold_qty: 0, handed_over_qty: 100 } });

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], received);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(100);
    });

    test("BR11: member RM in QC of kind RM is not counted", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await receiveAndCount(ctx, 100);
        const memberRmId = ctx.po.rm_ids[0]!;
        const fg = await prisma.finishGood.create({ data: { code: `QCKT-FG-RM${crypto.randomUUID().slice(0, 6)}`, slug: `qckt-fg-rm${crypto.randomUUID().slice(0, 6)}`, name: "KT FG RM", status: "ACTIVE", updated_by: "agqc" } });
        await prisma.rawMaterial.update({ where: { id: memberRmId }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
        const period = periodOf(incoming.received_on);
        const anchor = await groupOf(memberRmId, fg.id, 1, 400, period);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], period);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(0);
        expect(source.get(memberRmId)!.anchor!.sheets[0]).toBe(40);
    });
});

describe("AC28: the anchor-group member cover reads Open PO without the received, uncounted quantity (BR6)", () => {
    test("AC28: Kertas Tester member with PO 100 and 60 received into a kind FG incoming, not counted, covers 100 pcs (not 160)", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        // BR12: the default destination is an RM warehouse; the Kertas Tester item goes to the FG warehouse by override.
        const { incoming: arrived } = await createArrivalWithFile(ctx, {
            qty: 60,
            destination_warehouse_slug: ctx.po.warehouse_slug,
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, destination_warehouse_slug: ctx.destination.slug }],
        });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } });
        const received = (await incomingService.receive(arrived.slug, {
            expected_version: arrived.version, expected_po_version: po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 60 }],
        }, SYSTEM_ACTOR)).incoming;
        const memberRmId = ctx.po.rm_ids[0]!;
        const period = periodOf(received.received_on);
        // Member FG demand 400 with multiplier 1: sheets = (400 − member available) ÷ 10 yield.
        // Member available = (paired FG stock 0 + Di QC 60) × 1 + open PO 40 = 100 pcs, so 30 sheets.
        const anchor = await groupOf(memberRmId, ctx.fgIds[0]!, 1, 400, period);

        const source = await loadRmPlanningSource(prisma, [anchor.id, memberRmId], period);

        expect(source.get(memberRmId)!.anchor!.inQc).toBe(60);
        expect(source.get(memberRmId)!.anchor!.sheets[0]).toBe(30);
    });
});
