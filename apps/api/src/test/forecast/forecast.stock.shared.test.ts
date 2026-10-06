import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { loadOpeningFgStock } from "../../modules/application/forecast/internal/forecast.stock.shared.js";

const ACTOR = "forecast.stock@test.local";
const PREFIX = "FSTK-";

async function cleanup() {
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
}

async function createFg(suffix: string) {
    return prisma.finishGood.create({
        data: {
            code: `${PREFIX}${suffix}`,
            slug: `${PREFIX}${suffix}`.toLowerCase(),
            name: `Stock ${suffix}`,
            updated_by: ACTOR,
        },
    });
}

const period = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe("loadOpeningFgStock — latest snapshot at or before the anchor month", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("sums each location's latest snapshot, ignoring later months", async () => {
        const fg = await createFg("A");
        await prisma.fGStock.createMany({
            data: [
                { fg_id: fg.id, location_id: "WH-1", period_month: period("2025-12-01"), qty: 100 },
                { fg_id: fg.id, location_id: "WH-1", period_month: period("2026-01-01"), qty: 150 },
                { fg_id: fg.id, location_id: "WH-2", period_month: period("2025-11-01"), qty: 50 },
                { fg_id: fg.id, location_id: "WH-1", period_month: period("2026-02-01"), qty: 999 },
            ],
        });

        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        expect(stock.get(fg.id)).toBe(200);
    });

    test("uses an earlier snapshot when the anchor month has no row", async () => {
        const fg = await createFg("B");
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: "WH-1", period_month: period("2025-10-01"), qty: 30 },
        });

        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        expect(stock.get(fg.id)).toBe(30);
    });

    test("omits FGs with no stock row and handles empty input", async () => {
        const fg = await createFg("C");
        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        expect(stock.has(fg.id)).toBe(false);
        expect((await loadOpeningFgStock(prisma, [], 1, 2026)).size).toBe(0);
    });
});
