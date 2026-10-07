import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import {
    findFrozenMonths,
    lockForecastMonthsExclusive,
    lockForecastMonthsShared,
} from "../../modules/application/forecast/internal/forecast.period-lock.shared.js";
import {
    detail,
    exportCsv,
    finalize,
    finalizeOthers,
    get,
    run,
    unfinalize,
    unfinalizeOthers,
    updateManual,
} from "../../modules/application/forecast/forecast.service.js";

const ACTOR = "forecast.freeze@test.local";
const PREFIX = "FC-FRZ-";
const CHANNEL = "FC_FRZ_CH";
const forecastFor = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

async function cleanup() {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: CHANNEL } });
}

beforeEach(cleanup);
afterEach(cleanup);

async function createFg(suffix: string, opts: { is_others?: boolean; safety?: number } = {}) {
    const fg = await prisma.finishGood.create({
        data: {
            code: `${PREFIX}${suffix}`,
            slug: `${PREFIX}${suffix}`.toLowerCase(),
            name: `Freeze ${suffix}`,
            is_others: opts.is_others ?? false,
            updated_by: ACTOR,
        },
    });
    await prisma.finishGoodForecastParam.create({
        data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: opts.safety ?? 0 },
    });
    return fg;
}

async function seedRow(
    fgId: string,
    month: number,
    year: number,
    gross: number,
    status: "DRAFT" | "FINALIZED" = "DRAFT",
    isOthersSnapshot: boolean | null = null,
) {
    await prisma.forecast.create({
        data: {
            fg_id: fgId,
            month,
            year,
            status,
            base_forecast: gross,
            final_forecast: gross,
            is_actionable: true,
            is_others_snapshot: isOthersSnapshot,
            forecast_for: forecastFor(year, month),
            generated_in: forecastFor(year, month),
        },
    });
}

describe("forecast period lock helper", () => {
    test("findFrozenMonths returns months having FINALIZED rows for the scope only", async () => {
        const general = await createFg("LOCK-GEN");
        const others = await createFg("LOCK-OTH", { is_others: true });
        await seedRow(general.id, 3, 2026, 10, "FINALIZED", false);
        await seedRow(others.id, 4, 2026, 10, "FINALIZED", true);
        await seedRow(general.id, 5, 2026, 10, "DRAFT");

        const frozen = await prisma.$transaction((tx) =>
            findFrozenMonths(tx, [{ month: 3, year: 2026 }, { month: 4, year: 2026 }, { month: 5, year: 2026 }], false),
        );
        expect([...frozen]).toEqual(["2026|3"]);

        const frozenOthers = await prisma.$transaction((tx) => findFrozenMonths(tx, [{ month: 4, year: 2026 }], true));
        expect([...frozenOthers]).toEqual(["2026|4"]);
    });

    test("exclusive lock blocks a shared lock on the same month until commit", async () => {
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
        const holder = await pool.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT pg_advisory_xact_lock(hashtext('forecast_fg_period'), $1)", [2026 * 12 + 2]);
            let done = false;
            const pending = prisma.$transaction(async (tx) => {
                await lockForecastMonthsShared(tx, [{ month: 3, year: 2026 }]);
                done = true;
            });
            await Bun.sleep(200);
            expect(done).toBe(false);
            await holder.query("COMMIT");
            await pending;
            expect(done).toBe(true);
        } finally {
            holder.release();
            await pool.end();
        }
    });

    test("exclusive helper is callable inside a transaction", async () => {
        await prisma.$transaction((tx) => lockForecastMonthsExclusive(tx, { month: 3, year: 2026 }));
    });
});

const listQuery = (search: string, isOthers = false) => ({
    search,
    start_month: 3,
    start_year: 2026,
    horizon: 2,
    page: 1,
    take: 25,
    is_others: isOthers,
});

