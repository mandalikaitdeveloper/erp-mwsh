import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import * as rmForecastService from "../../../../modules/application/forecast/rm/rm-forecast.service.js";
import { getForecastRm } from "../../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { bufferedItemNeedProduceSql } from "../../../../modules/application/forecast/rm/buffer/buffer.read.shared.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";

// need_produce sort and report cells with a buffer (buffer apply BA10, AA10, AA13, BR26 of docs/modules/forecast/rm-items) on
// items. FG Forecast active: the order follows the FG BOM need and the buffer does not change it. FG Forecast inactive
// (RM_ENGINE): the order follows the buffered `need_produce`. The copy at 707b0ae79 is
// /tmp/item-s3b2-rm-engine/s3b2-restore/buffer/buffer.sort.test.ts (N5).
const PREFIX = "RMBS-";
const ANCHOR = { month: 10, year: 2026 };
const fixture = itemPlanningFixture(PREFIX);
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

beforeEach(async () => {
    await prisma.rmForecastBuffer.deleteMany({});
    await fixture.cleanup();
    await fixture.pinSetting({ fgForecastActive: false });
});
afterEach(async () => {
    await prisma.rmForecastBuffer.deleteMany({});
    await fixture.cleanup();
    await fixture.restoreSetting();
});

const seedBuffer = (percentage: number) =>
    prisma.rmForecastBuffer.create({ data: { name: "Normal", name_key: "normal", percentage, is_active: true, created_by: "t", updated_by: "t" } });

async function seedItem(suffix: string, input: { base: number; final: number; stock: number; stored?: number; others?: boolean }) {
    const item = await fixture.createRm({ sku: `${PREFIX}${suffix}` });
    if (input.others) await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
    await prisma.rMForecast.create({
        data: {
            item_id: item.id, item_type: "RM", month: ANCHOR.month, year: ANCHOR.year,
            base_forecast: new Prisma.Decimal(input.base), final_forecast: new Prisma.Decimal(input.final),
            status: "DRAFT", is_actionable: true, need_produce: new Prisma.Decimal(input.stored ?? 0),
            forecast_for: monthDate(ANCHOR.month, ANCHOR.year), generated_in: monthDate(ANCHOR.month, ANCHOR.year),
        },
    });
    if (input.stock > 0) await fixture.setStock(item.id, "RM", input.stock);
    return item;
}

const query = (extra: Record<string, unknown> = {}) => ({ start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2, search: PREFIX, ...extra });
const skus = (items: Array<{ sku: string }>) => items.map((item) => item.sku);

// AA13: stored need 0 for both, buffered need A = 50, B = 80.
async function seedAA13(others = false) {
    await seedItem("A", { base: 1000, final: 1000, stock: 1050, others });
    await seedItem("B", { base: 1000, final: 1000, stock: 1020, others });
}

