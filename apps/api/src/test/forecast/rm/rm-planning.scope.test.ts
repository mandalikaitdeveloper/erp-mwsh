import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { fetchRmPlanningScope } from "../../../modules/application/forecast/rm/internal/rm-planning.scope.shared.js";
import { fetchPlanningGroupMap } from "../../../modules/application/forecast/rm/internal/rm-planning.legacy.shared.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

const ACTOR = "rm-planning-scope@test.local";
const RM_PREFIX = "RMSC-";
const SUP_PREFIX = "RMSCSUP-";
const DEC = { month: 12, year: 2026 };
const JAN = { month: 1, year: 2027 };

async function cleanup(): Promise<void> {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: RM_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: RM_PREFIX } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: RM_PREFIX } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { code: { startsWith: RM_PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: RM_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: RM_PREFIX } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: SUP_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createRm(suffix: string) {
    return prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${suffix}`, slug: `${RM_PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: false },
    });
}

async function createSupplier(suffix: string, input: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" }) {
    return prisma.supplier.create({
        data: { code: `${SUP_PREFIX}${suffix}`, slug: `${SUP_PREFIX}${suffix}`.toLowerCase(), name: `Sup ${suffix}`, is_fragrance: input.is_fragrance, source: input.source, currency: "IDR", updated_by: ACTOR },
    });
}

async function attach(rmId: string, supplierId: number, isPreferred: boolean) {
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplierId, currency: supplier.currency, raw_material_id: rmId, unit_price: new Prisma.Decimal(1000), is_preferred: isPreferred },
    });
}

async function createWorkOrder(rmId: string, period: { month: number; year: number }, hidden: boolean) {
    await prisma.rMWorkOrder.create({
        data: { rm_id: rmId, month: period.month, year: period.year, quantity: new Prisma.Decimal(10), status: "DRAFT", created_by: ACTOR },
    });
    if (hidden) await hide(rmId, period);
}

async function hide(rmId: string, period: { month: number; year: number }) {
    await prisma.rMPlanningVisibility.create({ data: { rm_id: rmId, month: period.month, year: period.year, hidden_by: ACTOR } });
}

async function seedGroupedRms() {
    const ffo = await createRm("FFO");
    const imp = await createRm("IMP");
    const loc = await createRm("LOC");
    const none = await createRm("NONE");
    const deleted = await createRm("DEL");
    await attach(ffo.id, (await createSupplier("FFO", { is_fragrance: true, source: "IMPORT" })).id, true);
    await attach(imp.id, (await createSupplier("IMP", { is_fragrance: false, source: "IMPORT" })).id, true);
    await attach(loc.id, (await createSupplier("LOC", { is_fragrance: false, source: "LOCAL" })).id, true);
    // Non-preferred supplier must not count toward grouping.
    await attach(none.id, (await createSupplier("NONE", { is_fragrance: false, source: "LOCAL" })).id, false);
    // A preferred supplier that is soft-deleted leaves the RM without a valid priority.
    const deletedSupplier = await createSupplier("DEL", { is_fragrance: false, source: "LOCAL" });
    await attach(deleted.id, deletedSupplier.id, true);
    await prisma.supplier.update({ where: { id: deletedSupplier.id }, data: { deleted_at: new Date() } });
    const fg = await prisma.finishGood.create({ data: {
        code: `${RM_PREFIX}FG-GROUP`, slug: `${RM_PREFIX}fg-group`.toLowerCase(),
        name: "Scope active FG", status: "ACTIVE", updated_by: ACTOR,
    } });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
    await prisma.fGRecipeItem.createMany({ data: [ffo, imp, loc, none, deleted].map(rm => ({ fg_id: fg.id, rm_id: rm.id, quantity: 1 })) });
    return { ffo, imp, loc, none, deleted };
}

const base = { visibility: "ALL" as const, sortBy: "code" as const, sortOrder: "asc" as const, anchor: DEC, activeMode: false, skip: 0, take: 100 };