describe("finalize captures the freeze snapshot", () => {
    test("finalize of a former horizon row stores the displayed Need Produce", async () => {
        const fg = await createFg("CAP-HORIZON");
        await seedRow(fg.id, 4, 2026, 100);
        await prisma.forecast.update({
            where: { fg_id_month_year: { fg_id: fg.id, month: 4, year: 2026 } },
            data: { is_actionable: false },
        });
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: "WH-1", period_month: forecastFor(2026, 4), qty: 30 },
        });
        await prisma.fGSafetyStock.create({ data: {
            fg_id: fg.id, month: 4, year: 2026, mean_absolute_error: 0,
            safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
        } });
        await finalize({ month: 4, year: 2026 }, ACTOR);
        const stored = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 4, year: 2026 } },
        });
        expect(Number(stored.need_produce)).toBe(70);
        const safety = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 4, year: 2026 } },
        });
        expect(Number(safety.need_produce)).toBe(70);
        expect((await detail(fg.slug, 4, 2026, 1)).need_produce).toBe(70);
    });

    test("General finalize stores is_others/safety snapshot and Need Produce from current stock", async () => {
        const fg = await createFg("CAP-GEN", { safety: 15 });
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: "WH-1", period_month: forecastFor(2026, 3), qty: 40 },
        });
        await seedRow(fg.id, 3, 2026, 100);
        await prisma.forecast.update({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
            data: { need_produce: 999 },
        });

        const result = await finalize({ month: 3, year: 2026 }, ACTOR);

        expect(result.count).toBe(1);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        expect(row.status).toBe("FINALIZED");
        expect(row.is_others_snapshot).toBe(false);
        expect(Number(row.safety_percentage_snapshot)).toBe(15);
        expect(Number(row.need_produce)).toBe(60);
    });

    test("Others finalize stores is_others_snapshot = true", async () => {
        const fg = await createFg("CAP-OTH", { is_others: true, safety: 5 });
        await seedRow(fg.id, 3, 2026, 20);

        await finalizeOthers({ month: 3, year: 2026 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        expect(row.is_others_snapshot).toBe(true);
        expect(Number(row.safety_percentage_snapshot)).toBe(5);
    });

    test("Unfinalize clears is_others_snapshot; Others unfinalize reopens a PENDING Others FG", async () => {
        const general = await createFg("UNF-GEN");
        const others = await createFg("UNF-OTH", { is_others: true });
        await seedRow(general.id, 3, 2026, 10);
        await seedRow(others.id, 3, 2026, 10);

        await finalizeOthers({ month: 3, year: 2026 }, ACTOR);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        await prisma.finishGood.update({ where: { id: others.id }, data: { status: "PENDING" } });

        expect((await unfinalizeOthers({ month: 3, year: 2026 }, ACTOR)).count).toBe(1);
        const reopened = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: others.id, month: 3, year: 2026 } },
        });
        expect(reopened.status).toBe("DRAFT");
        expect(reopened.is_others_snapshot).toBeNull();

        expect((await unfinalize({ month: 3, year: 2026 }, ACTOR)).count).toBe(1);
        const generalRow = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: general.id, month: 3, year: 2026 } },
        });
        expect(generalRow.is_others_snapshot).toBeNull();
    });
});

async function seedIssuance(fgId: string, throughYear: number, throughMonth: number) {
    const channel = await prisma.issuanceChannel.upsert({
        where: { code: CHANNEL },
        update: {},
        create: { code: CHANNEL, name: "Freeze", created_by: ACTOR },
    });
    for (let offset = 0; offset < 14; offset++) {
        const d = new Date(Date.UTC(throughYear, throughMonth - 1 - offset, 1));
        await prisma.fGIssuance.create({
            data: {
                fg_id: fgId,
                channel_id: channel.id,
                year: d.getUTCFullYear(),
                month: d.getUTCMonth() + 1,
                qty: 100 + offset,
                created_by: ACTOR,
            },
        });
    }
}

