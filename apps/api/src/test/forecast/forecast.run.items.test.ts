import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { loadItemSalesHistory, runForecast } from "../../modules/application/forecast/internal/forecast.run.shared.js";
import { ITEM_FORECAST_ACTOR, itemForecastFixture, type FgItemInput } from "./fixtures/item-forecast.fixture.js";

// S8 run on FG items (docs/modules/forecast/fg-items README BR1, BR2, BR5, BR8; AC1, AC2, AC11).
const fixture = itemForecastFixture({ prefix: "FCRI-" });
const OLD_FG_CODE = "FCRI-OLDFG";
const START = { start_month: 1, start_year: 2027, horizon: 2 };
const ANCHOR = { year: 2026, month: 12 };

let previousSetting: { forecast_method: "MODEL" | "PERCENTAGE"; fg_forecast_active: boolean } | null = null;

async function cleanup() {
    await fixture.cleanup();
    await prisma.forecast.deleteMany({ where: { fg: { code: OLD_FG_CODE } } });
    await prisma.finishGood.deleteMany({ where: { code: OLD_FG_CODE } });
}

beforeAll(async () => {
    previousSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: { forecast_method: true, fg_forecast_active: true } });
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, forecast_method: "MODEL" },
        update: { forecast_method: "MODEL", fg_forecast_active: true },
    });
});
afterAll(async () => {
    await cleanup();
    if (previousSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: previousSetting });
    else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
});
beforeEach(cleanup);
afterEach(cleanup);

async function runnableItem(suffix: string, options: Omit<FgItemInput, "suffix"> = {}) {
    const item = await fixture.createFgItem({ suffix, ...options });
    const channel = await fixture.createChannel(suffix);
    await fixture.addIssuanceSeries(item.id, channel.id, ANCHOR, 14, 100);
    return item;
}

describe("AC1, BR1: the run plans ACTIVE FG items that are not in Trash", () => {
    test("only the ACTIVE live item gets rows", async () => {
        const a = await runnableItem("A");
        const b = await runnableItem("B", { status: "NEW_LAUNCHING" });
        const c = await runnableItem("C", { status: "DISCONTINUE" });
        const d = await runnableItem("D", { deleted: true });

        const result = await runForecast(prisma, START, ITEM_FORECAST_ACTOR);

        expect(result).toMatchObject({ processed_fg_count: 1, processed_record_count: 2, skipped_fg_count: 0 });
        const rows = await prisma.forecast.findMany({ where: { item_id: { in: [a.id, b.id, c.id, d.id] } } });
        expect(rows.map((row) => row.item_id)).toEqual([a.id, a.id]);
        expect(rows.every((row) => row.item_type === "FG" && row.fg_id === null)).toBe(true);
        // One safety row per month of the horizon.
        expect(await prisma.fGSafetyStock.count({ where: { item_id: a.id, item_type: "FG", fg_id: null } })).toBe(2);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: { in: [b.id, c.id, d.id] } } })).toBe(0);
    });

    test("an item without issuance in the anchor month is skipped and named by its SKU", async () => {
        const item = await fixture.createFgItem({ suffix: "NOANCHOR" });

        const result = await runForecast(prisma, START, ITEM_FORECAST_ACTOR);

        expect(result).toMatchObject({ processed_fg_count: 0, skipped_fg_count: 1, skipped_items: [item.sku] });
        expect(result.skipped_details).toEqual([{ sku: item.sku, reason: "NO_ANCHOR_ISSUANCE" }]);
    });

    test("a targeted run plans one item only", async () => {
        const a = await runnableItem("T1");
        const other = await runnableItem("T2");

        const result = await runForecast(prisma, { ...START, item_id: a.id }, ITEM_FORECAST_ACTOR);

        expect(result.processed_fg_count).toBe(1);
        expect(await prisma.forecast.count({ where: { item_id: a.id } })).toBe(2);
        expect(await prisma.forecast.count({ where: { item_id: other.id } })).toBe(0);
    });

    test("a targeted run of an unknown, non-FG, or not ACTIVE item answers 404", async () => {
        const launching = await runnableItem("NL", { status: "NEW_LAUNCHING" });
        const rm = await prisma.item.create({
            data: {
                sku: "FCRI-RM", type: "RM", name: "FCRI RM", updated_by: ITEM_FORECAST_ACTOR,
                category_id: (await prisma.itemCategory.findFirstOrThrow({ where: { slug: "fcri-kategori" } })).id,
                unit_id: (await prisma.unit.findFirstOrThrow({ where: { slug: "fcri-unit" } })).id,
            },
        });

        for (const item_id of [crypto.randomUUID(), rm.id, launching.id]) {
            await expect(runForecast(prisma, { ...START, item_id }, ITEM_FORECAST_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        }
    });
});

describe("AC2, BR2: sales history is the item issuance summed over every channel", () => {
    test("2026-10 = 40 + 60 = 100; a month without a row is absent", async () => {
        const item = await fixture.createFgItem({ suffix: "H" });
        const one = await fixture.createChannel("1");
        const two = await fixture.createChannel("2");
        await fixture.addIssuance(item.id, one.id, { year: 2026, month: 10 }, 40);
        await fixture.addIssuance(item.id, two.id, { year: 2026, month: 10 }, 60);

        const history = await loadItemSalesHistory(prisma, [item.id], [{ year: 2026, month: 9 }, { year: 2026, month: 10 }]);

        expect(Object.fromEntries(history)).toEqual({ [`${item.id}|2026|10`]: 100 });
    });

    test("the read is one statement for any number of items", async () => {
        const item = await fixture.createFgItem({ suffix: "H2" });
        let calls = 0;
        const counting = new Proxy(prisma, {
            get(target, prop, receiver) {
                if (prop === "itemIssuance") {
                    return new Proxy(target.itemIssuance, {
                        get(model, method, modelReceiver) {
                            if (method === "groupBy") return (...args: unknown[]) => { calls += 1; return (Reflect.get(model, method, modelReceiver) as (...a: unknown[]) => unknown).apply(model, args); };
                            return Reflect.get(model, method, modelReceiver);
                        },
                    });
                }
                return Reflect.get(target, prop, receiver);
            },
        }) as typeof prisma;

        await loadItemSalesHistory(counting, [item.id, "unknown-1", "unknown-2"], [{ year: 2026, month: 10 }]);

        expect(calls).toBe(1);
    });
});