describe("fetchPlanningGroupMap", () => {
    test("resolves exclusive groups and flags invalid priority", async () => {
        const { ffo, imp, loc, none, deleted } = await seedGroupedRms();
        const map = await fetchPlanningGroupMap(prisma, [ffo.id, imp.id, loc.id, none.id, deleted.id]);
        expect(map.get(ffo.id)).toEqual({ group: "FFO", supplierPriorityValid: true, purchaseCategory: "FRAGRANCE" });
        expect(map.get(imp.id)).toEqual({ group: "FP_IMPORT", supplierPriorityValid: true, purchaseCategory: "IMPORT" });
        expect(map.get(loc.id)).toEqual({ group: "FP_LOCAL", supplierPriorityValid: true, purchaseCategory: "LOCAL" });
        // PR #159: an RM with no valid preferred supplier gets the category default (FP_IMPORT
        // outside Fragrance Oil) and stays flagged as an invalid priority. The category default
        // is a list bucket only: no Purchase candidate endpoint accepts it, so the category is null.
        expect(map.get(none.id)).toEqual({ group: "FP_IMPORT", supplierPriorityValid: false, purchaseCategory: null });
        expect(map.get(deleted.id)).toEqual({ group: "FP_IMPORT", supplierPriorityValid: false, purchaseCategory: null });
    });
});

describe("fetchRmPlanningScope Work Order review filter", () => {
    test("filters by Status WO before pagination, for the anchor period only", async () => {
        const [empty, pending, draftFix, noWoFix, approved, approvedFix] = await Promise.all([
            createRm("WRE"), createRm("WRP"), createRm("WRD"), createRm("WRN"), createRm("WRA"), createRm("WRF"),
        ]);
        const wo = (rmId: string, status: "DRAFT" | "APPROVED", period = DEC) => prisma.rMWorkOrder.create({
            data: { rm_id: rmId, month: period.month, year: period.year, quantity: new Prisma.Decimal(10), status, created_by: ACTOR },
        });
        const fix = (rmId: string, quantity: number | null, period = DEC) => prisma.rMRecommendationCorrection.create({
            data: { rm_id: rmId, month: period.month, year: period.year, quantity: quantity === null ? null : new Prisma.Decimal(quantity), created_by: ACTOR },
        });
        await Promise.all([
            wo(pending.id, "DRAFT"), fix(pending.id, null),
            wo(draftFix.id, "DRAFT"), fix(draftFix.id, 40),
            fix(noWoFix.id, 0),
            wo(approved.id, "APPROVED"),
            wo(approvedFix.id, "APPROVED"), fix(approvedFix.id, 30),
            // Another period must not count.
            wo(empty.id, "APPROVED", JAN), fix(empty.id, 5, JAN),
        ]);
        const ids = async (review: "EMPTY" | "PENDING" | "CORRECTION" | "APPROVED", extra: Partial<typeof base> = {}) =>
            (await fetchRmPlanningScope(prisma, { ...base, search: `${RM_PREFIX}WR`, workOrderReview: review, ...extra })).rmIds;
        expect(await ids("EMPTY")).toEqual([empty.id]);
        expect(await ids("PENDING")).toEqual([pending.id]);
        expect(await ids("CORRECTION")).toEqual([draftFix.id, noWoFix.id]);
        expect(await ids("APPROVED")).toEqual([approved.id, approvedFix.id]);
        const firstPage = await fetchRmPlanningScope(prisma, { ...base, search: `${RM_PREFIX}WR`, workOrderReview: "APPROVED", take: 1 });
        expect(firstPage.total).toBe(2);
        expect(firstPage.rmIds).toEqual([approved.id]);
    });
});

