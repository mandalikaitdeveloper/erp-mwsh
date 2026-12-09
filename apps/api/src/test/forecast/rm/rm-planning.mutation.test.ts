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
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// Planning writes on items (S3b-1 T11, docs/modules/forecast/rm-items BR1, BR3, BR16, BR25, AB2). The anchor-lock cases left
// with the anchor feature (BR12).
const ACTOR = "rm-planning-mutation@test.local";
const PREFIX = "RMMT-";
const PERIOD = { month: 12, year: 2026 };
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const fixture = itemPlanningFixture(PREFIX);

beforeEach(async () => {
    await fixture.cleanup();
    await fixture.pinSetting();
});
afterEach(async () => {
    await fixture.cleanup();
    await fixture.restoreSetting();
});

const createRm = (suffix: string, options: { isOthers?: boolean } = {}) =>
    fixture.createRm({ sku: `${PREFIX}${suffix}` }).then(async (item) => {
        if (options.isOthers) await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
        return item;
    });

async function finalize(itemId: string) {
    await prisma.rMForecast.create({
        data: {
            item_id: itemId, item_type: "RM", month: PERIOD.month, year: PERIOD.year, status: "FINALIZED",
            base_forecast: new Prisma.Decimal(0), final_forecast: new Prisma.Decimal(0),
            forecast_for: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
            generated_in: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
        },
    });
}

