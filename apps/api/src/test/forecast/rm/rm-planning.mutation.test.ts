import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
    resetPlanningOverride,
    savePlanningOverride,
    setPlanningHorizon,
    setPlanningVisibility,
} from "../../../modules/application/forecast/rm/internal/rm-planning.mutation.shared.js";

const ACTOR = "rm-planning-mutation@test.local";
const RM_PREFIX = "RMMT-";
const PERIOD = { month: 12, year: 2026 };

async function cleanup(): Promise<void> {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: "RMMT group" } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createRm(suffix: string, options: { isOthers?: boolean } = {}) {
    return prisma.rawMaterial.create({
        data: {
            barcode: `${RM_PREFIX}${suffix}`,
            slug: `${RM_PREFIX}${suffix}`.toLowerCase(),
            name: `RM ${suffix}`,
            is_others: options.isOthers ?? false,
        },
    });
}

async function finalize(rmId: string) {
    await prisma.rMForecast.create({
        data: {
            rm_id: rmId, month: PERIOD.month, year: PERIOD.year, status: "FINALIZED",
            base_forecast: new Prisma.Decimal(0), final_forecast: new Prisma.Decimal(0),
            forecast_for: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
            generated_in: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
        },
    });
}

describe("setPlanningHorizon", () => {
    test("updates horizon atomically and rejects an unknown RM without partial writes", async () => {
        const a = await createRm("H-A");
        const b = await createRm("H-B");
        const result = await setPlanningHorizon(
            prisma,
            { rm_slugs: [a.slug, b.slug], total_need_horizon: 6 },
            ACTOR,
        );
        expect(result.count).toBe(2);
        const params = await prisma.rawMaterialForecastParam.findMany({ where: { rm_id: { in: [a.id, b.id] } } });
        expect(params.map((p) => p.total_need_horizon)).toEqual([6, 6]);

        await expect(
            setPlanningHorizon(prisma, { rm_slugs: [a.slug, "rm-tidak-ada"], total_need_horizon: 3 }, ACTOR),
        ).rejects.toThrow();
        const after = await prisma.rawMaterialForecastParam.findMany({ where: { rm_id: { in: [a.id, b.id] } } });
        expect(after.map((p) => p.total_need_horizon)).toEqual([6, 6]);
    });

    test("rejects Others RM with a bad request and never creates a Work Order", async () => {
        const others = await createRm("H-OTHERS", { isOthers: true });
        await expect(
            setPlanningHorizon(prisma, { rm_slugs: [others.slug], total_need_horizon: 4 }, ACTOR),
        ).rejects.toThrow();
        expect(await prisma.rMWorkOrder.count({ where: { rm_id: others.id } })).toBe(0);
    });
});

