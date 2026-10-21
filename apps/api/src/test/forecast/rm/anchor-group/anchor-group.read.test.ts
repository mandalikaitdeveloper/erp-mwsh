import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { loadRmPlanningSource } from "../../../../modules/application/forecast/rm/internal/rm-planning.source.shared.js";

const ACTOR = "anchor-group-read@test.local";
const RM_PREFIX = "AGRD-";
const FG_PREFIX = "AGRDFG-";
const GROUP_PREFIX = "AGRD group";
const PERIOD = { month: 10, year: 2026, horizon: 2 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

async function cleanup(): Promise<void> {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: GROUP_PREFIX } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { code: { startsWith: FG_PREFIX } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

let counter = 0;
const next = () => (counter += 1);

async function createFg() {
    const n = next();
    return prisma.finishGood.create({
        data: { code: `${FG_PREFIX}${n}`, slug: `${FG_PREFIX}${n}`.toLowerCase(), name: `AGRD FG ${n}`, is_others: false, status: "ACTIVE", updated_by: ACTOR },
    });
}

async function createRm(pairedFgId?: string) {
    const n = next();
    return prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${n}`, slug: `${RM_PREFIX}${n}`.toLowerCase(), name: `AGRD RM ${n}`, is_others: false, paired_fg_id: pairedFgId ?? null },
    });
}

async function addRecipeLine(fgId: string, rmId: string, quantity: number) {
    await prisma.fGRecipe.upsert({ where: { fg_id: fgId }, create: { fg_id: fgId, updated_by: ACTOR }, update: {} });
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity: new Prisma.Decimal(quantity) } });
}

async function setForecast(fgId: string, month: number, year: number, value: number) {
    await prisma.forecast.create({
        data: {
            fg_id: fgId, month, year,
            base_forecast: new Prisma.Decimal(value),
            final_forecast: new Prisma.Decimal(value),
            model_used: "LINEAR_REGRESSION",
            status: "DRAFT",
            forecast_for: monthDate(month, year),
            generated_in: monthDate(month, year),
        },
    });
}

/** One member (paired FG with a recipe line of the member RM and of the anchor) in one group. */
async function createGroup(options: { yieldPerUnit: number; stockPerUnit?: number; anchorLine?: number }) {
    const anchor = await createRm();
    const fg = await createFg();
    const member = await createRm(fg.id);
    await addRecipeLine(fg.id, member.id, 1);
    if (options.anchorLine !== undefined) await addRecipeLine(fg.id, anchor.id, options.anchorLine);
    const group = await prisma.rmAnchorGroup.create({
        data: {
            name: `${GROUP_PREFIX} ${next()}`,
            anchor_unit_label: "lembar",
            units_per_pack: 100,
            stock_per_anchor_unit: new Prisma.Decimal(options.stockPerUnit ?? 1),
            items: {
                create: [
                    { rm_id: anchor.id, role: "ANCHOR" },
                    { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(options.yieldPerUnit) },
                ],
            },
        },
    });
    return { anchor, member, fg, group };
}

const values = (entry: { monthly: Prisma.Decimal[] } | undefined) => entry?.monthly.map((value) => value.toNumber());

describe("loadRmPlanningSource with an anchor group", () => {
    test("AC2: the member need is the FG forecast minus FG stock and the anchor need is sheets", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 256 });
        await setForecast(fg.id, 10, 2026, 562_500);
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "AGRD-LOC", period_month: monthDate(10, 2026), qty: 62_500 } });

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(values(source.get(member.id))).toEqual([500_000, 0]);
        expect(values(source.get(anchor.id))).toEqual([1953.13, 0]);
    });

    test("AC1: stock-unit conversion applies to the sheets", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 256, stockPerUnit: 0.357142857 });
        await setForecast(fg.id, 10, 2026, 562_500);

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(values(source.get(anchor.id))![0]).toBe(784.74);
        expect(source.get(anchor.id)!.anchor).toMatchObject({ role: "ANCHOR", sheets: [2197.27, 0] });
    });

    test("AC3: member FG stock above the demand gives no member and no anchor need", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 256 });
        await setForecast(fg.id, 10, 2026, 1000);
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "AGRD-LOC", period_month: monthDate(10, 2026), qty: 5000 } });

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(values(source.get(member.id))).toEqual([0, 0]);
        expect(values(source.get(anchor.id))).toEqual([0, 0]);
        expect(source.get(anchor.id)!.safety.toNumber()).toBe(0);
    });

    test("BR8: member RM stock covers the member need first, so the anchor need is lower", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250 });
        await setForecast(fg.id, 10, 2026, 500);
        await prisma.rMStock.create({ data: { rm_id: member.id, location_id: "AGRD-LOC", period_month: monthDate(10, 2026), qty: 250 } });

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(values(source.get(member.id))).toEqual([500, 0]);
        expect(values(source.get(anchor.id))).toEqual([1, 0]);
    });

    test("AC7: a member override changes the anchor need and an anchor override changes no member row", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250 });
        await setForecast(fg.id, 10, 2026, 500);

        const before = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);
        expect(values(before.get(anchor.id))![0]).toBe(2);

        await prisma.rMNeedOverride.create({ data: { rm_id: member.id, month: 10, year: 2026, quantity: new Prisma.Decimal(1000), created_by: ACTOR } });
        const memberOverridden = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);
        expect(values(memberOverridden.get(anchor.id))![0]).toBe(4);

        await prisma.rMNeedOverride.deleteMany({ where: { rm_id: member.id } });
        await prisma.rMNeedOverride.create({ data: { rm_id: anchor.id, month: 10, year: 2026, quantity: new Prisma.Decimal(99), created_by: ACTOR } });
        const anchorOverridden = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);
        expect(values(anchorOverridden.get(member.id))).toEqual(values(before.get(member.id)));
        expect(values(anchorOverridden.get(anchor.id))).toEqual(values(before.get(anchor.id)));
    });

    test("BR9: the recipe anchor line of a member FG is not counted, non-member FG need is added", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, anchorLine: 1 });
        await setForecast(fg.id, 10, 2026, 500);
        const other = await createFg();
        await addRecipeLine(other.id, anchor.id, 2);
        await setForecast(other.id, 10, 2026, 100);

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        // non-member FG 100 × 2 = 200, plus member sheets 500 / 250 = 2; the member FG anchor line (500 × 1) is skipped.
        expect(values(source.get(anchor.id))).toEqual([202, 0]);
    });

    test("an anchor-only read equals the whole-group read", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, stockPerUnit: 0.5 });
        await setForecast(fg.id, 10, 2026, 1234);

        const whole = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);
        const anchorOnly = await loadRmPlanningSource(prisma, [anchor.id], PERIOD);

        expect(values(anchorOnly.get(anchor.id))).toEqual(values(whole.get(anchor.id)));
        expect(anchorOnly.get(anchor.id)!.safety.toNumber()).toBe(whole.get(anchor.id)!.safety.toNumber());
        expect(anchorOnly.has(member.id)).toBe(false);
    });

    test("AC5a: a group whose member recipe lost the paired RM line is inactive and follows the plain recipe path", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, anchorLine: 3 });
        await setForecast(fg.id, 10, 2026, 500);
        await prisma.fGRecipeItem.deleteMany({ where: { rm_id: member.id } });

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(values(source.get(anchor.id))).toEqual([1500, 0]);
        expect(source.get(anchor.id)!.anchor).toBeUndefined();
    });

    test("BR13: a config edit changes the next read", async () => {
        const { anchor, member, fg, group } = await createGroup({ yieldPerUnit: 250 });
        await setForecast(fg.id, 10, 2026, 500);
        expect(values((await loadRmPlanningSource(prisma, [anchor.id], PERIOD)).get(anchor.id))![0]).toBe(2);

        await prisma.rmAnchorGroupItem.update({ where: { rm_id: member.id }, data: { yield_per_anchor_unit: new Prisma.Decimal(100) } });
        await prisma.rmAnchorGroup.update({ where: { id: group.id }, data: { stock_per_anchor_unit: new Prisma.Decimal(2) } });

        expect(values((await loadRmPlanningSource(prisma, [anchor.id], PERIOD)).get(anchor.id))![0]).toBe(10);
    });

    test("BR13: a config edit leaves persisted overrides and Work Order rows unchanged", async () => {
        const { anchor, member, fg, group } = await createGroup({ yieldPerUnit: 250 });
        await setForecast(fg.id, 10, 2026, 500);
        await prisma.rMNeedOverride.createMany({ data: [
            { rm_id: member.id, month: 10, year: 2026, quantity: new Prisma.Decimal(1000), created_by: ACTOR },
            { rm_id: anchor.id, month: 10, year: 2026, quantity: new Prisma.Decimal(99), created_by: ACTOR },
        ] });
        await prisma.rMWorkOrder.create({
            data: { rm_id: anchor.id, month: 10, year: 2026, quantity: new Prisma.Decimal(1250), status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
        });
        const snapshot = async () => ({
            overrides: await prisma.rMNeedOverride.findMany({ where: { rm_id: { in: [anchor.id, member.id] } }, orderBy: { rm_id: "asc" } }),
            workOrders: await prisma.rMWorkOrder.findMany({ where: { rm_id: { in: [anchor.id, member.id] } }, orderBy: { rm_id: "asc" } }),
        });
        const before = await snapshot();

        await prisma.rmAnchorGroupItem.update({ where: { rm_id: member.id }, data: { yield_per_anchor_unit: new Prisma.Decimal(100) } });
        await prisma.rmAnchorGroup.update({ where: { id: group.id }, data: { stock_per_anchor_unit: new Prisma.Decimal(2) } });
        await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        const after = await snapshot();
        expect(after).toEqual(before);
        expect(after.overrides.map((row) => row.quantity.toNumber()).sort((a, b) => a - b)).toEqual([99, 1000]);
        expect(after.workOrders.map((row) => [row.quantity.toNumber(), row.status])).toEqual([[1250, "APPROVED"]]);
    });

    test("C4: coverage months above the BOM magnitude answer 400 and name the group", async () => {
        const { anchor, member, fg, group } = await createGroup({ yieldPerUnit: 1, stockPerUnit: 0.000000001 });
        await setForecast(fg.id, 10, 2026, 1);
        await prisma.rMStock.create({ data: { rm_id: anchor.id, location_id: "AGRD-LOC", period_month: monthDate(10, 2026), qty: 1_000_000_000 } });

        await expect(loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD)).rejects.toMatchObject({
            statusCode: 400,
            message: expect.stringContaining(group.name),
        });
    });

    test("C4: the paired FG stock equivalent above the BOM magnitude answers 400", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 0.000001 });
        await setForecast(fg.id, 10, 2026, 0);
        await prisma.fGRecipeItem.updateMany({ where: { fg_id: fg.id, rm_id: member.id }, data: { quantity: new Prisma.Decimal(10) } });
        // 1e9 stock × 10 ÷ 0.000001 = 1e16, above the 9e15 BOM limit.
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "AGRD-LOC", period_month: monthDate(10, 2026), qty: 1_000_000_000 } });

        await expect(loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("C4: the anchor need after adding the non-member need answers 400 above the BOM magnitude", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250 });
        await setForecast(fg.id, 10, 2026, 500);
        // Each non-member line stays under the BOM limit (5e15); their sum with the anchor need does not.
        for (let index = 0; index < 2; index += 1) {
            const other = await createFg();
            await addRecipeLine(other.id, anchor.id, 5_000_000);
            await setForecast(other.id, 10, 2026, 1_000_000_000);
        }

        await expect(loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("C4: a member need above the BOM magnitude answers 400 even when the sheets fit", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 1_000_000 });
        await setForecast(fg.id, 10, 2026, 10_000_000_000);
        await prisma.fGRecipeItem.updateMany({ where: { fg_id: fg.id, rm_id: member.id }, data: { quantity: new Prisma.Decimal(1_000_000) } });

        await expect(loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("an RM outside a group keeps the plain recipe path", async () => {
        const rm = await createRm();
        const fg = await createFg();
        await addRecipeLine(fg.id, rm.id, 2);
        await setForecast(fg.id, 10, 2026, 100);

        const source = await loadRmPlanningSource(prisma, [rm.id], PERIOD);

        expect(values(source.get(rm.id))).toEqual([200, 0]);
        expect(source.get(rm.id)!.anchor).toBeUndefined();
    });
});
