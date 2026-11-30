import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { Pool, type PoolClient } from "pg";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import {
    resetPlanningOverride,
    savePlanningOverride,
    setPlanningHorizon,
    setPlanningVisibility,
} from "../../../modules/application/forecast/rm/internal/rm-planning.mutation.shared.js";
import { finalizeForecastRmPeriod } from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import { restoreForecastSetting, snapshotForecastSetting } from "./forecast-setting.snapshot.js";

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

    test("PR #159: accepts an Others RM horizon and never creates a Work Order", async () => {
        // BE-SEC-04: an Others RM outside every recipe is accepted only while FG Forecast is inactive.
        // The settings singleton is saved before and restored after this test.
        const settingBefore = await snapshotForecastSetting();
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, fg_forecast_active: false },
            update: { fg_forecast_active: false },
        });
        try {
            const others = await createRm("H-OTHERS", { isOthers: true });
            const result = await setPlanningHorizon(prisma, { rm_slugs: [others.slug], total_need_horizon: 4 }, ACTOR);
            expect(result.count).toBe(1);
            const param = await prisma.rawMaterialForecastParam.findUniqueOrThrow({ where: { rm_id: others.id } });
            expect(param.total_need_horizon).toBe(4);
            expect(await prisma.rMWorkOrder.count({ where: { rm_id: others.id } })).toBe(0);
        } finally {
            await restoreForecastSetting(settingBefore);
        }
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

    // Review F6, r2 F3: both directions of override vs finalize, both id orders of anchor and member.
    const createOrderedGroup = async (tag: string, anchorFirst: boolean) => {
        const [first, second] = [await createRm(`${tag}-1`), await createRm(`${tag}-2`)];
        const [low, high] = first.id < second.id ? [first, second] : [second, first];
        const [anchor, member] = anchorFirst ? [low, high] : [high, low];
        await prisma.rmAnchorGroup.create({
            data: {
                name: `RMMT group ${tag}`, anchor_unit_label: "lembar", units_per_pack: 100,
                stock_per_anchor_unit: new Prisma.Decimal(1),
                items: { create: [
                    { rm_id: anchor.id, role: "ANCHOR" },
                    { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(10) },
                ] },
            },
        });
        for (const rm of [anchor, member]) {
            await prisma.rMForecast.create({
                data: {
                    rm_id: rm.id, month: PERIOD.month, year: PERIOD.year, status: "DRAFT",
                    base_forecast: new Prisma.Decimal(0), final_forecast: new Prisma.Decimal(0),
                    forecast_for: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
                    generated_in: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
                },
            });
        }
        return { anchor, member };
    };
    /** Waits until a backend is blocked by `blocker` (pg_blocking_pids), so any other waiter does not count. */
    const waitForBlockedBy = async (observer: PoolClient, blocker: number): Promise<void> => {
        for (let attempt = 0; attempt < 200; attempt += 1) {
            const { rows } = await observer.query("SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))", [blocker]);
            if (rows.length > 0) return;
            await new Promise((resolve) => setTimeout(resolve, 25));
        }
        throw new Error(`no backend waited on pid ${blocker}`);
    };

    test.each([true, false])("review F6: an override waits for an in-flight finalize and then rejects (anchor id first: %s)", async (anchorFirst) => {
        const { member } = await createOrderedGroup(`F6A${anchorFirst ? "a" : "m"}`, anchorFirst);
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
        const finalizer = await pool.connect();
        const observer = await pool.connect();
        let outcome: PromiseSettledResult<unknown>;
        try {
            const pid = (await finalizer.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            await finalizer.query("BEGIN");
            // The same lock finalizeForecastRmPeriod takes: every open row of the period, in rm_id order.
            await finalizer.query("SELECT id FROM rm_forecasts WHERE month = $1 AND year = $2 AND status IN ('DRAFT', 'ADJUSTED') ORDER BY rm_id ASC FOR UPDATE", [PERIOD.month, PERIOD.year]);
            const pending = Promise.allSettled([savePlanningOverride(prisma, { rm_slug: member.slug, month: PERIOD.month, year: PERIOD.year, quantity: 5 }, ACTOR)]);
            await waitForBlockedBy(observer, pid);
            await finalizer.query("UPDATE rm_forecasts SET status = 'FINALIZED' WHERE month = $1 AND year = $2 AND status IN ('DRAFT', 'ADJUSTED')", [PERIOD.month, PERIOD.year]);
            await finalizer.query("COMMIT");
            [outcome] = await pending;
        } finally {
            finalizer.release();
            observer.release();
            await pool.end();
        }
        expect(outcome.status).toBe("rejected");
        // Serializable isolation: the waiting writer sees the finalize either as FINALIZED or as a serialization
        // conflict; both are a 409 and nothing is written. A timeout or deadlock would not match.
        expect((outcome as PromiseRejectedResult).reason).toMatchObject({
            statusCode: 409,
            message: expect.stringMatching(/sudah di-finalize|sedang diproses request lain/),
        });
        expect(await prisma.rMNeedOverride.count({ where: { rm_id: member.id } })).toBe(0);
    });

    test.each([true, false])("review r2 F3: finalize waits for an in-flight override and finalizes after it (anchor id first: %s)", async (anchorFirst) => {
        const { anchor, member } = await createOrderedGroup(`F6B${anchorFirst ? "a" : "m"}`, anchorFirst);
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
        const writer = await pool.connect();
        const observer = await pool.connect();
        let finalized: PromiseSettledResult<{ count: number }>;
        try {
            const pid = (await writer.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            await writer.query("BEGIN");
            // The locks savePlanningOverride takes for a member: its own row and its anchor row, in id order.
            await writer.query("SELECT id FROM rm_forecasts WHERE rm_id = ANY($1) AND month = $2 AND year = $3 ORDER BY rm_id FOR UPDATE", [[anchor.id, member.id].sort(), PERIOD.month, PERIOD.year]);
            await writer.query("INSERT INTO rm_need_overrides (rm_id, month, year, quantity, created_by, created_at, updated_at) VALUES ($1, $2, $3, 5, $4, NOW(), NOW())", [member.id, PERIOD.month, PERIOD.year, ACTOR]);
            const pending = Promise.allSettled([finalizeForecastRmPeriod(prisma, { month: PERIOD.month, year: PERIOD.year }, ACTOR)]);
            await waitForBlockedBy(observer, pid);
            await writer.query("COMMIT");
            [finalized] = await pending;
        } finally {
            writer.release();
            observer.release();
            await pool.end();
        }
        expect(finalized.status).toBe("fulfilled");
        expect(await prisma.rMNeedOverride.count({ where: { rm_id: member.id } })).toBe(1);
        expect(await prisma.rMForecast.count({ where: { rm_id: { in: [anchor.id, member.id] }, month: PERIOD.month, year: PERIOD.year, status: "FINALIZED" } })).toBe(2);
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
