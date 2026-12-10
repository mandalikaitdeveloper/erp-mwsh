import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { getForecastRm, getForecastRmDetail } from "../../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";

// RM forecast buffer on item reads (buffer apply BA1–BA9, BR26 of docs/modules/forecast/rm-items). The FG Forecast active
// cases (AA2, N2) and the RM_ENGINE cases (AA1, AA3, AA4 read side, BA4, AA7–AA9, BA6 horizon 1, BA7, BA9, AB8, F1) run on
// item rows. The copy at 707b0ae79 is /tmp/item-s3b2-rm-engine/s3b2-restore/buffer/buffer.apply.test.ts (N5).
const PREFIX = "RMBA-";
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

const seedBuffer = (percentage: number, name = "Normal") =>
    prisma.rmForecastBuffer.create({ data: { name, name_key: name.toLowerCase(), percentage, is_active: true, created_by: "t", updated_by: "t" } });

type RowInput = {
    itemId: string;
    month: number;
    base: number;
    final: number;
    status?: "DRAFT" | "ADJUSTED" | "FINALIZED";
    snapshot?: number | null;
    actionable?: boolean;
    needProduce?: number;
};

const seedRow = (input: RowInput) =>
    prisma.rMForecast.create({
        data: {
            item_id: input.itemId, item_type: "RM", month: input.month, year: ANCHOR.year,
            base_forecast: new Prisma.Decimal(input.base), final_forecast: new Prisma.Decimal(input.final),
            status: input.status ?? "DRAFT",
            buffer_percentage_snapshot: input.snapshot === undefined || input.snapshot === null ? null : new Prisma.Decimal(input.snapshot),
            is_actionable: input.actionable ?? input.month === ANCHOR.month,
            need_produce: new Prisma.Decimal(input.needProduce ?? 0),
            forecast_for: monthDate(input.month, ANCHOR.year), generated_in: monthDate(input.month, ANCHOR.year),
        },
    });

const seedItem = async (suffix: string, isOthers = false) => {
    const item = await fixture.createRm({ sku: `${PREFIX}${suffix}` });
    if (isOthers) await prisma.item.update({ where: { id: item.id }, data: { is_others: true } });
    return item;
};

const query = (extra: Record<string, unknown> = {}) => ({ start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2, search: PREFIX, ...extra });

const listRow = async (suffix: string, extra: Record<string, unknown> = {}) => {
    const result = await getForecastRm(prisma, query(extra));
    const row = result.items.find((item) => item.sku === `${PREFIX}${suffix}`);
    if (!row) throw new Error(`row ${suffix} missing`);
    return row;
};

describe("RM forecast buffer on reads while FG Forecast is active", () => {
    beforeEach(() => fixture.pinSetting({ fgForecastActive: true }));

    /** An RM item with a need from an ACTIVE FG item and a stored RM_ENGINE row that a buffer would change. */
    async function seedFgItem(suffix: string) {
        const item = await seedItem(suffix);
        const fg = await fixture.createFg({ sku: `${PREFIX}FG-${suffix}` });
        await fixture.setRecipe(fg.id, [{ componentId: item.id, quantity: 1 }]);
        await fixture.setForecast(fg.id, ANCHOR.month, ANCHOR.year, { base: 100 });
        await seedRow({ itemId: item.id, month: ANCHOR.month, base: 1000, final: 1200 });
        return item;
    }

    test("AA2: the read stays unchanged and loads no buffer (detail)", async () => {
        await seedBuffer(10);
        const item = await seedFgItem("A2");

        const row = await getForecastRmDetail(prisma, item.id, ANCHOR.month, ANCHOR.year, 2);

        expect(row.monthly_data[0]!.buffer_quantity ?? 0).toBe(0);
        expect(row.monthly_data[0]!.buffer_percentage ?? null).toBeNull();
        expect(row.forecast_buffer ?? null).toBeNull();
        expect(row.monthly_data[0]!.final_forecast).not.toBe(1300);
    });

    test("N2: no buffer query for a list request while FG Forecast is active", async () => {
        await seedBuffer(10);
        await seedFgItem("Q1");
        await seedFgItem("Q2");
        let bufferQueries = 0;
        const counting = countBufferQueries(() => { bufferQueries += 1; });

        const result = await getForecastRm(counting, query());

        expect(result.total).toBe(2);
        expect(bufferQueries).toBe(0);
    });
});

