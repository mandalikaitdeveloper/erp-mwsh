import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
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
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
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
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplierId, raw_material_id: rmId, unit_price: new Prisma.Decimal(1000), is_preferred: isPreferred },
    });
}

async function createWorkOrder(rmId: string, period: { month: number; year: number }, hidden: boolean) {
    await prisma.rMWorkOrder.create({
        data: { rm_id: rmId, month: period.month, year: period.year, quantity: new Prisma.Decimal(10), status: "DRAFT", hidden_at: hidden ? new Date() : null, created_by: ACTOR },
    });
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
    return { ffo, imp, loc, none, deleted };
}

const base = { visibility: "ALL" as const, sortBy: "code" as const, sortOrder: "asc" as const, anchor: DEC, activeMode: false, skip: 0, take: 100 };

describe("fetchPlanningGroupMap", () => {
    test("resolves exclusive groups and flags invalid priority", async () => {
        const { ffo, imp, loc, none, deleted } = await seedGroupedRms();
        const map = await fetchPlanningGroupMap(prisma, [ffo.id, imp.id, loc.id, none.id, deleted.id]);
        expect(map.get(ffo.id)).toEqual({ group: "FFO", supplierPriorityValid: true });
        expect(map.get(imp.id)).toEqual({ group: "FP_IMPORT", supplierPriorityValid: true });
        expect(map.get(loc.id)).toEqual({ group: "FP_LOCAL", supplierPriorityValid: true });
        expect(map.get(none.id)).toEqual({ group: null, supplierPriorityValid: false });
        expect(map.get(deleted.id)).toEqual({ group: null, supplierPriorityValid: false });
    });
});

describe("fetchRmPlanningScope", () => {
    test("group filters never leak an invalid supplier", async () => {
        await seedGroupedRms();
        const ffoScope = await fetchRmPlanningScope(prisma, { ...base, search: RM_PREFIX, group: "FFO" });
        expect(ffoScope.rmIds.map((id) => id)).toHaveLength(1);
        const ffoMap = await fetchPlanningGroupMap(prisma, ffoScope.rmIds);
        expect(ffoMap.get(ffoScope.rmIds[0]!)?.group).toBe("FFO");

        const all = await fetchRmPlanningScope(prisma, { ...base, search: RM_PREFIX });
        const allGroups = await fetchPlanningGroupMap(prisma, all.rmIds);
        // Invalid rows are in All but in no group.
        expect(all.total).toBe(5);
        expect([...allGroups.values()].filter((info) => info.group === null)).toHaveLength(2);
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