describe("frozen month rejects new rows", () => {
    test("Others propagation updates an existing DRAFT in a frozen month", async () => {
        const frozen = await createFg("OTH-PROP-FROZEN", { is_others: true });
        const editor = await createFg("OTH-PROP-EDITOR", { is_others: true });
        await seedRow(frozen.id, 5, 2026, 10);
        await seedRow(editor.id, 5, 2026, 20);
        await prisma.finishGood.update({ where: { id: editor.id }, data: { status: "PENDING" } });
        await finalizeOthers({ month: 5, year: 2026 }, ACTOR);
        await prisma.finishGood.update({ where: { id: editor.id }, data: { status: "ACTIVE" } });
        await updateManual({ fg_slug: editor.slug, month: 4, year: 2026, final_forecast: 50 }, ACTOR);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: editor.id, month: 5, year: 2026 } },
        });
        expect(row.status).toBe("DRAFT");
        expect(Number(row.base_forecast)).toBe(50);
    });

    test("run after finalize does not insert a new FG's M1 row but still updates M2", async () => {
        const finalized = await createFg("RUN-FIN");
        await seedIssuance(finalized.id, 2026, 2);
        await run(
            { fg_slug: finalized.slug, start_month: 3, start_year: 2026, horizon: 2, model_used: "SIMPLE_MOVING_AVERAGE" },
            ACTOR,
        );
        await finalize({ month: 3, year: 2026 }, ACTOR);

        const newcomer = await createFg("RUN-NEW");
        await seedIssuance(newcomer.id, 2026, 2);
        await prisma.fGIssuance.updateMany({ where: { fg_id: finalized.id }, data: { qty: 900 } });
        const aprilBefore = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: finalized.id, month: 4, year: 2026 } },
        });

        await run({ start_month: 3, start_year: 2026, horizon: 2, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        expect(await prisma.forecast.findUnique({
            where: { fg_id_month_year: { fg_id: newcomer.id, month: 3, year: 2026 } },
        })).toBeNull();
        expect(await prisma.forecast.findUnique({
            where: { fg_id_month_year: { fg_id: newcomer.id, month: 4, year: 2026 } },
        })).not.toBeNull();
        const aprilAfter = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: finalized.id, month: 4, year: 2026 } },
        });
        expect(Number(aprilAfter.base_forecast)).not.toBe(Number(aprilBefore.base_forecast));
    });

    test("Others manual edit creating a row in a frozen month returns 409; propagation skips frozen months", async () => {
        const frozen = await createFg("OTH-FROZEN", { is_others: true });
        await seedRow(frozen.id, 5, 2026, 10);
        await finalizeOthers({ month: 5, year: 2026 }, ACTOR);

        const editor = await createFg("OTH-EDIT", { is_others: true });
        await expect(
            updateManual({ fg_slug: editor.slug, month: 5, year: 2026, final_forecast: 50 }, ACTOR),
        ).rejects.toThrow("sudah di-finalize");

        await updateManual({ fg_slug: editor.slug, month: 4, year: 2026, final_forecast: 50 }, ACTOR);
        expect(await prisma.forecast.findUnique({
            where: { fg_id_month_year: { fg_id: editor.id, month: 5, year: 2026 } },
        })).toBeNull();
        expect(await prisma.forecast.findUnique({
            where: { fg_id_month_year: { fg_id: editor.id, month: 6, year: 2026 } },
        })).not.toBeNull();
    });

    test("run waiting behind finalize inserts nothing into the finalized month", async () => {
        const finalized = await createFg("RACE-FIN");
        await seedRow(finalized.id, 3, 2026, 10, "FINALIZED", false);
        const newcomer = await createFg("RACE-NEW");
        await seedIssuance(newcomer.id, 2026, 2);

        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
        const holder = await pool.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT pg_advisory_xact_lock(hashtext('forecast_fg_period'), $1)", [2026 * 12 + 2]);
            const pending = run(
                { fg_slug: newcomer.slug, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" },
                ACTOR,
            );
            await Bun.sleep(300);
            await holder.query("COMMIT");
            await pending;
        } finally {
            holder.release();
            await pool.end();
        }
        expect(await prisma.forecast.findUnique({
            where: { fg_id_month_year: { fg_id: newcomer.id, month: 3, year: 2026 } },
        })).toBeNull();
    });
});