describe("need_produce sort follows the buffered value (BA10)", () => {
    test("AA13 regular list: desc puts B (80) before A (50), asc the reverse", async () => {
        await seedBuffer(10);
        await seedAA13();

        const desc = await getForecastRm(prisma, query({ sortBy: "need_produce", sortOrder: "desc" }));
        const asc = await getForecastRm(prisma, query({ sortBy: "need_produce", sortOrder: "asc" }));

        expect(skus(desc.items)).toEqual([`${PREFIX}B`, `${PREFIX}A`]);
        expect(skus(asc.items)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
        expect(desc.items.map((item) => item.need_produce)).toEqual([80, 50]);
    });

    test("AA13 Others list: the same order", async () => {
        await seedBuffer(10);
        await seedAA13(true);

        const desc = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "desc" }));
        const asc = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "asc" }));

        expect(skus(desc.items)).toEqual([`${PREFIX}B`, `${PREFIX}A`]);
        expect(skus(asc.items)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
    });

    test("Others list paginates after the buffered sort", async () => {
        await seedBuffer(10);
        await seedAA13(true);

        const first = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "desc", take: 1, page: 1 }));
        const second = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "desc", take: 1, page: 2 }));

        expect(skus(first.items)).toEqual([`${PREFIX}B`]);
        expect(skus(second.items)).toEqual([`${PREFIX}A`]);
        expect(first.total).toBe(2);
    });

    test("no active buffer: the order stays the stored need order of the read month", async () => {
        await seedItem("A", { base: 1000, final: 1500, stock: 1050 });
        await seedItem("B", { base: 1000, final: 1100, stock: 1020 });

        const desc = await getForecastRm(prisma, query({ sortBy: "need_produce", sortOrder: "desc" }));

        expect(skus(desc.items)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
    });

    test("FG Forecast active: the Others order follows the FG BOM need, not the stored need; the buffer does not change it", async () => {
        await fixture.pinSetting({ fgForecastActive: true });
        await seedBuffer(10);
        // Others items need an ACTIVE recipe while FG Forecast is active (BR11).
        const a = await fixture.createRm({ sku: `${PREFIX}A` });
        const b = await fixture.createRm({ sku: `${PREFIX}B` });
        await prisma.item.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { is_others: true } });
        const fg = await fixture.createFg({ sku: `${PREFIX}FG` });
        await fixture.setRecipe(fg.id, [{ componentId: a.id, quantity: 0.5 }, { componentId: b.id, quantity: 0.8 }]);
        // FG forecast 100: BOM need A 50, B 80 (the reverse of the stored need 90 and 10).
        await fixture.setForecast(fg.id, ANCHOR.month, ANCHOR.year, { base: 100 });
        for (const [item, stored] of [[a, 90], [b, 10]] as const) {
            await prisma.rMForecast.create({
                data: {
                    item_id: item.id, item_type: "RM", month: ANCHOR.month, year: ANCHOR.year, base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1000),
                    status: "DRAFT", is_actionable: true, need_produce: new Prisma.Decimal(stored),
                    forecast_for: monthDate(ANCHOR.month, ANCHOR.year), generated_in: monthDate(ANCHOR.month, ANCHOR.year),
                },
            });
        }

        const desc = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "desc" }));
        const asc = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", sortOrder: "asc" }));

        expect(skus(desc.items)).toEqual([`${PREFIX}B`, `${PREFIX}A`]);
        expect(skus(asc.items)).toEqual([`${PREFIX}A`, `${PREFIX}B`]);
    });

    test("a .5 case is equal in SQL and in the mapper", async () => {
        await seedBuffer(10);
        // 1000 + 5 × 10 ÷ 100 = 1000.5 → 1001 in both; stock 1000 → need 1.
        const item = await seedItem("R", { base: 5, final: 1000, stock: 1000 });
        const row = (await getForecastRm(prisma, query())).items[0]!;
        expect(row.need_produce).toBe(1);

        const sql = bufferedItemNeedProduceSql({
            forecast: Prisma.sql`f`, itemId: Prisma.sql`i.id`,
            buffer: { enabled: true, active: { name: "Normal", percentage: 10 } },
            stored: Prisma.sql`f.need_produce`,
        });
        const rows = await prisma.$queryRaw<Array<{ need: Prisma.Decimal }>>`
            SELECT ${sql.expr} AS need FROM items i
            JOIN rm_forecasts f ON f.item_id = i.id AND f.month = ${ANCHOR.month} AND f.year = ${ANCHOR.year}
            ${sql.join}
            WHERE i.id = ${item.id}`;

        expect(rows[0]!.need.toNumber()).toBe(row.need_produce);
    });

    test("the SQL stock counts the live GOOD balance only, like the mapper", async () => {
        await seedBuffer(10);
        await seedItem("A", { base: 1000, final: 1000, stock: 1050 });
        const hold = await seedItem("B", { base: 1000, final: 1000, stock: 0 });
        await fixture.setStock(hold.id, "RM", 1020);
        await fixture.setStock(hold.id, "RM", 500, "HOLD");

        const desc = await getForecastRm(prisma, query({ sortBy: "need_produce", sortOrder: "desc" }));

        expect(skus(desc.items)).toEqual([`${PREFIX}B`, `${PREFIX}A`]);
        expect(desc.items.map((item) => item.need_produce)).toEqual([80, 50]);
    });
});

describe("AA10: report and CSV cells equal the list values", () => {
    const reportQuery = { search: PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2 };

    test("forecast cells and total forecast carry the buffered value", async () => {
        await seedBuffer(10);
        await seedItem("A", { base: 1000, final: 1200, stock: 0 });
        const list = (await getForecastRm(prisma, query())).items[0]!;

        const report = await rmForecastService.reportRows({ scope: "ALL", query: reportQuery, columns: ["sku", "forecast-values", "total_forecast"] });
        const row = report.rows[0]!;
        const csv = (await rmForecastService.reportCsv({ scope: "ALL", query: reportQuery, columns: ["sku", "forecast-values", "total_forecast"] })).toString("utf8");

        expect(list.monthly_data[0]!.final_forecast).toBe(1300);
        expect(row[`forecast-values:${ANCHOR.year}:${ANCHOR.month}`]).toBe(1300);
        expect(row["total_forecast"]).toBe(list.total_forecast);
        expect(csv).toContain("1300");
        expect(csv).not.toContain("1200");
    });

    test("legacy CSV row per month carries the buffered FINAL_FORECAST", async () => {
        await seedBuffer(10);
        await seedItem("A", { base: 1000, final: 1200, stock: 0 });

        const csv = (await rmForecastService.exportCsv(query() as never)).toString("utf8");

        expect(csv).toContain("1300");
        expect(csv).not.toContain("1200");
    });
});