/** A Prisma proxy that counts `rmForecastBuffer.findFirst` calls. */
function countBufferQueries(onQuery: () => void): typeof prisma {
    return new Proxy(prisma, {
        get(target, prop) {
            if (prop === "rmForecastBuffer") {
                return {
                    findFirst: (args: Parameters<typeof prisma.rmForecastBuffer.findFirst>[0]) => {
                        onQuery();
                        return target.rmForecastBuffer.findFirst(args);
                    },
                };
            }
            const value = Reflect.get(target, prop, target) as unknown;
            return typeof value === "function" ? value.bind(target) : value;
        },
    });
}

describe("RM forecast buffer on RM_ENGINE reads (BR26, buffer apply BA1–BA9)", () => {
    test("AA1: M1 final 1,300, buffer_quantity 100, Total Need uses 1,300 (list and detail)", async () => {
        await seedBuffer(10);
        const item = await seedItem("A1");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200 });

        const list = await listRow("A1");
        const detail = await getForecastRmDetail(prisma, item.id, 10, 2026, 2);

        for (const row of [list, detail]) {
            const m1 = row.monthly_data[0]!;
            expect(m1.final_forecast).toBe(1300);
            expect(m1.buffer_quantity).toBe(100);
            expect(m1.buffer_percentage).toBe(10);
            expect(row.total_forecast).toBe(1300);
            expect(row.planning?.source).toBe("RM_ENGINE");
            expect(row.planning?.monthly[0]?.source_need).toBe(1300);
            expect(row.total_need).toBe(1300);
            expect(row.forecast_buffer).toEqual({ name: "Normal", percentage: 10 });
        }
    });

    test("AA3: no active buffer keeps every value at the stored number", async () => {
        const item = await seedItem("A3");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200 });

        const row = await listRow("A3");

        expect(row.monthly_data[0]!.final_forecast).toBe(1200);
        expect(row.monthly_data[0]!.buffer_quantity).toBe(0);
        expect(row.monthly_data[0]!.buffer_percentage ?? null).toBeNull();
        expect(row.forecast_buffer ?? null).toBeNull();
        expect(row.planning?.monthly[0]?.source_need).toBe(1200);
    });

    test("AA4 read side: FINALIZED M1 keeps its snapshot, DRAFT M2 follows the active buffer", async () => {
        await seedBuffer(20);
        const item = await seedItem("A4");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200, status: "FINALIZED", snapshot: 10 });
        await seedRow({ itemId: item.id, month: 11, base: 1000, final: 1200 });

        const row = await listRow("A4");

        expect(row.monthly_data[0]!.final_forecast).toBe(1300);
        expect(row.monthly_data[0]!.buffer_percentage).toBe(10);
        expect(row.monthly_data[1]!.final_forecast).toBe(1400);
        expect(row.monthly_data[1]!.buffer_percentage).toBe(20);
        expect(row.planning?.monthly.map((month) => month.source_need)).toEqual([1300, 1400]);
    });

    test("BA4: FINALIZED month with a null snapshot gets no buffer", async () => {
        await seedBuffer(20);
        const item = await seedItem("A4N");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200, status: "FINALIZED", snapshot: null });

        const row = await listRow("A4N");

        expect(row.monthly_data[0]!.final_forecast).toBe(1200);
        expect(row.monthly_data[0]!.buffer_percentage ?? null).toBeNull();
        expect(row.forecast_buffer?.name ?? null).toBeNull();
        expect(row.planning?.monthly[0]?.source_need).toBe(1200);
    });

    test("AA7: Others items get the buffer like a regular RM_ENGINE item, mapper totals buffered", async () => {
        await seedBuffer(10);
        const item = await seedItem("A7", true);
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200 });

        const result = await getForecastRm(prisma, query({ is_others: true }));
        const row = result.items.find((entry) => entry.sku === `${PREFIX}A7`)!;

        expect(row.monthly_data[0]!.final_forecast).toBe(1300);
        expect(row.total_forecast).toBe(1300);
        expect(row.forecast_buffer).toEqual({ name: "Normal", percentage: 10 });
    });

    test.each(["%", "_"])("F1: Others list sorted by need_produce treats search %p as a literal", async (search) => {
        await seedBuffer(10);
        const item = await seedItem("F1", true);
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200 });

        const plain = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce" }));
        const result = await getForecastRm(prisma, query({ is_others: true, sortBy: "need_produce", search }));

        expect(plain.items.some((entry) => entry.sku === `${PREFIX}F1`)).toBe(true);
        expect(result.items).toHaveLength(0);
        expect(result.total).toBe(0);
    });

    test("AA8: a planning override replaces the need; monthly final keeps the buffered value", async () => {
        await seedBuffer(10);
        const item = await seedItem("A8");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200 });
        await prisma.rMNeedOverride.create({
            data: { item_id: item.id, item_type: "RM", month: 10, year: 2026, quantity: new Prisma.Decimal(400), created_by: "t", updated_by: "t" },
        });

        const row = await listRow("A8");

        expect(row.planning?.monthly[0]?.override_need).toBe(400);
        expect(row.planning?.monthly[0]?.effective_need).toBe(400);
        expect(row.monthly_data[0]!.final_forecast).toBe(1300);
    });

    test("AA9: need_produce is live from the buffered M1 final", async () => {
        await seedBuffer(10);
        const item = await seedItem("A9");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200, needProduce: 200 });
        await fixture.setStock(item.id, "RM", 1000);

        const row = await listRow("A9");

        expect(row.need_produce).toBe(300);
    });

    test("BA7: a not-actionable M1 keeps the stored need_produce", async () => {
        await seedBuffer(10);
        const item = await seedItem("A9N");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1200, needProduce: 0, actionable: false });
        await fixture.setStock(item.id, "RM", 100);

        const row = await listRow("A9N");

        expect(row.need_produce).toBe(0);
    });

    test("BA9: a month without a row buffers its preview final", async () => {
        await seedBuffer(10);
        const item = await seedItem("B9");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1000 });

        // Month 11 has no row: the preview base is 0, so nothing is added and nothing breaks.
        const row = await listRow("B9");
        const second = row.monthly_data[1]!;

        expect(second.final_forecast).toBe(0);
        expect(second.buffer_quantity).toBe(0);
    });

    test("BA6 horizon 1: sourceMonthly holds the buffered M2, so Total Need follows it", async () => {
        await seedBuffer(10);
        const item = await seedItem("H1");
        await seedRow({ itemId: item.id, month: 10, base: 1000, final: 1000 });
        await seedRow({ itemId: item.id, month: 11, base: 1000, final: 1000 });

        const narrow = await listRow("H1", { horizon: 1 });
        const wide = await listRow("H1", { horizon: 2 });

        expect(narrow.planning?.monthly).toHaveLength(1);
        expect(narrow.planning?.monthly[0]?.source_need).toBe(1100);
        // Total Need horizon 2 reads M2 from sourceMonthly: both months buffered, 2,200.
        expect(wide.planning?.total_need).toBe(2200);
    });

    test("AB8: 999.99% on a large base stays inside the numeric bounds", async () => {
        await seedBuffer(999.99);
        const item = await seedItem("B8");
        await seedRow({ itemId: item.id, month: 10, base: 9_000_000_000, final: 9_000_000_000 });

        const row = await listRow("B8");

        expect(Number.isFinite(row.monthly_data[0]!.final_forecast)).toBe(true);
        expect(row.monthly_data[0]!.buffer_percentage).toBe(999.99);
        expect(Number.isFinite(row.planning?.monthly[0]?.source_need)).toBe(true);
    });

    test("N2: one buffer query per list request, none while FG Forecast is active", async () => {
        await seedBuffer(10);
        const first = await seedItem("Q1");
        const second = await seedItem("Q2");
        await seedRow({ itemId: first.id, month: 10, base: 100, final: 100 });
        await seedRow({ itemId: second.id, month: 10, base: 100, final: 100 });
        let bufferQueries = 0;
        const counting = countBufferQueries(() => { bufferQueries += 1; });

        await getForecastRm(counting, query());
        expect(bufferQueries).toBe(1);

        await fixture.pinSetting({ fgForecastActive: true });
        await getForecastRm(counting, query());
        expect(bufferQueries).toBe(1);
    });
});