describe("fetchRmPlanningScope", () => {
    for (const source of ["IMPORT", "LOCAL"] as const) {
        test(`${source} defaults to name A-Z across pages and the complete report scope`, async () => {
            const supplier = await createSupplier("AZ", { is_fragrance: false, source });
            const names = ["Zebra", "Alpha", "Beta"];
            const rms: Awaited<ReturnType<typeof createRm>>[] = [];
            for (const [index, name] of names.entries()) {
                const created = await createRm(`AZ-${index}`);
                const rm = await prisma.rawMaterial.update({ where: { id: created.id }, data: { id: `00000000-0000-4000-8000-00000000001${index}`, name } });
                await attach(rm.id, supplier.id, true);
                rms.push(rm);
            }
            const fg = await prisma.finishGood.create({ data: { code: `${RM_PREFIX}FG-AZ`, slug: `${RM_PREFIX}fg-az`.toLowerCase(), name: "FP sort FG", status: "ACTIVE", updated_by: ACTOR } });
            await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
            await prisma.fGRecipeItem.createMany({ data: rms.map(rm => ({ fg_id: fg.id, rm_id: rm.id, quantity: 1 })) });
            const input = { ...base, group: source === "IMPORT" ? "FP_IMPORT" as const : "FP_LOCAL" as const, search: `${RM_PREFIX}AZ`, sortBy: undefined, sortOrder: "desc" as const, take: 1 };
            const pages: string[] = [];
            for (let skip = 0; skip < 3; skip++) pages.push(...(await fetchRmPlanningScope(prisma, { ...input, skip })).rmIds);
            expect(pages).toEqual([rms[1]!.id, rms[2]!.id, rms[0]!.id]);
            expect((await fetchRmPlanningScope(prisma, { ...input, report: { maxRows: 100 } })).rmIds).toEqual(pages);
            expect((await fetchRmPlanningScope(prisma, { ...input, sortBy: "code", sortOrder: "asc", take: 100 })).rmIds).toEqual(rms.map(rm => rm.id));
        });
    }
    test("FG BOM scope keeps shared active materials and excludes ineligible-only materials before pagination", async () => {
        const shared = await createRm("SHARED");
        const discontinued = await createRm("DISCONTINUE");
        const launching = await createRm("LAUNCHING");
        const deleted = await createRm("DELETED");
        await createRm("NO-BOM");
        for (const [suffix, status, rmIds, softDeleted] of [
            ["ACTIVE", "ACTIVE", [shared.id], false],
            ["DIS", "DISCONTINUE", [shared.id, discontinued.id], false],
            ["NEW", "NEW_LAUNCHING", [shared.id, launching.id], false],
            ["DEL", "ACTIVE", [deleted.id], true],
        ] as const) {
            const fg = await prisma.finishGood.create({ data: {
                code: `${RM_PREFIX}FG-${suffix}`, slug: `${RM_PREFIX}fg-${suffix}`.toLowerCase(),
                name: suffix, status, deleted_at: softDeleted ? new Date() : null, updated_by: ACTOR,
            } });
            await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
            await prisma.fGRecipeItem.createMany({ data: rmIds.map(rm_id => ({ fg_id: fg.id, rm_id, quantity: 1 })) });
        }
        for (const sortBy of [undefined, "code", "need_produce"] as const) {
            const scope = await fetchRmPlanningScope(prisma, { ...base, sortBy, activeMode: true, search: RM_PREFIX, take: 1 });
            expect(scope).toEqual({ rmIds: [shared.id], total: 1 });
            const next = await fetchRmPlanningScope(prisma, { ...base, sortBy, activeMode: true, search: RM_PREFIX, skip: 1, take: 1 });
            expect(next).toEqual({ rmIds: [], total: 1 });
        }
        const report = await fetchRmPlanningScope(prisma, { ...base, activeMode: true, search: RM_PREFIX, report: { maxRows: 100 } });
        expect(report).toEqual({ rmIds: [shared.id], total: 1 });
        const engine = await fetchRmPlanningScope(prisma, { ...base, search: RM_PREFIX });
        expect(engine.total).toBe(5);
        const supplier = await createSupplier("ELG", { is_fragrance: true, source: "LOCAL" });
        for (const rmId of engine.rmIds) await attach(rmId, supplier.id, true);
        for (const sortBy of [undefined, "code", "need_produce"] as const) {
            const recommendation = await fetchRmPlanningScope(prisma, { ...base, sortBy, group: "FFO", activeMode: false, search: RM_PREFIX });
            expect(recommendation).toEqual({ rmIds: [shared.id], total: 1 });
        }
    });

    test("lists an RM that only a FAVOURITE FG uses, in FG BOM scope and with a group filter", async () => {
        const favouriteOnly = await createRm("FAV-ONLY");
        const fg = await prisma.finishGood.create({ data: {
            code: `${RM_PREFIX}FG-FAV`, slug: `${RM_PREFIX}fg-fav`.toLowerCase(), name: "FAV", status: "FAVOURITE", updated_by: ACTOR,
        } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: favouriteOnly.id, quantity: 1 } });
        await attach(favouriteOnly.id, (await createSupplier("FAV", { is_fragrance: true, source: "LOCAL" })).id, true);

        for (const sortBy of [undefined, "code", "need_produce"] as const) {
            expect(await fetchRmPlanningScope(prisma, { ...base, sortBy, activeMode: true, search: RM_PREFIX }))
                .toEqual({ rmIds: [favouriteOnly.id], total: 1 });
            expect(await fetchRmPlanningScope(prisma, { ...base, sortBy, group: "FFO", search: RM_PREFIX }))
                .toEqual({ rmIds: [favouriteOnly.id], total: 1 });
        }
    });

    test.each(["PENDING", "DISCONTINUE", "NEW_LAUNCHING"] as const)("excludes an RM that only a %s FG uses from FG BOM scope and a group filter", async (status) => {
        const tag = status.slice(0, 3);
        const rm = await createRm(`ONLY-${tag}`);
        const fg = await prisma.finishGood.create({ data: {
            code: `${RM_PREFIX}FG-${status}`, slug: `${RM_PREFIX}fg-${status}`.toLowerCase(), name: status, status, updated_by: ACTOR,
        } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
        await attach(rm.id, (await createSupplier(`O${tag}`, { is_fragrance: true, source: "LOCAL" })).id, true);

        expect(await fetchRmPlanningScope(prisma, { ...base, activeMode: true, search: RM_PREFIX })).toEqual({ rmIds: [], total: 0 });
        expect(await fetchRmPlanningScope(prisma, { ...base, group: "FFO", search: RM_PREFIX })).toEqual({ rmIds: [], total: 0 });
    });

    test("default order counts FAVOURITE FG issuance like ACTIVE; PENDING, DISCONTINUE, and NEW_LAUNCHING issuance count zero", async () => {
        const channel = await prisma.issuanceChannel.create({ data: { code: `${RM_PREFIX}CH-DEMAND`, name: "Scope demand", created_by: ACTOR } });
        const seed = async (status: "ACTIVE" | "FAVOURITE" | "PENDING" | "DISCONTINUE" | "NEW_LAUNCHING", qty: number) => {
            const rm = await createRm(`DEM-${status}`);
            const fg = await prisma.finishGood.create({ data: {
                code: `${RM_PREFIX}FG-DEM-${status}`, slug: `${RM_PREFIX}fg-dem-${status}`.toLowerCase(), name: status, status, updated_by: ACTOR,
            } });
            await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
            await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
            // 2026-11 is the reference month of the DEC 2026 read period (BR9, D10): only these rows drive the order.
            await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 11, qty, created_by: ACTOR } });
            return rm;
        };
        const active = await seed("ACTIVE", 100);
        const favourite = await seed("FAVOURITE", 300);
        const excluded = [await seed("PENDING", 900), await seed("DISCONTINUE", 900), await seed("NEW_LAUNCHING", 900)];

        const scope = await fetchRmPlanningScope(prisma, { ...base, sortBy: undefined, search: `${RM_PREFIX}DEM` });

        expect(scope.rmIds).toEqual([favourite.id, active.id, ...excluded.map((rm) => rm.id).sort()]);
    });

    test("group filters never leak an invalid supplier", async () => {
        await seedGroupedRms();
        const ffoScope = await fetchRmPlanningScope(prisma, { ...base, search: RM_PREFIX, group: "FFO" });
        expect(ffoScope.rmIds.map((id) => id)).toHaveLength(1);
        const ffoMap = await fetchPlanningGroupMap(prisma, ffoScope.rmIds);
        expect(ffoMap.get(ffoScope.rmIds[0]!)?.group).toBe("FFO");

        const all = await fetchRmPlanningScope(prisma, { ...base, search: RM_PREFIX });
        const allGroups = await fetchPlanningGroupMap(prisma, all.rmIds);
        // PR #159: rows without a valid preferred supplier get the category default group and
        // keep supplierPriorityValid false, so the FFO filter above still holds one RM.
        expect(all.total).toBe(5);
        expect([...allGroups.values()].filter((info) => !info.supplierPriorityValid)).toHaveLength(2);
        expect([...allGroups.values()].filter((info) => info.group === null)).toHaveLength(0);
    });

    test("December hidden work order does not hide January", async () => {
        const rm = await createRm("VIS");
        await createWorkOrder(rm.id, DEC, true);
        await createWorkOrder(rm.id, JAN, false);

        const decScope = await fetchRmPlanningScope(prisma, { ...base, search: rm.barcode ?? RM_PREFIX, visibility: "VISIBLE" });
        expect(decScope.total).toBe(0);
        const decHidden = await fetchRmPlanningScope(prisma, { ...base, search: rm.barcode ?? RM_PREFIX, visibility: "HIDDEN" });
        expect(decHidden.total).toBe(1);

        const janScope = await fetchRmPlanningScope(prisma, { ...base, anchor: JAN, search: rm.barcode ?? RM_PREFIX, visibility: "VISIBLE" });
        expect(janScope.total).toBe(1);
    });

    test("an RM without a work order can be hidden and reads back hidden_at", async () => {
        const rm = await createRm("NOWO-HIDDEN");
        await hide(rm.id, DEC);
        const visible = await fetchRmPlanningScope(prisma, { ...base, search: rm.barcode ?? RM_PREFIX, visibility: "VISIBLE" });
        expect(visible.total).toBe(0);
        const hidden = await fetchRmPlanningScope(prisma, { ...base, search: rm.barcode ?? RM_PREFIX, visibility: "HIDDEN" });
        expect(hidden.rmIds).toEqual([rm.id]);
        // RM engine mode lists RMs without an FG BOM; restore the setting afterwards.
        const original = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
        await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: false }, update: { fg_forecast_active: false } });
        try {
            const list = await getForecastRm(prisma, { search: rm.barcode ?? RM_PREFIX, start_month: DEC.month, start_year: DEC.year, visibility: "HIDDEN" });
            expect(list.items.map((item) => item.rm_slug)).toEqual([rm.slug]);
            expect(list.items[0]?.planning?.work_order_id).toBeNull();
            expect(list.items[0]?.planning?.hidden_at).toBeInstanceOf(Date);
        } finally {
            if (original) await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: original.fg_forecast_active } });
            else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        }
    });

    test("visible includes RMs with no work order and hidden_at null", async () => {
        const noWo = await createRm("NOWO");
        const plain = await createRm("PLAIN");
        await createWorkOrder(plain.id, DEC, false);
        const scope = await fetchRmPlanningScope(prisma, { ...base, search: RM_PREFIX, visibility: "VISIBLE" });
        expect(scope.total).toBe(2);
        void noWo;
    });
});