describe("BR3: the run reads the live stock for every start month", () => {
    test("opening stock of the live GOOD balance feeds need_produce", async () => {
        const item = await runnableItem("S");
        const warehouse = await fixture.createWarehouse("s");
        await fixture.setWarehouseStock(item.id, warehouse.id, 1_000_000);

        await runForecast(prisma, { ...START, item_id: item.id }, ITEM_FORECAST_ACTOR);

        const first = await prisma.forecast.findFirstOrThrow({ where: { item_id: item.id, month: 1, year: 2027 } });
        expect(Number(first.need_produce)).toBe(0);
    });
});

describe("AC11, BR8: a FINALIZED row is kept", () => {
    test("a run for the same month does not change a FINALIZED item row", async () => {
        const item = await runnableItem("F");
        await runForecast(prisma, { ...START, item_id: item.id }, ITEM_FORECAST_ACTOR);
        await prisma.forecast.updateMany({ where: { item_id: item.id, month: 1, year: 2027 }, data: { status: "FINALIZED", final_forecast: 12345 } });

        await runForecast(prisma, { ...START, item_id: item.id }, ITEM_FORECAST_ACTOR);

        const kept = await prisma.forecast.findFirstOrThrow({ where: { item_id: item.id, month: 1, year: 2027 } });
        expect(kept.status).toBe("FINALIZED");
        expect(Number(kept.final_forecast)).toBe(12345);
    });
});

describe("BR5: an old fg_id row stays unchanged", () => {
    test("a run neither reads, locks, nor writes the row of an old FG", async () => {
        await runnableItem("O");
        const fg = await prisma.finishGood.create({ data: { code: OLD_FG_CODE, slug: OLD_FG_CODE.toLowerCase(), name: "Old FG", updated_by: ITEM_FORECAST_ACTOR } });
        const old = await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2027, base_forecast: 7, final_forecast: 7, status: "FINALIZED",
                forecast_for: new Date(Date.UTC(2027, 0, 1)), generated_in: new Date(Date.UTC(2026, 11, 1)),
            },
        });

        await runForecast(prisma, START, ITEM_FORECAST_ACTOR);

        const after = await prisma.forecast.findMany({ where: { fg_id: fg.id } });
        expect(after).toHaveLength(1);
        expect(after[0]).toEqual(old);
        expect(await prisma.forecast.count({ where: { item_id: { not: null }, fg_id: { not: null } } })).toBe(0);
    });

    test("an old FINALIZED row does not freeze a month of the item run", async () => {
        const item = await runnableItem("O2");
        const fg = await prisma.finishGood.create({ data: { code: OLD_FG_CODE, slug: OLD_FG_CODE.toLowerCase(), name: "Old FG", updated_by: ITEM_FORECAST_ACTOR } });
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 2, year: 2027, base_forecast: 7, final_forecast: 7, status: "FINALIZED", is_others_snapshot: false,
                forecast_for: new Date(Date.UTC(2027, 1, 1)), generated_in: new Date(Date.UTC(2026, 11, 1)),
            },
        });

        await runForecast(prisma, { ...START, item_id: item.id }, ITEM_FORECAST_ACTOR);

        expect(await prisma.forecast.count({ where: { item_id: item.id } })).toBe(2);
    });
});

// AB2, L381: the period advisory lock. A held exclusive lock (finalize) makes the run wait, and a FINALIZED item month takes no new row.
describe("held period lock: a run waiting behind finalize inserts nothing into the finalized month", () => {
    test("the run stays pending while the lock is held, then skips the frozen month", async () => {
        const finalized = await fixture.createFgItem({ suffix: "RF" });
        await prisma.forecast.create({
            data: {
                item_id: finalized.id, item_type: "FG", month: 3, year: 2026, base_forecast: 10, final_forecast: 10, status: "FINALIZED",
                is_others_snapshot: false, forecast_for: new Date(Date.UTC(2026, 2, 1)), generated_in: new Date(Date.UTC(2026, 1, 1)),
            },
        });
        const newcomer = await fixture.createFgItem({ suffix: "RN" });
        const channel = await fixture.createChannel("RN");
        await fixture.addIssuanceSeries(newcomer.id, channel.id, { year: 2026, month: 2 }, 14, 100);

        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
        const holder = await pool.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT pg_advisory_xact_lock(hashtext('forecast_fg_period'), $1)", [2026 * 12 + 2]);
            let settled = false;
            const pending = runForecast(
                prisma,
                { item_id: newcomer.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" },
                ITEM_FORECAST_ACTOR,
            ).finally(() => { settled = true; });
            await Bun.sleep(300);
            expect(settled).toBe(false);
            await holder.query("COMMIT");
            await pending;
        } finally {
            holder.release();
            await pool.end();
        }

        expect(await prisma.forecast.count({ where: { item_id: newcomer.id } })).toBe(0);
    });
});
