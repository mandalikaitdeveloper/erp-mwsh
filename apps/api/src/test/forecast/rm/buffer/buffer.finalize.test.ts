import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import * as bufferService from "../../../../modules/application/forecast/rm/buffer/buffer.service.js";
import {
    finalizeForecastRmPeriod,
    unfinalizeForecastRmPeriod,
} from "../../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import { getForecastRm } from "../../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";

// Finalize and unfinalize snapshot the buffer on item rows (S3b-1 T11, BR3, BR20). The AA4 full cycle reads the list in RM_ENGINE
// mode (S3b-2 T13; copy of the old test: /tmp/item-s3b2-rm-engine/s3b2-restore/buffer/buffer.finalize.test.ts).
const PREFIX = "RMBF-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "buffer-finalize@test.local";
// A period far from the other suites: finalize acts on every row of its month and year.
const PERIOD = { month: 12, year: 2030 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

async function cleanup(): Promise<void> {
    await prisma.rMForecast.deleteMany({ where: { month: PERIOD.month, year: PERIOD.year, item_id: { not: null } } });
    await fixture.cleanup();
    await prisma.rmForecastBuffer.deleteMany({});
}
beforeEach(cleanup);
afterEach(cleanup);

const seedBuffer = (percentage: number, name = "Normal", isActive = true) =>
    prisma.rmForecastBuffer.create({
        data: { name, name_key: name.toLowerCase(), percentage, is_active: isActive, created_by: "t", updated_by: "t" },
    });

async function seedRows(count: number, status: "DRAFT" | "ADJUSTED" = "DRAFT") {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
        const rm = await fixture.createRm({ sku: `${PREFIX}${index}` });
        await prisma.rMForecast.create({
            data: {
                item_id: rm.id, item_type: "RM", month: PERIOD.month, year: PERIOD.year,
                base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1200),
                status, is_actionable: true,
                forecast_for: monthDate(PERIOD.month, PERIOD.year), generated_in: monthDate(PERIOD.month, PERIOD.year),
            },
        });
        ids.push(rm.id);
    }
    return ids;
}

const snapshots = async () => {
    const rows = await prisma.rMForecast.findMany({ where: { month: PERIOD.month, year: PERIOD.year, item_id: { not: null } } });
    return rows.map((row) => ({ status: row.status, snapshot: row.buffer_percentage_snapshot?.toNumber() ?? null }));
};

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

describe("finalize and unfinalize snapshot the buffer", () => {
    test("AA5: finalize with buffer 15% stores 15 on every finalized row", async () => {
        await seedBuffer(15);
        await seedRows(2);
        const result = await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        expect(result.count).toBe(2);
        expect(await snapshots()).toEqual([
            { status: "FINALIZED", snapshot: 15 },
            { status: "FINALIZED", snapshot: 15 },
        ]);
    });

    test("AA5: finalize with no active buffer stores null", async () => {
        await seedBuffer(15, "Idle", false);
        await seedRows(2);
        await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        expect(await snapshots()).toEqual([
            { status: "FINALIZED", snapshot: null },
            { status: "FINALIZED", snapshot: null },
        ]);
    });

    test("AA5: unfinalize clears the snapshot and the status goes back", async () => {
        await seedBuffer(15);
        await seedRows(2);
        await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        const result = await unfinalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        expect(result.count).toBe(2);
        expect(await snapshots()).toEqual([
            { status: "DRAFT", snapshot: null },
            { status: "DRAFT", snapshot: null },
        ]);
    });

    test("a row that is already FINALIZED keeps its snapshot on a second finalize", async () => {
        const buffer = await seedBuffer(15);
        await seedRows(1);
        await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        await prisma.rmForecastBuffer.update({ where: { id: buffer.id }, data: { percentage: 40 } });
        const again = await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        expect(again.count).toBe(0);
        expect(await snapshots()).toEqual([{ status: "FINALIZED", snapshot: 15 }]);
    });

    test("AA4 full cycle: finalized M1 keeps 10, DRAFT M2 follows 20, unfinalize moves M1 to 20", async () => {
        const buffer = await seedBuffer(10);
        const [itemId] = await seedRows(1);
        await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        await prisma.rMForecast.create({
            data: {
                item_id: itemId!, item_type: "RM", month: 1, year: PERIOD.year + 1,
                base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1200),
                status: "DRAFT", is_actionable: false,
                forecast_for: monthDate(1, PERIOD.year + 1), generated_in: monthDate(1, PERIOD.year + 1),
            },
        });
        await bufferService.update(buffer.id, { percentage: 20 }, ACTOR);
        await fixture.pinSetting({ fgForecastActive: false });
        try {
            const read = () => getForecastRm(prisma, { start_month: PERIOD.month, start_year: PERIOD.year, horizon: 2, search: PREFIX });

            const before = (await read()).items[0]!;
            expect(before.monthly_data[0]!.final_forecast).toBe(1300);
            expect(before.monthly_data[0]!.buffer_percentage).toBe(10);
            expect(before.monthly_data[1]!.final_forecast).toBe(1400);
            expect(before.monthly_data[1]!.buffer_percentage).toBe(20);
            expect(before.planning?.monthly.map((month) => month.source_need)).toEqual([1300, 1400]);

            await unfinalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
            const after = (await read()).items[0]!;
            expect(after.monthly_data[0]!.final_forecast).toBe(1400);
            expect(after.monthly_data[0]!.buffer_percentage).toBe(20);
        } finally {
            await fixture.restoreSetting();
        }
    });

    test("AB6: raising or activating a buffer after finalize never moves a finalized month", async () => {
        const first = await seedBuffer(10, "First");
        await seedRows(1);
        await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        const second = await bufferService.create({ name: "Second", percentage: 500, is_active: true }, ACTOR);
        await bufferService.update(first.id, { percentage: 900 }, ACTOR);
        await bufferService.update(second.id, { is_active: true }, ACTOR);
        expect(await snapshots()).toEqual([{ status: "FINALIZED", snapshot: 10 }]);
    });

    test("AB7 (Pattern B): a buffer activated while finalize waits for the row locks is the snapshot", async () => {
        const old = await seedBuffer(10, "Old");
        const [rmId] = await seedRows(1);
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM rm_forecasts WHERE item_id = ${rmId!} AND month = ${PERIOD.month} AND year = ${PERIOD.year} FOR UPDATE`;
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;
        const baseline = await lockWaiters();
        const finalizing = finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);
        await waitUntil(async () => (await lockWaiters()) > baseline);
        // finalize holds nothing on the buffer table yet, so activation commits while it waits.
        await bufferService.create({ name: "New", percentage: 25, is_active: true }, ACTOR);
        release();
        await holder;
        await finalizing;
        expect(old.id).toBeGreaterThan(0);
        expect(await snapshots()).toEqual([{ status: "FINALIZED", snapshot: 25 }]);
        const active = await prisma.rmForecastBuffer.findFirstOrThrow({ where: { is_active: true } });
        expect(active.percentage.toNumber()).toBe(25);
    });
});
