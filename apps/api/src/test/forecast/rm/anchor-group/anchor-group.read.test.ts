import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { loadRmPlanningSource } from "../../../../modules/application/forecast/rm/internal/rm-planning.anchor-source.legacy.shared.js";
import { preview } from "../../../../modules/application/forecast/rm/anchor-group/anchor-group.service.js";
import * as rmService from "../../../../modules/application/inventory/rm/rm.service.js";
import { givePairUnit } from "../../../fixtures/pair-unit.js";

const ACTOR = "anchor-group-read@test.local";
const RM_PREFIX = "AGRD-";
const FG_PREFIX = "AGRDFG-";
const CH_PREFIX = "AGRDCH-";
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
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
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
        data: { barcode: `${RM_PREFIX}${n}`, slug: `${RM_PREFIX}${n}`.toLowerCase(), name: `AGRD RM ${n}`, is_others: false, unit_id: pairedFgId ? await givePairUnit(pairedFgId) : null, paired_fg_id: pairedFgId ?? null },
    });
}

const setFgStock = (fgId: string, qty: number) =>
    prisma.fGStock.create({ data: { fg_id: fgId, location_id: "AGRD-LOC", period_month: monthDate(10, 2026), qty } });
const setRmStock = (rmId: string, qty: number) =>
    prisma.rMStock.create({ data: { rm_id: rmId, location_id: "AGRD-LOC", period_month: monthDate(10, 2026), qty } });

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
async function createGroup(options: { yieldPerUnit: number; stockPerUnit?: number; anchorLine?: number; safetyPercentage?: number; multiplier?: number }) {
    const anchor = await createRm();
    const fg = await createFg();
    const member = await createRm(fg.id);
    await addRecipeLine(fg.id, member.id, options.multiplier ?? 1);
    if (options.anchorLine !== undefined) await addRecipeLine(fg.id, anchor.id, options.anchorLine);
    const group = await prisma.rmAnchorGroup.create({
        data: {
            name: `${GROUP_PREFIX} ${next()}`,
            anchor_unit_label: "lembar",
            units_per_pack: 100,
            stock_per_anchor_unit: new Prisma.Decimal(options.stockPerUnit ?? 1),
            // 0 by default so the older cases keep their numbers; the BR14 cases pass a percentage.
            safety_percentage: new Prisma.Decimal(options.safetyPercentage ?? 0),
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
    test("BR18: a soft delete of one member RM keeps the group valid for the anchor and the other members", async () => {
        const { anchor, member, fg, group } = await createGroup({ yieldPerUnit: 256 });
        const otherFg = await createFg();
        const other = await createRm(otherFg.id);
        await addRecipeLine(otherFg.id, other.id, 1);
        await prisma.rmAnchorGroupItem.create({ data: { group_id: group.id, rm_id: other.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(256) } });
        await setForecast(fg.id, 10, 2026, 512);

        await rmService.softDelete(other.slug, ACTOR);
        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(source.get(member.id)!.anchor).toMatchObject({ role: "MEMBER" });
        expect(source.get(anchor.id)!.anchor).toMatchObject({ role: "ANCHOR", sheets: [2, 0] });
    });

    test("BR18: a soft delete of the anchor RM leaves the members on the plain recipe path", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 256 });
        await setForecast(fg.id, 10, 2026, 512);

        await rmService.softDelete(anchor.slug, ACTOR);
        const source = await loadRmPlanningSource(prisma, [member.id], PERIOD);

        expect(source.get(member.id)!.anchor).toBeUndefined();
    });

    test("AC2: the member need is the gross FG forecast, FG stock is in Stok RM, and the anchor need is sheets", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 256 });
        await setForecast(fg.id, 10, 2026, 562_500);
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "AGRD-LOC", period_month: monthDate(10, 2026), qty: 62_500 } });

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(values(source.get(member.id))).toEqual([562_500, 0]);
        expect(source.get(member.id)!.anchor).toMatchObject({ stock: 62_500, uncovered: [500_000, 0] });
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

        expect(values(source.get(member.id))).toEqual([1000, 0]);
        expect(source.get(member.id)!.anchor).toMatchObject({ stock: 5000, uncovered: [0, 0] });
        expect(values(source.get(anchor.id))).toEqual([0, 0]);
        expect(source.get(anchor.id)!.safety.toNumber()).toBe(0);
    });

    test("BR8: member RM stock is ignored; only the paired FG stock covers the member need", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250 });
        await setForecast(fg.id, 10, 2026, 500);
        await setRmStock(member.id, 250);

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(values(source.get(member.id))).toEqual([500, 0]);
        expect(source.get(member.id)!.anchor).toMatchObject({ stock: 0, uncovered: [500, 0] });
        expect(values(source.get(anchor.id))).toEqual([2, 0]);
    });

    test("BR8: paired FG stock covers the member need first, so the anchor need is lower", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250 });
        await setForecast(fg.id, 10, 2026, 500);
        await setFgStock(fg.id, 250);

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

    test("non-member FG keep the net forecast: an anchor line of a non-member FG is cut by its FG stock", async () => {
        const { anchor, member } = await createGroup({ yieldPerUnit: 250 });
        const other = await createFg();
        await addRecipeLine(other.id, anchor.id, 2);
        await setForecast(other.id, 10, 2026, 100);
        await setFgStock(other.id, 30);

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        // (100 - 30) x 2 from the non-member FG; the member FG has no forecast.
        expect(values(source.get(anchor.id))).toEqual([140, 0]);
    });
});

