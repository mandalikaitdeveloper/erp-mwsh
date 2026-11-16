import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { fx } from "./rm-item.fixture.js";
import {
    fetchPlanningGroupMap,
    fetchRmPlanningScope,
} from "../../../modules/application/forecast/rm/internal/rm-planning.scope.shared.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

const ACTOR = "rm-planning-scope@test.local";
const RM_PREFIX = "RMSC-";
const SUP_PREFIX = "RMSCSUP-";
const DEC = { month: 12, year: 2026 };
const JAN = { month: 1, year: 2027 };

async function cleanup(): Promise<void> {
    await fx.fGIssuance.deleteMany({ where: { fg: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: RM_PREFIX } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { item: { sku: { startsWith: RM_PREFIX } } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await fx.finishGood.deleteMany({ where: { code: { startsWith: RM_PREFIX } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { sku: { startsWith: RM_PREFIX } } } });
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: SUP_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createRm(suffix: string) {
    return fx.rawMaterial.create({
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
    const fg = await fx.finishGood.create({ data: {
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
                const rm = await fx.rawMaterial.update({ where: { id: created.id }, data: { id: `00000000-0000-4000-8000-00000000001${index}`, name } });
                await attach(rm.id, supplier.id, true);
                rms.push(rm);
            }
            const fg = await fx.finishGood.create({ data: { code: `${RM_PREFIX}FG-AZ`, slug: `${RM_PREFIX}fg-az`.toLowerCase(), name: "FP sort FG", status: "ACTIVE", updated_by: ACTOR } });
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
            const fg = await fx.finishGood.create({ data: {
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

    test("lists an RM that only an ACTIVE FG uses, in FG BOM scope and with a group filter", async () => {
        const activeOnly = await createRm("ACT-ONLY");
        const fg = await fx.finishGood.create({ data: {
            code: `${RM_PREFIX}FG-ACT`, slug: `${RM_PREFIX}fg-act`.toLowerCase(), name: "ACT", status: "ACTIVE", updated_by: ACTOR,
        } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: activeOnly.id, quantity: 1 } });
        await attach(activeOnly.id, (await createSupplier("ACT", { is_fragrance: true, source: "LOCAL" })).id, true);

        for (const sortBy of [undefined, "code", "need_produce"] as const) {
            expect(await fetchRmPlanningScope(prisma, { ...base, sortBy, activeMode: true, search: RM_PREFIX }))
                .toEqual({ rmIds: [activeOnly.id], total: 1 });
            expect(await fetchRmPlanningScope(prisma, { ...base, sortBy, group: "FFO", search: RM_PREFIX }))
                .toEqual({ rmIds: [activeOnly.id], total: 1 });
        }
    });

    test("an RM that only an FG with a removed FG role uses is out of FG BOM scope (IM7)", async () => {
        const rm = await createRm("ROLE-GONE");
        const fg = await fx.finishGood.create({ data: {
            code: `${RM_PREFIX}FG-GONE`, slug: `${RM_PREFIX}fg-gone`.toLowerCase(), name: "GONE", status: "ACTIVE", updated_by: ACTOR,
        } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
        await prisma.finishGoodDetail.update({ where: { item_id: fg.id }, data: { removed_at: new Date() } });

        expect(await fetchRmPlanningScope(prisma, { ...base, activeMode: true, search: RM_PREFIX })).toEqual({ rmIds: [], total: 0 });
    });

    test.each(["DISCONTINUE", "NEW_LAUNCHING"] as const)("excludes an RM that only a %s FG uses from FG BOM scope and a group filter", async (status) => {
        const tag = status.slice(0, 3);
        const rm = await createRm(`ONLY-${tag}`);
        const fg = await fx.finishGood.create({ data: {
            code: `${RM_PREFIX}FG-${status}`, slug: `${RM_PREFIX}fg-${status}`.toLowerCase(), name: status, status, updated_by: ACTOR,
        } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
        await attach(rm.id, (await createSupplier(`O${tag}`, { is_fragrance: true, source: "LOCAL" })).id, true);

        expect(await fetchRmPlanningScope(prisma, { ...base, activeMode: true, search: RM_PREFIX })).toEqual({ rmIds: [], total: 0 });
        expect(await fetchRmPlanningScope(prisma, { ...base, group: "FFO", search: RM_PREFIX })).toEqual({ rmIds: [], total: 0 });
    });

    test("default order counts ACTIVE FG issuance; DISCONTINUE and NEW_LAUNCHING issuance count zero", async () => {
        const channel = await prisma.issuanceChannel.create({ data: { code: `${RM_PREFIX}CH-DEMAND`, name: "Scope demand", created_by: ACTOR } });
        const seed = async (status: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING", qty: number) => {
            const rm = await createRm(`DEM-${status}`);
            const fg = await fx.finishGood.create({ data: {
                code: `${RM_PREFIX}FG-DEM-${status}`, slug: `${RM_PREFIX}fg-dem-${status}`.toLowerCase(), name: status, status, updated_by: ACTOR,
            } });
            await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
            await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
            // The far-future month is the latest FG issuance month, so only these rows drive the order.
            await fx.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2099, month: 1, qty, created_by: ACTOR } });
            return rm;
        };
        const active = await seed("ACTIVE", 100);
        const excluded = [await seed("DISCONTINUE", 900), await seed("NEW_LAUNCHING", 900)];

        const scope = await fetchRmPlanningScope(prisma, { ...base, sortBy: undefined, search: `${RM_PREFIX}DEM` });

        expect(scope.rmIds).toEqual([active.id, ...excluded.map((rm) => rm.id).sort()]);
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