describe("getForecastRm scope pagination", () => {
    test("total reflects the full filtered set across pages", async () => {
        await seedGroupedRms();
        const page1 = await getForecastRm(prisma, { search: RM_PREFIX, start_month: DEC.month, start_year: DEC.year, page: 1, take: 2 });
        const page2 = await getForecastRm(prisma, { search: RM_PREFIX, start_month: DEC.month, start_year: DEC.year, page: 2, take: 2 });
        const page3 = await getForecastRm(prisma, { search: RM_PREFIX, start_month: DEC.month, start_year: DEC.year, page: 3, take: 2 });
        expect(page1.total).toBe(5);
        expect(page2.total).toBe(5);
        expect(page3.total).toBe(5);
        expect(page1.items).toHaveLength(2);
        expect(page3.items).toHaveLength(1);
    });
});

describe("Others RM while FG Forecast is active (BR11)", () => {
    const FORECAST_SETTING_ID = 1;
    let previousMode: boolean | null = null;
    beforeEach(async () => {
        const setting = await prisma.forecastSetting.findUnique({ where: { id: FORECAST_SETTING_ID } });
        previousMode = setting?.fg_forecast_active ?? null;
        await prisma.forecastSetting.upsert({
            where: { id: FORECAST_SETTING_ID },
            create: { id: FORECAST_SETTING_ID, fg_forecast_active: true },
            update: { fg_forecast_active: true },
        });
    });
    afterEach(async () => {
        if (previousMode === null) await prisma.forecastSetting.deleteMany({ where: { id: FORECAST_SETTING_ID } });
        else await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: { fg_forecast_active: previousMode } });
    });

    async function createOthersRm(suffix: string) {
        return prisma.rawMaterial.create({
            data: { barcode: `${RM_PREFIX}${suffix}`, slug: `${RM_PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: true },
        });
    }

    test("AC23: an Others RM outside every recipe is not in the default list, the is_others list, or the report; SELECTED answers 409", async () => {
        const tape = await createOthersRm("OTH-TAPE");
        const rec = await createOthersRm("OTH-REC");
        const fg = await prisma.finishGood.create({ data: { code: `${RM_PREFIX}FG-REC`, slug: `${RM_PREFIX}fg-rec`, name: "FG rec", status: "ACTIVE", updated_by: ACTOR } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rec.id, quantity: 1 } });
        const period = { start_month: DEC.month, start_year: DEC.year, search: RM_PREFIX };

        const defaultList = await getForecastRm(prisma, { ...period, page: 1, take: 100 });
        expect(defaultList.items.map((item) => item.rm_slug)).toEqual([rec.slug]);
        expect(defaultList.total).toBe(1);

        const others = await getForecastRm(prisma, { ...period, is_others: true, page: 1, take: 100 });
        expect(others.items.map((item) => item.rm_slug)).toEqual([rec.slug]);
        expect(others.total).toBe(1);

        const report = await getForecastRm(prisma, { ...period, is_others: true }, { maxRows: 1000 });
        expect(report.items.map((item) => item.rm_slug)).toEqual([rec.slug]);

        await expect(getForecastRm(prisma, { ...period, is_others: true }, { selected: [tape.slug], maxRows: 1000 })).rejects.toThrow("Pilihan data berubah");
        await expect(getForecastRm(prisma, period, { selected: [tape.slug], maxRows: 1000 })).rejects.toThrow("Pilihan data berubah");
    });

    test("need_produce on the Others list follows the FG BOM need, not the stored RM need; an RM with no stored row is listed", async () => {
        const p = await createOthersRm("OTH-P");
        const q = await createOthersRm("OTH-Q");
        const r = await createOthersRm("OTH-R");
        const fg = await prisma.finishGood.create({ data: { code: `${RM_PREFIX}FG-BOM`, slug: `${RM_PREFIX}fg-bom`, name: "FG bom", status: "ACTIVE", updated_by: ACTOR } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.createMany({ data: [
            { fg_id: fg.id, rm_id: p.id, quantity: new Prisma.Decimal(0.5) },
            { fg_id: fg.id, rm_id: q.id, quantity: new Prisma.Decimal(0.8) },
            { fg_id: fg.id, rm_id: r.id, quantity: new Prisma.Decimal(0.2) },
        ] });
        // The FG BOM need starts at the anchor month (DEC 2026, loadRmPlanningSource): FG forecast 100 gives P 50, Q 80, R 20.
        const m1 = new Date(Date.UTC(2026, 11, 1));
        await prisma.forecast.create({ data: { fg_id: fg.id, month: 12, year: 2026, base_forecast: new Prisma.Decimal(100), final_forecast: new Prisma.Decimal(100), model_used: "LINEAR_REGRESSION", status: "DRAFT", forecast_for: m1, generated_in: m1 } });
        // Stored RM need (anchor month) is the opposite order: P 90, Q 10. R has no stored row.
        const anchor = new Date(Date.UTC(2026, 11, 1));
        await prisma.rMForecast.createMany({ data: [
            { rm_id: p.id, month: 12, year: 2026, base_forecast: new Prisma.Decimal(90), final_forecast: new Prisma.Decimal(90), need_produce: new Prisma.Decimal(90), forecast_for: anchor, generated_in: anchor },
            { rm_id: q.id, month: 12, year: 2026, base_forecast: new Prisma.Decimal(10), final_forecast: new Prisma.Decimal(10), need_produce: new Prisma.Decimal(10), forecast_for: anchor, generated_in: anchor },
        ] });

        const query = { start_month: DEC.month, start_year: DEC.year, search: RM_PREFIX, is_others: true, sortBy: "need_produce" as const, page: 1, take: 100 };
        const desc = await getForecastRm(prisma, { ...query, sortOrder: "desc" });
        expect(desc.items.map((item) => item.rm_slug)).toEqual([q.slug, p.slug, r.slug]);
        const asc = await getForecastRm(prisma, { ...query, sortOrder: "asc" });
        expect(asc.items.map((item) => item.rm_slug)).toEqual([r.slug, p.slug, q.slug]);
        const report = await getForecastRm(prisma, { ...query, sortOrder: "desc" }, { maxRows: 1000 });
        expect(report.items.map((item) => item.rm_slug)).toEqual([q.slug, p.slug, r.slug]);
    });
});

// BE-SEC-01: a LIKE wildcard in the search term matches literally, as the RM Issuance search does.
describe("fetchRmPlanningScope search wildcards (BE-SEC-01)", () => {
    test("a search for a literal % or _ matches only the names that contain it", async () => {
        const percent = await createRm("WLD-100%");
        const plainDigits = await createRm("WLD-100X");
        const underscore = await createRm("WLD_UNDER");
        const plainLetters = await createRm("WLDXUNDER");

        const percentScope = (await fetchRmPlanningScope(prisma, { ...base, search: "%" })).rmIds;
        expect(percentScope).toContain(percent.id);
        expect(percentScope).not.toContain(plainDigits.id);
        expect(percentScope).not.toContain(underscore.id);

        const underscoreScope = (await fetchRmPlanningScope(prisma, { ...base, search: "_" })).rmIds;
        expect(underscoreScope).toContain(underscore.id);
        expect(underscoreScope).not.toContain(plainLetters.id);
        expect(underscoreScope).not.toContain(percent.id);
    });
});