describe("savePlanningOverride / resetPlanningOverride", () => {
    test("persists override zero distinctly and reset removes only the override", async () => {
        const rm = await createRm("O-ZERO");
        await savePlanningOverride(prisma, { rm_slug: rm.slug, month: PERIOD.month, year: PERIOD.year, quantity: 0 }, ACTOR);
        const row = await prisma.rMNeedOverride.findUniqueOrThrow({
            where: { rm_id_month_year: { rm_id: rm.id, month: PERIOD.month, year: PERIOD.year } },
        });
        expect(Number(row.quantity)).toBe(0);

        await resetPlanningOverride(prisma, { rm_slug: rm.slug, month: PERIOD.month, year: PERIOD.year }, ACTOR);
        expect(await prisma.rMNeedOverride.count({ where: { rm_id: rm.id } })).toBe(0);
        // Reset is idempotent.
        await resetPlanningOverride(prisma, { rm_slug: rm.slug, month: PERIOD.month, year: PERIOD.year }, ACTOR);
    });

    test("rejects create/update/reset on a finalized period", async () => {
        const rm = await createRm("O-FIN");
        await finalize(rm.id);
        await expect(
            savePlanningOverride(prisma, { rm_slug: rm.slug, month: PERIOD.month, year: PERIOD.year, quantity: 5 }, ACTOR),
        ).rejects.toThrow();
        await expect(
            resetPlanningOverride(prisma, { rm_slug: rm.slug, month: PERIOD.month, year: PERIOD.year }, ACTOR),
        ).rejects.toThrow();
    });

    test("a member override is rejected while the anchor period is finalized, and the anchor lock does not block another group", async () => {
        const anchor = await createRm("G-ANCHOR");
        const member = await createRm("G-MEMBER");
        const outsider = await createRm("G-OUT");
        await prisma.rmAnchorGroup.create({
            data: {
                name: "RMMT group A", anchor_unit_label: "lembar", units_per_pack: 100,
                stock_per_anchor_unit: new Prisma.Decimal(1),
                items: { create: [
                    { rm_id: anchor.id, role: "ANCHOR" },
                    { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(10) },
                ] },
            },
        });
        await finalize(anchor.id);

        const body = { rm_slug: member.slug, month: PERIOD.month, year: PERIOD.year };
        await expect(savePlanningOverride(prisma, { ...body, quantity: 5 }, ACTOR)).rejects.toThrow("sudah di-finalize");
        await expect(resetPlanningOverride(prisma, body, ACTOR)).rejects.toThrow("sudah di-finalize");
        expect(await prisma.rMNeedOverride.count({ where: { rm_id: member.id } })).toBe(0);

        await savePlanningOverride(prisma, { rm_slug: outsider.slug, month: PERIOD.month, year: PERIOD.year, quantity: 5 }, ACTOR);
        expect(await prisma.rMNeedOverride.count({ where: { rm_id: outsider.id } })).toBe(1);
    });

    test("unknown RM is a not-found error", async () => {
        await expect(
            savePlanningOverride(prisma, { rm_slug: "rm-tidak-ada", month: PERIOD.month, year: PERIOD.year, quantity: 1 }, ACTOR),
        ).rejects.toThrow();
    });

    test("concurrent duplicate writes resolve without partial data", async () => {
        const rm = await createRm("O-RACE");
        const results = await Promise.allSettled([
            savePlanningOverride(prisma, { rm_slug: rm.slug, month: PERIOD.month, year: PERIOD.year, quantity: 10 }, ACTOR),
            savePlanningOverride(prisma, { rm_slug: rm.slug, month: PERIOD.month, year: PERIOD.year, quantity: 20 }, ACTOR),
        ]);
        // Serializable isolation may reject one writer; at least one succeeds and
        // the invariant is a single consistent row (never partial/duplicated).
        expect(results.some((result) => result.status === "fulfilled")).toBe(true);
        const rows = await prisma.rMNeedOverride.findMany({ where: { rm_id: rm.id } });
        expect(rows).toHaveLength(1);
        expect([10, 20]).toContain(Number(rows[0]!.quantity));
    });
});

describe("setPlanningVisibility", () => {
    test("hides RMs with and without a Work Order and leaves Work Orders untouched", async () => {
        const withWo = await createRm("V-WO");
        const withoutWo = await createRm("V-NOWO");
        const wo = await prisma.rMWorkOrder.create({
            data: { rm_id: withWo.id, month: PERIOD.month, year: PERIOD.year, quantity: new Prisma.Decimal(1250), status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
        });
        const body = { rm_slugs: [withWo.slug, withoutWo.slug], month: PERIOD.month, year: PERIOD.year };

        expect((await setPlanningVisibility(prisma, { ...body, hidden: true }, ACTOR)).count).toBe(2);
        // Idempotent: hiding again keeps one row per RM and period.
        expect((await setPlanningVisibility(prisma, { ...body, hidden: true }, ACTOR)).count).toBe(2);
        const rows = await prisma.rMPlanningVisibility.findMany({ where: { rm_id: { in: [withWo.id, withoutWo.id] } } });
        expect(rows).toHaveLength(2);
        expect(rows.every((row) => row.month === PERIOD.month && row.year === PERIOD.year && row.hidden_by === ACTOR)).toBe(true);
        const untouched = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } });
        expect(Number(untouched.quantity)).toBe(1250);
        expect(untouched.status).toBe("APPROVED");
        expect(untouched.version).toBe(wo.version);
        // No implicit Work Order was created for the RM without one.
        expect(await prisma.rMWorkOrder.count({ where: { rm_id: withoutWo.id } })).toBe(0);

        expect((await setPlanningVisibility(prisma, { ...body, hidden: false }, ACTOR)).count).toBe(2);
        expect(await prisma.rMPlanningVisibility.count({ where: { rm_id: { in: [withWo.id, withoutWo.id] } } })).toBe(0);
    });

    test("visibility is scoped to the requested period only", async () => {
        const rm = await createRm("V-PERIOD");
        await setPlanningVisibility(prisma, { rm_slugs: [rm.slug], month: 12, year: 2026, hidden: true }, ACTOR);
        await setPlanningVisibility(prisma, { rm_slugs: [rm.slug], month: 1, year: 2027, hidden: false }, ACTOR);
        const rows = await prisma.rMPlanningVisibility.findMany({ where: { rm_id: rm.id } });
        expect(rows.map((row) => `${row.year}-${row.month}`)).toEqual(["2026-12"]);
    });
});
