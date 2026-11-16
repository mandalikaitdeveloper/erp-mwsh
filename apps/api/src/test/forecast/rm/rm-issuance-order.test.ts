import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { fx } from "./rm-item.fixture.js";
import { fetchRmPlanningScope } from "../../../modules/application/forecast/rm/internal/rm-planning.scope.shared.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

const ACTOR = "rm-issuance-order@test.local";
const PREFIX = "ORDX-";
const CH_PREFIX = "ORDXCH-";
const LATEST = { year: 2099, month: 12 };
const FO_ALK_TEST_SLUG = "fo-alk-order-test";

async function cleanup(): Promise<void> {
    await fx.fGIssuance.deleteMany({ where: { fg: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { item: { sku: { startsWith: PREFIX } } } } });
    await fx.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { item: { sku: { startsWith: PREFIX } } } } });
    await fx.rMIssuance.deleteMany({ where: { rm: { item: { sku: { startsWith: PREFIX } } } } });
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
    // Remove FO-ALK only when this file created it (its own slug); a seeded FO-ALK stays.
    await fx.rawMaterial.deleteMany({ where: { barcode: "FO-ALK", slug: FO_ALK_TEST_SLUG } });
}

beforeEach(cleanup);
afterEach(cleanup);
afterAll(async () => {
    await prisma.$disconnect();
});

const createRm = async (suffix: string, isOthers = false) =>
    fx.rawMaterial.create({
        data: { barcode: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: isOthers, updated_by: ACTOR },
    });

const createChannel = async () =>
    prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}CH`, name: "Order CH", created_by: ACTOR } });

async function linkRecipe(fgId: string, rmId: string, quantity: number): Promise<void> {
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity, use_size_calc: false } });
}

async function createFgWithIssuance(suffix: string, channelId: number, qty: number): Promise<string> {
    const fg = await fx.finishGood.create({
        data: { code: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `FG ${suffix}`, status: "ACTIVE", updated_by: ACTOR },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
    await fx.fGIssuance.create({
        data: { fg_id: fg.id, channel_id: channelId, year: LATEST.year, month: LATEST.month, qty, created_by: ACTOR },
    });
    return fg.id;
}

describe("regular RM default ordering by latest FG issuance derivative", () => {
    test("orders RMs by BOM-derived demand for the latest issuance month, descending", async () => {
        const channel = await createChannel();
        // Created low-first so updated_at order differs from demand order.
        const low = await createRm("LOW");
        const high = await createRm("HIGH");
        const fgId = await createFgWithIssuance("A", channel.id, 100);
        await linkRecipe(fgId, low.id, 1);
        await linkRecipe(fgId, high.id, 5);

        const scope = await fetchRmPlanningScope(prisma, {
            visibility: "ALL",
            sortBy: undefined,
            sortOrder: "asc",
            anchor: { month: 12, year: 2099 },
            activeMode: false,
            skip: 0,
            take: 100,
            search: PREFIX,
        });
        expect(scope.rmIds).toEqual([high.id, low.id]);
        expect(scope.total).toBe(2);
    });

    test("keeps the derived-demand order across pages", async () => {
        const channel = await createChannel();
        const low = await createRm("LOW");
        const high = await createRm("HIGH");
        const fgId = await createFgWithIssuance("B", channel.id, 100);
        await linkRecipe(fgId, low.id, 1);
        await linkRecipe(fgId, high.id, 5);

        const first = await fetchRmPlanningScope(prisma, {
            visibility: "ALL", sortBy: undefined, sortOrder: "asc",
            anchor: { month: 12, year: 2099 }, activeMode: false, skip: 0, take: 1, search: PREFIX,
        });
        const second = await fetchRmPlanningScope(prisma, {
            visibility: "ALL", sortBy: undefined, sortOrder: "asc",
            anchor: { month: 12, year: 2099 }, activeMode: false, skip: 1, take: 1, search: PREFIX,
        });
        expect(first.rmIds).toEqual([high.id]);
        expect(second.rmIds).toEqual([low.id]);
    });
});

describe("explicitly hidden RM barcode", () => {
    test("excludes FO-ALK from the Forecast RM scope in every sort mode", async () => {
        const visible = await createRm("VISIBLE");
        // FO-ALK is real seed data; upsert without deleting (recipe fixtures may
        // reference it, and it must never be mutated by this test).
        await fx.rawMaterial.upsert({
            where: { barcode: "FO-ALK" },
            update: {},
            create: { barcode: "FO-ALK", slug: FO_ALK_TEST_SLUG, name: "FO ALK", is_others: false, updated_by: ACTOR },
        });
        const hidden = await fetchRmPlanningScope(prisma, {
            visibility: "ALL", sortBy: "code", sortOrder: "asc",
            anchor: { month: 12, year: 2099 }, activeMode: false, skip: 0, take: 100, search: "FO-ALK",
        });
        expect(hidden.total).toBe(0);

        const visibleScope = await fetchRmPlanningScope(prisma, {
            visibility: "ALL", sortBy: "code", sortOrder: "asc",
            anchor: { month: 12, year: 2099 }, activeMode: false, skip: 0, take: 100, search: PREFIX,
        });
        expect(visibleScope.rmIds).toContain(visible.id);
    });
});

describe("Forecast Others default ordering by latest RM issuance", () => {
    test("orders others RMs by their latest issuance quantity, descending", async () => {
        const channel = await createChannel();
        const low = await createRm("OLOW", true);
        const high = await createRm("OHIGH", true);
        await fx.rMIssuance.create({
            data: { rm_id: high.id, channel_id: channel.id, year: LATEST.year, month: LATEST.month, qty: 50, created_by: ACTOR },
        });
        await fx.rMIssuance.create({
            data: { rm_id: low.id, channel_id: channel.id, year: LATEST.year, month: LATEST.month, qty: 5, created_by: ACTOR },
        });

        const result = await getForecastRm(prisma, {
            is_others: true, search: PREFIX, start_month: 12, start_year: 2099, page: 1, take: 25,
        });
        expect(result.total).toBe(2);
        expect(result.items.map((item) => item.rm_slug)).toEqual([high.slug, low.slug]);
    });

    test("keeps issuance ordering for others even with a status filter", async () => {
        const channel = await createChannel();
        const low = await createRm("OSLOW", true);
        const high = await createRm("OSHIGH", true);
        const forecastFor = new Date("2099-12-01T00:00:00.000Z");
        await prisma.rMForecast.createMany({
            data: [low.id, high.id].map((rmId) => ({
                rm_id: rmId,
                month: LATEST.month,
                year: LATEST.year,
                base_forecast: new Prisma.Decimal(0),
                final_forecast: new Prisma.Decimal(0),
                forecast_for: forecastFor,
                generated_in: forecastFor,
            })),
        });
        await fx.rMIssuance.create({
            data: { rm_id: high.id, channel_id: channel.id, year: LATEST.year, month: LATEST.month, qty: 50, created_by: ACTOR },
        });
        await fx.rMIssuance.create({
            data: { rm_id: low.id, channel_id: channel.id, year: LATEST.year, month: LATEST.month, qty: 5, created_by: ACTOR },
        });

        const result = await getForecastRm(prisma, {
            is_others: true, status: "DRAFT", search: PREFIX,
            start_month: LATEST.month, start_year: LATEST.year, page: 1, take: 25,
        });
        expect(result.total).toBe(2);
        expect(result.items.map((item) => item.rm_slug)).toEqual([high.slug, low.slug]);
    });
});