describe("loadRmPlanningSource: member stock, safety, and coverage (A1)", () => {
    const FOUR = { month: 10, year: 2026, horizon: 4 };
    const forecastFourMonths = async (fgId: string, values: number[]) => {
        const periods = [[10, 2026], [11, 2026], [12, 2026], [1, 2027]] as const;
        for (const [index, [month, year]] of periods.entries()) await setForecast(fgId, month, year, values[index] ?? 0);
    };
    const flat = (value: number) => [value, value, value, value];

    test.each([
        { multiplier: 1, expected: 5938 },
        { multiplier: 2, expected: 11_876 },
        { multiplier: 0.5, expected: 2969 },
    ])("AC4a: member safety is round(mean gross forecast x 25%) pcs, then the recipe conversion (multiplier $multiplier)", async ({ multiplier, expected }) => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, safetyPercentage: 25, multiplier });
        await forecastFourMonths(fg.id, flat(23_750));

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR);

        expect(source.get(member.id)!.safety.toNumber()).toBe(expected);
        expect(source.get(member.id)!).not.toHaveProperty("outletSafety");
    });

    test("AC4a: group percentage 0 gives no member safety", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, safetyPercentage: 0 });
        await forecastFourMonths(fg.id, flat(23_750));

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR);

        expect(source.get(member.id)!.safety.toNumber()).toBe(0);
    });

    test("AC4a: the mean runs over the member effective horizon", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, safetyPercentage: 25 });
        await forecastFourMonths(fg.id, [23_750, 23_750, 0, 0]);
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: member.id, total_need_horizon: 2 } });

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR);

        // horizon 2: mean 23,750 x 25% = 5,938. A horizon of 4 would give 2,969.
        expect(source.get(member.id)!.safety.toNumber()).toBe(5938);
    });

    test("AC4e: positive outlet safety is ignored for a member FG; a non-member FG with a PERCENTAGE M1 row gets it inside Forecast M1", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, safetyPercentage: 25 });
        await forecastFourMonths(fg.id, flat(23_750));
        const other = await createFg();
        await addRecipeLine(other.id, anchor.id, 1);
        await setForecast(other.id, 10, 2026, 10);

        const plain = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR, new Map());
        const outlet = new Map([[fg.code, 1000], [other.code, 700]]);
        // A LINEAR_REGRESSION M1 row gets no Toko (method-scope BR3); only a PERCENTAGE M1 row does.
        const linear = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR, outlet);
        expect(linear.get(anchor.id)!.monthly[0]!.sub(plain.get(anchor.id)!.monthly[0]!).toNumber()).toBe(0);
        await prisma.forecast.updateMany({ where: { fg_id: other.id, month: 10, year: 2026 }, data: { model_used: "PERCENTAGE" } });
        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR, outlet);

        expect(source.get(member.id)!.safety.toNumber()).toBe(5938);
        expect(source.get(anchor.id)!.safety.toNumber()).toBe(plain.get(anchor.id)!.safety.toNumber());
        // No separate outlet line any more: the 700 pcs of the non-member FG are in its Forecast M1 (10 → 710).
        expect(source.get(anchor.id)!).not.toHaveProperty("outletSafety");
        expect(source.get(member.id)!.monthly.map((value) => value.toNumber())).toEqual(plain.get(member.id)!.monthly.map((value) => value.toNumber()));
        expect(source.get(anchor.id)!.monthly[0]!.sub(plain.get(anchor.id)!.monthly[0]!).toNumber()).toBe(700);
    });

    test("AC4c: member stock is the paired FG stock only, counted once; anchor stock excludes the FG stock", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250 });
        await setForecast(fg.id, 10, 2026, 500);
        await setRmStock(member.id, 100);
        await setFgStock(fg.id, 150);
        await setRmStock(anchor.id, 10);

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(source.get(member.id)!.anchor).toMatchObject({ stock: 150, uncovered: [350, 0] });
        // 350 / 250 sheets: the FG stock lowered the uncovered need once; the member RM stock is not counted.
        expect(source.get(anchor.id)!.anchor!.sheets[0]).toBe(1.4);
        expect(source.get(anchor.id)!.anchor).toMatchObject({ stock: 10 });
    });

    test("AC4c: the member line multiplier scales the FG stock", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, multiplier: 2 });
        await setForecast(fg.id, 10, 2026, 500);
        await setRmStock(member.id, 100);
        await setFgStock(fg.id, 50);

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], PERIOD);

        expect(source.get(member.id)!.anchor!.stock).toBe(100);
    });

    test("AC4b: no RM stock, FG stock 14,373, four months of 23,750, safety 5,938 gives 86,565", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250, safetyPercentage: 25 });
        await forecastFourMonths(fg.id, flat(23_750));
        await setFgStock(fg.id, 14_373);

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR);
        const entry = source.get(member.id)!;

        const need = entry.monthly.reduce((total, value) => total.add(value), new Prisma.Decimal(0));
        expect(entry.anchor!.stock).toBe(14_373);
        expect(need.add(entry.safety).sub(entry.anchor!.stock).toNumber()).toBe(86_565);
    });

    test("AC4d: member coverage is FG stock / mean effective need over the horizon; null when the mean is 0", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250 });
        await forecastFourMonths(fg.id, flat(23_750));
        await setFgStock(fg.id, 47_500);

        const covered = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR);
        expect(covered.get(member.id)!.anchor!.coverageMonths).toBe(2);

        await prisma.rMNeedOverride.createMany({ data: [[10, 2026], [11, 2026], [12, 2026], [1, 2027]].map(([month, year]) => ({
            rm_id: member.id, month: month!, year: year!, quantity: new Prisma.Decimal(0), created_by: ACTOR,
        })) });
        const empty = await loadRmPlanningSource(prisma, [anchor.id, member.id], FOUR);
        expect(empty.get(member.id)!.anchor!.coverageMonths).toBeNull();
    });

    test("fg-safety-stock AC28: an anchor member gets no Toko and no Gudang in any PERCENTAGE month; its need and the anchor need equal the read without them (BR9, BR26)", async () => {
        const { anchor, member, fg } = await createGroup({ yieldPerUnit: 250 });
        for (const month of [10, 11, 12]) {
            await prisma.forecast.create({ data: {
                fg_id: fg.id, month, year: 2026,
                base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1000),
                model_used: "PERCENTAGE", status: "DRAFT",
                forecast_for: monthDate(month, 2026), generated_in: monthDate(10, 2026),
            } });
        }
        // Sales M−1 (September) is 800, so Gudang = ROUND(800 × 20 ÷ 100) = 160. Toko 120 comes from the outlet map.
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}AC28`, name: "Anchor member actual", created_by: ACTOR } });
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 9, qty: 800, created_by: ACTOR } });
        // percentage-settings (T10): the BOM projection reads the scope columns; both scopes take the percentage (sales window 1, n 12).
        const scopeColumns = (percentage: number) => ({
            warehouse_safety_top6_percentage: percentage, warehouse_safety_top6_sales_window_months: 1, warehouse_safety_top6_application_months: 12,
            warehouse_safety_others_percentage: percentage, warehouse_safety_others_sales_window_months: 1, warehouse_safety_others_application_months: 12,
        });
        const previous = await prisma.forecastSetting.findUniqueOrThrow({
            where: { id: 1 },
            select: {
                warehouse_safety_top6_percentage: true, warehouse_safety_top6_sales_window_months: true, warehouse_safety_top6_application_months: true,
                warehouse_safety_others_percentage: true, warehouse_safety_others_sales_window_months: true, warehouse_safety_others_application_months: true,
            },
        });
        const threeMonths = { month: 10, year: 2026, horizon: 3 };
        try {
            await prisma.forecastSetting.update({ where: { id: 1 }, data: scopeColumns(20) });
            const withToko = await loadRmPlanningSource(prisma, [anchor.id, member.id], threeMonths, new Map([[fg.code, 120]]));
            await prisma.forecastSetting.update({ where: { id: 1 }, data: scopeColumns(0) });
            const without = await loadRmPlanningSource(prisma, [anchor.id, member.id], threeMonths, new Map());

            // Member need 1,000 per month ÷ 250 = 4 sheets for the anchor per month.
            expect(values(withToko.get(member.id))).toEqual([1000, 1000, 1000]);
            expect(values(withToko.get(member.id))).toEqual(values(without.get(member.id)));
            expect(values(withToko.get(anchor.id))).toEqual([4, 4, 4]);
            expect(values(withToko.get(anchor.id))).toEqual(values(without.get(anchor.id)));
        } finally {
            await prisma.forecastSetting.update({ where: { id: 1 }, data: previous });
        }
    });
});

// percentage-settings N5: the preview reads the settings once for both BOM calls (flow.md → One safety context per request and period).
describe("anchor group preview through the service entry point", () => {
    test("C2: a group with a member FG and a non-member FG on the anchor RM reads forecast_settings once in the real transaction", async () => {
        const { anchor, fg, group } = await createGroup({ yieldPerUnit: 250, anchorLine: 1 });
        // A non-member FG feeds the anchor RM through its recipe: loadRmPlanningSource runs a BOM projection for it.
        const outsider = await createFg();
        await addRecipeLine(outsider.id, anchor.id, 1);
        for (const target of [fg, outsider]) {
            for (const month of [10, 11]) {
                await prisma.forecast.create({ data: {
                    fg_id: target.id, month, year: 2026, base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1000),
                    model_used: "PERCENTAGE", status: "DRAFT", forecast_for: monthDate(month, 2026), generated_in: monthDate(10, 2026),
                } });
            }
        }

        let settingReads = 0;
        const counted = <T extends object>(tx: T): T => new Proxy(tx, {
            get(source, key, receiver): unknown {
                const value: unknown = Reflect.get(source, key, receiver);
                if (key !== "forecastSetting" || typeof value !== "object" || value === null) return value;
                return new Proxy(value, {
                    get(delegate, method): unknown {
                        const member: unknown = Reflect.get(delegate, method, delegate);
                        return typeof member === "function" ? (...args: unknown[]) => { settingReads += 1; return Reflect.apply(member, delegate, args); } : member;
                    },
                });
            },
        });
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy, so the property is replaced and restored.
        const originalTransaction = prisma.$transaction;
        const boundTransaction = prisma.$transaction.bind(prisma);
        let transactions = 0;
        Reflect.set(prisma, "$transaction", (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: Parameters<typeof boundTransaction>[1]) => {
            transactions += 1;
            return boundTransaction((tx) => fn(counted(tx)), options);
        });
        try {
            const result = await preview(group.id, { month: 10, year: 2026 });

            expect(result.anchor.rm_slug).toBe(anchor.slug);
            expect(result.members).toHaveLength(1);
            // One real snapshot transaction ran, and it read the settings singleton exactly once.
            expect(transactions).toBeGreaterThan(0);
            expect(settingReads).toBe(1);
        } finally {
            prisma.$transaction = originalTransaction;
        }
    });
});
