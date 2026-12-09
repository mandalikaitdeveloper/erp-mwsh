import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { getForecastRm, getForecastRmDetail } from "../../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";

// RM forecast buffer on reads while FG Forecast is active (buffer apply AA2, N2) on items (S3b-1 T11).
// The RM_ENGINE cases (buffer apply BA1-BA9, AA1, AA3-AA9, F1, AB8 and the buffered N2 read) need the run on items and return in
// S3b-2; the copy at 707b0ae79 is in /tmp/item-s3b-rm-recommendation/s3b2-restore/buffer/buffer.apply.test.ts.
const PREFIX = "RMBA-";
const ANCHOR = { month: 10, year: 2026 };
const fixture = itemPlanningFixture(PREFIX);
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

beforeEach(async () => {
    await prisma.rmForecastBuffer.deleteMany({});
    await fixture.cleanup();
    await fixture.pinSetting({ fgForecastActive: true });
});
afterEach(async () => {
    await prisma.rmForecastBuffer.deleteMany({});
    await fixture.cleanup();
    await fixture.restoreSetting();
});

const seedBuffer = (percentage: number) =>
    prisma.rmForecastBuffer.create({ data: { name: "Normal", name_key: "normal", percentage, is_active: true, created_by: "t", updated_by: "t" } });

/** An RM item with a need from an ACTIVE FG item and a stored RM_ENGINE row that a buffer would change. */
async function seedItem(suffix: string) {
    const item = await fixture.createRm({ sku: `${PREFIX}${suffix}` });
    const fg = await fixture.createFg({ sku: `${PREFIX}FG-${suffix}` });
    await fixture.setRecipe(fg.id, [{ componentId: item.id, quantity: 1 }]);
    await fixture.setForecast(fg.id, ANCHOR.month, ANCHOR.year, { base: 100 });
    await prisma.rMForecast.create({
        data: {
            item_id: item.id, item_type: "RM", month: ANCHOR.month, year: ANCHOR.year,
            base_forecast: new Prisma.Decimal(1000), final_forecast: new Prisma.Decimal(1200), status: "DRAFT", is_actionable: true,
            forecast_for: monthDate(ANCHOR.month, ANCHOR.year), generated_in: monthDate(ANCHOR.month, ANCHOR.year),
        },
    });
    return item;
}

const query = () => ({ start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2, search: PREFIX });

describe("RM forecast buffer on reads while FG Forecast is active", () => {
    test("AA2: the read stays unchanged and loads no buffer (detail)", async () => {
        await seedBuffer(10);
        const item = await seedItem("A2");

        const row = await getForecastRmDetail(prisma, item.id, ANCHOR.month, ANCHOR.year, 2);

        expect(row.monthly_data[0]!.buffer_quantity ?? 0).toBe(0);
        expect(row.monthly_data[0]!.buffer_percentage ?? null).toBeNull();
        expect(row.forecast_buffer ?? null).toBeNull();
        expect(row.monthly_data[0]!.final_forecast).not.toBe(1300);
    });

    test("N2: no buffer query for a list request while FG Forecast is active", async () => {
        await seedBuffer(10);
        await seedItem("Q1");
        await seedItem("Q2");
        let bufferQueries = 0;
        const counting = new Proxy(prisma, {
            get(target, prop) {
                if (prop === "rmForecastBuffer") {
                    return {
                        findFirst: (args: Parameters<typeof prisma.rmForecastBuffer.findFirst>[0]) => {
                            bufferQueries += 1;
                            return target.rmForecastBuffer.findFirst(args);
                        },
                    };
                }
                const value = Reflect.get(target, prop, target) as unknown;
                return typeof value === "function" ? value.bind(target) : value;
            },
        });

        const result = await getForecastRm(counting, query());

        expect(result.total).toBe(2);
        expect(bufferQueries).toBe(0);
    });
});