describe("finalized period view is frozen", () => {
    test.each([false, true])("captured tab %s excludes the FG from the live opposite tab", async (isOthers) => {
        const fg = await createFg(`VIEW-MOVE-${isOthers}`, { is_others: isOthers });
        await seedRow(fg.id, 3, 2026, 10);
        if (isOthers) await finalizeOthers({ month: 3, year: 2026 }, ACTOR);
        else await finalize({ month: 3, year: 2026 }, ACTOR);
        await prisma.finishGood.update({ where: { id: fg.id }, data: { is_others: !isOthers } });
        expect((await get(listQuery(fg.code, isOthers))).total).toBe(1);
        for (const filter of [{}, { status: "FINALIZED" as const }, { sortBy: "need_produce" as const }]) {
            const opposite = await get({ ...listQuery(fg.code, !isOthers), ...filter });
            expect(opposite.total).toBe(0);
            expect(opposite.items).toEqual([]);
        }
        const csv = (await exportCsv({ ...listQuery(fg.code, !isOthers) })).toString("utf8");
        expect(csv).not.toContain(fg.code);
    });

    test("master changes after finalize keep FG in the same tab with same M1, Need Produce and safety", async () => {
        const fg = await createFg("VIEW-GEN", { safety: 10 });
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: "WH-1", period_month: forecastFor(2026, 3), qty: 30 },
        });
        await seedRow(fg.id, 3, 2026, 100);
        await seedRow(fg.id, 4, 2026, 80);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        const before = (await get(listQuery(fg.code))).items[0]!;

        await prisma.finishGood.update({
            where: { id: fg.id },
            data: { status: "DISCONTINUE", is_others: true, deleted_at: new Date() },
        });
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: fg.id },
            data: { safety_percentage: 99 },
        });

        const general = await get(listQuery(fg.code));
        expect(general.total).toBe(1);
        const after = general.items[0]!;
        expect(after.monthly_data[0]).toEqual(before.monthly_data[0]);
        expect(after.need_produce).toBe(before.need_produce);
        expect(after.need_produce).toBe(70);
        expect(after.safety_percentage).toBe(10);
        expect((await get(listQuery(fg.code, true))).total).toBe(0);
        expect((await detail(fg.slug, 3, 2026, 2)).need_produce).toBe(70);
        const csv = (
            await exportCsv({ search: fg.code, start_month: 3, start_year: 2026, horizon: 2 })
        ).toString("utf8");
        expect(csv).toContain(fg.code);
    });

    test("frozen period lists only finalized FGs; new eligible FG is hidden", async () => {
        const fg = await createFg("VIEW-ONLY");
        await seedRow(fg.id, 3, 2026, 10);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        await createFg("VIEW-NEWBIE");

        const result = await get(listQuery(`${PREFIX}VIEW-`));
        expect(result.items.map((item) => item.fg_code)).toEqual([fg.code]);
        expect(result.period_finalized).toBe(true);
    });

    test("Others finalized FG made PENDING stays in Others tab", async () => {
        const fg = await createFg("VIEW-OTH", { is_others: true });
        await seedRow(fg.id, 3, 2026, 10);
        await finalizeOthers({ month: 3, year: 2026 }, ACTOR);
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "PENDING" } });

        const result = await get(listQuery(fg.code, true));
        expect(result.total).toBe(1);
        expect(result.period_finalized).toBe(true);
    });

    test("after unfinalize the period returns to live membership", async () => {
        const fg = await createFg("VIEW-REOPEN");
        await seedRow(fg.id, 3, 2026, 10);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "PENDING" } });

        await unfinalize({ month: 3, year: 2026 }, ACTOR);
        expect((await get(listQuery(fg.code))).total).toBe(0);
    });
});
