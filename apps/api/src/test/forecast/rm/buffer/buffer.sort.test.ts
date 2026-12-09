import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { getForecastRm } from "../../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";

// need_produce sort while FG Forecast is active (buffer apply BA10 on items, S3b-1 T11): the order follows the FG BOM need, not
// the stored need, and the buffer does not change it. The RM_ENGINE cases (AA13 regular and Others lists, pagination, .5 case,
// AA10 report and CSV cells) and the `bufferedNeedProduceSql` check return in S3b-2; the copy at 707b0ae79 is in
// /tmp/item-s3b-rm-recommendation/s3b2-restore/buffer/buffer.sort.test.ts.
const PREFIX = "RMBS-";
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

const query = (extra: Record<string, unknown> = {}) => ({ start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2, search: PREFIX, ...extra });
const skus = (items: Array<{ sku: string }>) => items.map((item) => item.sku);

describe("need_produce sort follows the FG BOM need while FG Forecast is active (BA10)", () => {
    test("the Others order follows the BOM need, not the stored need; the buffer does not change it", async () => {
        await prisma.rmForecastBuffer.create({ data: { name: "Normal", name_key: "normal", percentage: 10, is_active: true, created_by: "t", updated_by: "t" } });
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
});