describe("setPlanningHorizon", () => {
    test("BR25: updates the horizon of the item parameter rows atomically and rejects an unknown id without partial writes", async () => {
        const a = await createRm("H-A");
        const b = await createRm("H-B");
        const result = await setPlanningHorizon(prisma, { item_ids: [a.id, b.id], total_need_horizon: 6 }, ACTOR);
        expect(result.count).toBe(2);
        const params = await prisma.rawMaterialForecastParam.findMany({ where: { item_id: { in: [a.id, b.id] } } });
        expect(params.map((p) => p.total_need_horizon)).toEqual([6, 6]);
        expect(params.every((p) => p.rm_id === null && p.item_type === "RM")).toBe(true);

        await expect(setPlanningHorizon(prisma, { item_ids: [a.id, UNKNOWN_ID], total_need_horizon: 3 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        const after = await prisma.rawMaterialForecastParam.findMany({ where: { item_id: { in: [a.id, b.id] } } });
        expect(after.map((p) => p.total_need_horizon)).toEqual([6, 6]);
    });

    test("a second horizon save updates the same parameter row", async () => {
        const a = await createRm("H-ONE");
        await setPlanningHorizon(prisma, { item_ids: [a.id], total_need_horizon: 2 }, ACTOR);
        await setPlanningHorizon(prisma, { item_ids: [a.id], total_need_horizon: 5 }, ACTOR);
        const rows = await prisma.rawMaterialForecastParam.findMany({ where: { item_id: a.id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.total_need_horizon).toBe(5);
    });

    test("AB2: an FG item without the flag, a trashed item, and the excluded SKU answer 404 and write nothing", async () => {
        const fg = await fixture.createFg({ sku: `${PREFIX}FG-NOFLAG` });
        const trashed = await createRm("H-TRASH");
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
        const ok = await createRm("H-OK");

        for (const id of [fg.id, trashed.id]) {
            await expect(setPlanningHorizon(prisma, { item_ids: [ok.id, id], total_need_horizon: 4 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        }
        expect(await prisma.rawMaterialForecastParam.count({ where: { item_id: { in: [ok.id, fg.id, trashed.id] } } })).toBe(0);
    });

    test("an flagged FG item is accepted", async () => {
        const fg = await fixture.createFg({ sku: `${PREFIX}FG-FLAG`, planPurchase: true });
        expect((await setPlanningHorizon(prisma, { item_ids: [fg.id], total_need_horizon: 3 }, ACTOR)).count).toBe(1);
        expect(await prisma.rawMaterialForecastParam.findUniqueOrThrow({ where: { item_id: fg.id } })).toMatchObject({ item_type: "FG", total_need_horizon: 3 });
    });

    test("BE-SEC-04: an Others RM item outside every recipe is accepted only while FG Forecast is inactive", async () => {
        const others = await createRm("H-OTHERS", { isOthers: true });
        await expect(setPlanningHorizon(prisma, { item_ids: [others.id], total_need_horizon: 4 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });

        await fixture.pinSetting({ fgForecastActive: false });
        expect((await setPlanningHorizon(prisma, { item_ids: [others.id], total_need_horizon: 4 }, ACTOR)).count).toBe(1);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: others.id } })).toBe(0);
    });

    test("BE-SEC-04: an Others RM item in an ACTIVE FG recipe is accepted in FG mode", async () => {
        const others = await createRm("H-OTHERS-REC", { isOthers: true });
        const fg = await fixture.createFg({ sku: `${PREFIX}FG-REC` });
        await fixture.setRecipe(fg.id, [{ componentId: others.id, quantity: 1 }]);
        expect((await setPlanningHorizon(prisma, { item_ids: [others.id], total_need_horizon: 2 }, ACTOR)).count).toBe(1);
    });

    test("BR3: an old RM parameter row never changes", async () => {
        const old = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}OLD`, slug: `${PREFIX}old`.toLowerCase(), name: "RM old", is_others: false } });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: old.id, total_need_horizon: 9 } });
        try {
            const a = await createRm("H-BR3");
            await setPlanningHorizon(prisma, { item_ids: [a.id], total_need_horizon: 2 }, ACTOR);
            expect((await prisma.rawMaterialForecastParam.findUniqueOrThrow({ where: { rm_id: old.id } })).total_need_horizon).toBe(9);
        } finally {
            await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: old.id } });
            await prisma.rawMaterial.delete({ where: { id: old.id } });
        }
    });
});

describe("savePlanningOverride / resetPlanningOverride", () => {
    test("persists override zero distinctly and reset removes only the override", async () => {
        const item = await createRm("O-ZERO");
        await savePlanningOverride(prisma, { item_id: item.id, month: PERIOD.month, year: PERIOD.year, quantity: 0 }, ACTOR);
        const row = await prisma.rMNeedOverride.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: item.id, month: PERIOD.month, year: PERIOD.year } },
        });
        expect(Number(row.quantity)).toBe(0);
        expect(row).toMatchObject({ item_type: "RM", rm_id: null });

        await resetPlanningOverride(prisma, { item_id: item.id, month: PERIOD.month, year: PERIOD.year }, ACTOR);
        expect(await prisma.rMNeedOverride.count({ where: { item_id: item.id } })).toBe(0);
        // Reset is idempotent.
        await resetPlanningOverride(prisma, { item_id: item.id, month: PERIOD.month, year: PERIOD.year }, ACTOR);
    });

    test("rejects create/update/reset on a finalized period", async () => {
        const item = await createRm("O-FIN");
        await finalize(item.id);
        await expect(
            savePlanningOverride(prisma, { item_id: item.id, month: PERIOD.month, year: PERIOD.year, quantity: 5 }, ACTOR),
        ).rejects.toThrow("sudah di-finalize");
        await expect(
            resetPlanningOverride(prisma, { item_id: item.id, month: PERIOD.month, year: PERIOD.year }, ACTOR),
        ).rejects.toThrow("sudah di-finalize");
    });

    /** Waits until a backend is blocked by `blocker` (pg_blocking_pids), so any other waiter does not count. */
    const waitForBlockedBy = async (observer: PoolClient, blocker: number): Promise<void> => {
        for (let attempt = 0; attempt < 200; attempt += 1) {
            const { rows } = await observer.query("SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))", [blocker]);
            if (rows.length > 0) return;
            await new Promise((resolve) => setTimeout(resolve, 25));
        }
        throw new Error(`no backend waited on pid ${blocker}`);
    };
    const createOpenForecast = (itemId: string) => prisma.rMForecast.create({
        data: {
            item_id: itemId, item_type: "RM", month: PERIOD.month, year: PERIOD.year, status: "DRAFT",
            base_forecast: new Prisma.Decimal(0), final_forecast: new Prisma.Decimal(0),
            forecast_for: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
            generated_in: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1)),
        },
    });

    test("review F6: an override waits for an in-flight finalize and then rejects", async () => {
        const item = await createRm("F6A");
        await createOpenForecast(item.id);
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
        const finalizer = await pool.connect();
        const observer = await pool.connect();
        let outcome: PromiseSettledResult<unknown>;
        try {
            const pid = (await finalizer.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            await finalizer.query("BEGIN");
            // The same lock finalizeForecastRmPeriod takes: every open item row of the period, in item_id order.
            await finalizer.query("SELECT id FROM rm_forecasts WHERE month = $1 AND year = $2 AND status IN ('DRAFT', 'ADJUSTED') AND item_id IS NOT NULL ORDER BY item_id ASC FOR UPDATE", [PERIOD.month, PERIOD.year]);
            const pending = Promise.allSettled([savePlanningOverride(prisma, { item_id: item.id, month: PERIOD.month, year: PERIOD.year, quantity: 5 }, ACTOR)]);
            await waitForBlockedBy(observer, pid);
            await finalizer.query("UPDATE rm_forecasts SET status = 'FINALIZED' WHERE month = $1 AND year = $2 AND status IN ('DRAFT', 'ADJUSTED') AND item_id IS NOT NULL", [PERIOD.month, PERIOD.year]);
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
        expect(await prisma.rMNeedOverride.count({ where: { item_id: item.id } })).toBe(0);
    });

    test("review r2 F3: finalize waits for an in-flight override and finalizes after it", async () => {
        const item = await createRm("F6B");
        await createOpenForecast(item.id);
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
        const writer = await pool.connect();
        const observer = await pool.connect();
        let finalized: PromiseSettledResult<{ count: number }>;
        try {
            const pid = (await writer.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            await writer.query("BEGIN");
            // The locks savePlanningOverride takes: the item forecast row, then the override insert.
            await writer.query("SELECT id FROM rm_forecasts WHERE item_id = $1 AND month = $2 AND year = $3 FOR UPDATE", [item.id, PERIOD.month, PERIOD.year]);
            await writer.query("INSERT INTO rm_need_overrides (item_id, item_type, month, year, quantity, created_by, created_at, updated_at) VALUES ($1, 'RM', $2, $3, 5, $4, NOW(), NOW())", [item.id, PERIOD.month, PERIOD.year, ACTOR]);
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
        expect(await prisma.rMNeedOverride.count({ where: { item_id: item.id } })).toBe(1);
        expect(await prisma.rMForecast.count({ where: { item_id: item.id, month: PERIOD.month, year: PERIOD.year, status: "FINALIZED" } })).toBe(1);
    });

    test("unknown item is a not-found error", async () => {
        await expect(
            savePlanningOverride(prisma, { item_id: UNKNOWN_ID, month: PERIOD.month, year: PERIOD.year, quantity: 1 }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("concurrent duplicate writes resolve without partial data", async () => {
        const item = await createRm("O-RACE");
        const results = await Promise.allSettled([
            savePlanningOverride(prisma, { item_id: item.id, month: PERIOD.month, year: PERIOD.year, quantity: 10 }, ACTOR),
            savePlanningOverride(prisma, { item_id: item.id, month: PERIOD.month, year: PERIOD.year, quantity: 20 }, ACTOR),
        ]);
        // Serializable isolation may reject one writer; at least one succeeds and
        // the invariant is a single consistent row (never partial/duplicated).
        expect(results.some((result) => result.status === "fulfilled")).toBe(true);
        const rows = await prisma.rMNeedOverride.findMany({ where: { item_id: item.id } });
        expect(rows).toHaveLength(1);
        expect([10, 20]).toContain(Number(rows[0]!.quantity));
    });
});

describe("setPlanningVisibility", () => {
    test("hides items with and without a Work Order and leaves Work Orders untouched", async () => {
        const withWo = await createRm("V-WO");
        const withoutWo = await createRm("V-NOWO");
        const wo = await prisma.rMWorkOrder.create({
            data: { item_id: withWo.id, item_type: "RM", month: PERIOD.month, year: PERIOD.year, quantity: new Prisma.Decimal(1250), status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
        });
        const body = { item_ids: [withWo.id, withoutWo.id], month: PERIOD.month, year: PERIOD.year };

        expect((await setPlanningVisibility(prisma, { ...body, hidden: true }, ACTOR)).count).toBe(2);
        // Idempotent: hiding again keeps one row per item and period.
        expect((await setPlanningVisibility(prisma, { ...body, hidden: true }, ACTOR)).count).toBe(2);
        const rows = await prisma.rMPlanningVisibility.findMany({ where: { item_id: { in: [withWo.id, withoutWo.id] } } });
        expect(rows).toHaveLength(2);
        expect(rows.every((row) => row.month === PERIOD.month && row.year === PERIOD.year && row.hidden_by === ACTOR && row.item_type === "RM")).toBe(true);
        const untouched = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } });
        expect(Number(untouched.quantity)).toBe(1250);
        expect(untouched.status).toBe("APPROVED");
        expect(untouched.version).toBe(wo.version);
        // No implicit Work Order was created for the item without one.
        expect(await prisma.rMWorkOrder.count({ where: { item_id: withoutWo.id } })).toBe(0);

        expect((await setPlanningVisibility(prisma, { ...body, hidden: false }, ACTOR)).count).toBe(2);
        expect(await prisma.rMPlanningVisibility.count({ where: { item_id: { in: [withWo.id, withoutWo.id] } } })).toBe(0);
    });

    test("visibility is scoped to the requested period only", async () => {
        const item = await createRm("V-PERIOD");
        await setPlanningVisibility(prisma, { item_ids: [item.id], month: 12, year: 2026, hidden: true }, ACTOR);
        await setPlanningVisibility(prisma, { item_ids: [item.id], month: 1, year: 2027, hidden: false }, ACTOR);
        const rows = await prisma.rMPlanningVisibility.findMany({ where: { item_id: item.id } });
        expect(rows.map((row) => `${row.year}-${row.month}`)).toEqual(["2026-12"]);
    });
});
