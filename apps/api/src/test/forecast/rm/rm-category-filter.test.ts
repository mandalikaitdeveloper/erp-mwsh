import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import * as rmForecastService from "../../../modules/application/forecast/rm/rm-forecast.service.js";

// rm-category-filter BR1–BR3, BR6, AC1, AC2, AB1: every getForecastRm path honors category_slugs.
const ACTOR = "rm-category-filter@test.local";
const PREFIX = "RMCF-";
const CAT_PREFIX = "rmcf-";
const CH_PREFIX = "RMCFCH-";
const LATEST = { year: 2099, month: 12 };
// The Others paths below run with FG Forecast inactive (BR6 filter; BR11 active scope is in rm-planning.scope.test.ts).
const FORECAST_SETTING_ID = 1;
let previousFgForecastActive: boolean | null = null;
const setMode = (active: boolean) =>
    prisma.forecastSetting.upsert({
        where: { id: FORECAST_SETTING_ID },
        create: { id: FORECAST_SETTING_ID, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });
beforeAll(async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: FORECAST_SETTING_ID } });
    previousFgForecastActive = setting?.fg_forecast_active ?? null;
});

async function cleanup(): Promise<void> {
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.rMIssuance.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.rawMatCategories.deleteMany({ where: { slug: { startsWith: CAT_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}
beforeEach(async () => {
    await cleanup();
    await setMode(false);
});
afterEach(cleanup);
afterAll(async () => {
    if (previousFgForecastActive === null) await prisma.forecastSetting.deleteMany({ where: { id: FORECAST_SETTING_ID } });
    else await setMode(previousFgForecastActive);
    await prisma.$disconnect();
});

async function category(name: string) {
    return prisma.rawMatCategories.create({ data: { name, slug: `${CAT_PREFIX}${name.toLowerCase()}` } });
}

async function createRm(suffix: string, categoryId: number | null, isOthers = false) {
    return prisma.rawMaterial.create({
        data: {
            barcode: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`,
            is_others: isOthers, raw_mat_categories_id: categoryId, updated_by: ACTOR,
        },
    });
}

/** RM A (botol), B (kemasan), C (label), D (no category). */
async function seed(isOthers = false) {
    const botol = await category("Botol");
    const kemasan = await category("Kemasan");
    const label = await category("Label");
    const a = await createRm(`${isOthers ? "O" : ""}A`, botol.id, isOthers);
    const b = await createRm(`${isOthers ? "O" : ""}B`, kemasan.id, isOthers);
    const c = await createRm(`${isOthers ? "O" : ""}C`, label.id, isOthers);
    const d = await createRm(`${isOthers ? "O" : ""}D`, null, isOthers);
    // The regular scope keeps an RM only when an eligible FG recipe uses it (rm-planning.scope.shared.ts:247-252).
    if (!isOthers) {
        const fg = await prisma.finishGood.create({ data: { code: `${PREFIX}FG`, slug: `${PREFIX}fg`.toLowerCase(), name: "FG filter", status: "ACTIVE", updated_by: ACTOR } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
        await prisma.fGRecipeItem.createMany({ data: [a, b, c, d].map((rm) => ({ fg_id: fg.id, rm_id: rm.id, quantity: 1, use_size_calc: false })) });
    }
    return { a, b, c, d, filter: `${botol.slug},${kemasan.slug}` };
}

async function forecastRows(rmIds: string[]) {
    const at = new Date(Date.UTC(LATEST.year, LATEST.month - 1, 1));
    await prisma.rMForecast.createMany({
        data: rmIds.map((rm_id) => ({
            rm_id, month: LATEST.month, year: LATEST.year, base_forecast: new Prisma.Decimal(0),
            final_forecast: new Prisma.Decimal(0), forecast_for: at, generated_in: at,
        })),
    });
}

const slugsOf = (items: ReadonlyArray<{ rm_slug: string }>) => items.map((item) => item.rm_slug).sort();
const PERIOD = { start_month: LATEST.month, start_year: LATEST.year };

describe("regular RM scope (Master RM and groups)", () => {
    test("keeps only RM of the chosen categories and counts them in total (AC1)", async () => {
        const { a, b, filter } = await seed();
        const result = await getForecastRm(prisma, { search: PREFIX, category_slugs: filter, ...PERIOD, page: 1, take: 25 });
        expect(result.total).toBe(2);
        expect(slugsOf(result.items)).toEqual([a.slug, b.slug].sort());
    });

    test("without the field, every RM stays (BR1)", async () => {
        await seed();
        const result = await getForecastRm(prisma, { search: PREFIX, ...PERIOD, page: 1, take: 25 });
        expect(result.total).toBe(4);
    });

    test("a Recommendation group applies the filter too (AC2)", async () => {
        const { a, b, filter } = await seed();
        // No preferred supplier and no fragrance-oil category: every seeded RM is in FP_IMPORT (rm-planning.scope.shared.ts:224).
        const all = await getForecastRm(prisma, { search: PREFIX, group: "FP_IMPORT", ...PERIOD, page: 1, take: 25 });
        const filtered = await getForecastRm(prisma, { search: PREFIX, group: "FP_IMPORT", category_slugs: filter, ...PERIOD, page: 1, take: 25 });
        expect(all.total).toBe(4);
        expect(filtered.total).toBe(2);
        expect(slugsOf(filtered.items)).toEqual([a.slug, b.slug].sort());
    });

    test("an unknown slug returns no row and no error (BR3)", async () => {
        await seed();
        const result = await getForecastRm(prisma, { search: PREFIX, category_slugs: `${CAT_PREFIX}none`, ...PERIOD, page: 1, take: 25 });
        expect(result.total).toBe(0);
    });

    test("an injection string is a bound value: no row (AB1)", async () => {
        await seed();
        const result = await getForecastRm(prisma, { search: PREFIX, category_slugs: "botol') OR 1=1--", ...PERIOD, page: 1, take: 25 });
        expect(result.total).toBe(0);
    });
});

describe("report, export, and planning report (AC2)", () => {
    test("POST report rows hold only matching RM", async () => {
        const { a, b, filter } = await seed();
        const report = await rmForecastService.reportRows({ scope: "ALL", query: { search: PREFIX, category_slugs: filter, ...PERIOD }, columns: ["rm_name"] });
        expect(report.rows.map((row) => row.rm_name).sort()).toEqual([a.name, b.name].sort());
    });

    test("GET /planning/report rows hold only matching RM", async () => {
        const { a, b, filter } = await seed();
        const rows = await rmForecastService.planningReport({ search: PREFIX, category_slugs: filter, ...PERIOD });
        expect(slugsOf(rows)).toEqual([a.slug, b.slug].sort());
    });

    test("GET /export CSV holds only matching RM", async () => {
        const { a, b, c, d, filter } = await seed();
        const csv = (await rmForecastService.exportCsv({ search: PREFIX, category_slugs: filter, ...PERIOD })).toString("utf8");
        expect(csv).toContain(a.slug);
        expect(csv).toContain(b.slug);
        expect(csv).not.toContain(c.slug);
        expect(csv).not.toContain(d.slug);
    });
});

describe("Others RM paths (BR6)", () => {
    test("default path without an issuance period (Prisma)", async () => {
        const { a, b, filter } = await seed(true);
        expect(await prisma.rMIssuance.count()).toBe(0);
        const result = await getForecastRm(prisma, { is_others: true, search: PREFIX, category_slugs: filter, ...PERIOD, page: 1, take: 25 });
        expect(slugsOf(result.items)).toEqual([a.slug, b.slug].sort());
    });

    test("status path without an issuance period (Prisma)", async () => {
        const { a, b, c, d, filter } = await seed(true);
        await forecastRows([a.id, b.id, c.id, d.id]);
        const status = (await prisma.rMForecast.findFirstOrThrow({ where: { rm_id: a.id } })).status;
        const result = await getForecastRm(prisma, { is_others: true, search: PREFIX, status, category_slugs: filter, ...PERIOD, page: 1, take: 25 });
        expect(slugsOf(result.items)).toEqual([a.slug, b.slug].sort());
    });

    test("need_produce sort path (Prisma)", async () => {
        const { a, b, c, d, filter } = await seed(true);
        await forecastRows([a.id, b.id, c.id, d.id]);
        const result = await getForecastRm(prisma, { is_others: true, search: PREFIX, sortBy: "need_produce", category_slugs: filter, ...PERIOD, page: 1, take: 25 });
        expect(slugsOf(result.items)).toEqual([a.slug, b.slug].sort());
    });

    test("default path with an issuance period (raw SQL)", async () => {
        const { a, b, c, d, filter } = await seed(true);
        const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}CH`, name: "Filter CH", created_by: ACTOR } });
        for (const rm of [a, b, c, d]) {
            await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: channel.id, ...LATEST, qty: 5, created_by: ACTOR } });
        }
        const result = await getForecastRm(prisma, { is_others: true, search: PREFIX, category_slugs: filter, ...PERIOD, page: 1, take: 25 });
        expect(result.total).toBe(2);
        expect(slugsOf(result.items)).toEqual([a.slug, b.slug].sort());
    });

    test("report path (raw SQL)", async () => {
        const { a, b, filter } = await seed(true);
        const result = await getForecastRm(prisma, { is_others: true, search: PREFIX, category_slugs: filter, ...PERIOD }, { maxRows: 1000 });
        expect(slugsOf(result.items)).toEqual([a.slug, b.slug].sort());
    });
});
