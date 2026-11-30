import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { fetchRmPlanningScope } from "../../../modules/application/forecast/rm/internal/rm-planning.scope.shared.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

// BR9 (inactive: RM Issuance + BOM), BR11 (active: BOM only) order of the Forecast RM list and report.
// Read period 2099-12; reference month 2099-11 (the month before the read period, D10).
const ACTOR = "rm-issuance-order@test.local";
const PREFIX = "ORDX-";
const CH_PREFIX = "ORDXCH-";
const SETTING_ID = 1;
const ANCHOR = { month: 12, year: 2099 };
const REF = { month: 11, year: 2099 };
const OLDER = { month: 10, year: 2099 };
const FO_ALK_TEST_SLUG = "fo-alk-order-test";

const monthDate = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

let previousFgForecastActive: boolean | null = null;
const setMode = (active: boolean) =>
    prisma.forecastSetting.upsert({
        where: { id: SETTING_ID },
        create: { id: SETTING_ID, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });

beforeAll(async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: SETTING_ID } });
    previousFgForecastActive = setting?.fg_forecast_active ?? null;
});
afterAll(async () => {
    if (previousFgForecastActive === null) await prisma.forecastSetting.deleteMany({ where: { id: SETTING_ID } });
    else await setMode(previousFgForecastActive);
    await prisma.$disconnect();
});

async function cleanup(): Promise<void> {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { code: { startsWith: PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rMIssuance.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
    // FO-ALK is removed only when this file created it (its own slug); a seeded FO-ALK stays.
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: "FO-ALK", slug: FO_ALK_TEST_SLUG } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: "FO-ALK", slug: FO_ALK_TEST_SLUG } });
}

beforeEach(async () => {
    await cleanup();
    await setMode(false);
});
afterEach(cleanup);

/** Creates an RM; `id` pins the id so a test controls the `rm.id ASC` tie-breaker. */
async function createRm(suffix: string, options: { isOthers?: boolean; id?: string; updatedAt?: Date } = {}) {
    const rm = await prisma.rawMaterial.create({
        data: { barcode: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `RM ${suffix}`, is_others: options.isOthers ?? false, updated_by: ACTOR },
    });
    if (!options.id && !options.updatedAt) return rm;
    return prisma.rawMaterial.update({
        where: { id: rm.id },
        data: { ...(options.id ? { id: options.id } : {}), ...(options.updatedAt ? { updated_at: options.updatedAt } : {}) },
    });
}

async function createChannel() {
    return prisma.issuanceChannel.upsert({
        where: { code: `${CH_PREFIX}CH` },
        create: { code: `${CH_PREFIX}CH`, name: "Order CH", created_by: ACTOR },
        update: {},
    });
}

async function createFg(suffix: string, status: "ACTIVE" | "FAVOURITE" | "PENDING" = "ACTIVE") {
    const fg = await prisma.finishGood.create({
        data: { code: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `FG ${suffix}`, status, updated_by: ACTOR },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
    return fg;
}

async function linkRecipe(fgId: string, rmId: string, quantity: number): Promise<void> {
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity: new Prisma.Decimal(quantity), use_size_calc: false } });
}

async function fgIssuance(fgId: string, period: { year: number; month: number }, qty: number) {
    const channel = await createChannel();
    await prisma.fGIssuance.create({ data: { fg_id: fgId, channel_id: channel.id, ...period, qty, created_by: ACTOR } });
}

async function rmIssuance(rmId: string, period: { year: number; month: number }, qty: number) {
    const channel = await createChannel();
    await prisma.rMIssuance.create({ data: { rm_id: rmId, channel_id: channel.id, ...period, qty, created_by: ACTOR } });
}

/** One BOM line of `qty` units in the reference month: FG issuance 1 × recipe quantity. */
async function bomUsage(suffix: string, rmId: string, qty: number) {
    const fg = await createFg(`BOM-${suffix}`);
    await linkRecipe(fg.id, rmId, 1);
    await fgIssuance(fg.id, REF, qty);
    return fg;
}

const scopeQuery = { visibility: "ALL" as const, sortOrder: "asc" as const, anchor: ANCHOR, skip: 0, take: 100, search: PREFIX };
const listQuery = { is_others: true, search: PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year };
const codes = (items: Array<{ rm_slug: string }>) => items.map((item) => item.rm_slug);

describe("regular RM default ordering by the reference month (BR9)", () => {
    test("orders RMs by BOM-derived demand for the reference month, descending", async () => {
        // Created low-first so updated_at order differs from demand order.
        const low = await createRm("LOW");
        const high = await createRm("HIGH");
        const fg = await createFg("A");
        await fgIssuance(fg.id, REF, 100);
        await linkRecipe(fg.id, low.id, 1);
        await linkRecipe(fg.id, high.id, 5);

        const scope = await fetchRmPlanningScope(prisma, { ...scopeQuery, sortBy: undefined, activeMode: false });
        expect(scope.rmIds).toEqual([high.id, low.id]);
        expect(scope.total).toBe(2);
    });

    test("keeps the derived-demand order across pages", async () => {
        const low = await createRm("LOW");
        const high = await createRm("HIGH");
        const fg = await createFg("B");
        await fgIssuance(fg.id, REF, 100);
        await linkRecipe(fg.id, low.id, 1);
        await linkRecipe(fg.id, high.id, 5);

        const first = await fetchRmPlanningScope(prisma, { ...scopeQuery, sortBy: undefined, activeMode: false, take: 1 });
        const second = await fetchRmPlanningScope(prisma, { ...scopeQuery, sortBy: undefined, activeMode: false, skip: 1, take: 1 });
        expect(first.rmIds).toEqual([high.id]);
        expect(second.rmIds).toEqual([low.id]);
    });

    test("AC31: RM Issuance and BOM of the reference month add up once per RM; an older month does not count", async () => {
        // Renamed ids: C sorts before A in `rm.id`, so a tie would show the wrong order.
        const a = await createRm("A", { id: "00000000-0000-4000-8000-0000000000f1" });
        const b = await createRm("B", { id: "00000000-0000-4000-8000-0000000000f2" });
        const d = await createRm("D", { id: "00000000-0000-4000-8000-0000000000f3" });
        const c = await createRm("C", { id: "00000000-0000-4000-8000-0000000000a1" });
        await rmIssuance(a.id, REF, 500);
        await bomUsage("B", b.id, 900);
        await rmIssuance(d.id, REF, 400);
        await bomUsage("D", d.id, 300);
        await rmIssuance(c.id, OLDER, 50);

        const scope = await fetchRmPlanningScope(prisma, { ...scopeQuery, sortBy: undefined, activeMode: false });
        expect(scope.rmIds).toEqual([b.id, d.id, a.id, c.id]);
        expect(scope.total).toBe(4);
    });
});

describe("Forecast Others default order while FG Forecast is inactive (BR9)", () => {
    test("orders others RMs by their reference-month usage, descending", async () => {
        const low = await createRm("OLOW", { isOthers: true });
        const high = await createRm("OHIGH", { isOthers: true });
        await rmIssuance(high.id, REF, 50);
        await rmIssuance(low.id, REF, 5);

        const result = await getForecastRm(prisma, listQuery);
        expect(result.total).toBe(2);
        expect(codes(result.items)).toEqual([high.slug, low.slug]);
    });

    test("keeps usage ordering for others even with a status filter", async () => {
        const low = await createRm("OSLOW", { isOthers: true });
        const high = await createRm("OSHIGH", { isOthers: true });
        const forecastFor = monthDate(ANCHOR.year, ANCHOR.month);
        await prisma.rMForecast.createMany({
            data: [low.id, high.id].map((rmId) => ({
                rm_id: rmId, month: ANCHOR.month, year: ANCHOR.year, base_forecast: new Prisma.Decimal(0),
                final_forecast: new Prisma.Decimal(0), forecast_for: forecastFor, generated_in: forecastFor,
            })),
        });
        await rmIssuance(high.id, REF, 50);
        await rmIssuance(low.id, REF, 5);

        const result = await getForecastRm(prisma, { ...listQuery, status: "DRAFT" });
        expect(result.total).toBe(2);
        expect(codes(result.items)).toEqual([high.slug, low.slug]);
    });

    test("AC40: pages follow the updated_at fallback; rm.id ASC only breaks ties between E and F; the report repeats the order", async () => {
        // E and F share updated_at; G is newer but has the lowest rm.id.
        const e = await createRm("E", { isOthers: true, id: "00000000-0000-4000-8000-000000000002", updatedAt: new Date("2099-06-01T00:00:00.000Z") });
        const f = await createRm("F", { isOthers: true, id: "00000000-0000-4000-8000-000000000003", updatedAt: new Date("2099-06-01T00:00:00.000Z") });
        const g = await createRm("G", { isOthers: true, id: "00000000-0000-4000-8000-000000000001", updatedAt: new Date("2099-07-01T00:00:00.000Z") });
        // RM Issuance in 2099-08 only: the reference month 2099-11 holds no usage for any of them.
        await rmIssuance(e.id, { year: 2099, month: 8 }, 9);

        const pages: string[] = [];
        for (let page = 1; page <= 3; page += 1) {
            pages.push(...codes((await getForecastRm(prisma, { ...listQuery, page, take: 1 })).items));
        }
        expect(pages).toEqual([e.slug, f.slug, g.slug]);
        const report = await getForecastRm(prisma, listQuery, { maxRows: 1000 });
        expect(codes(report.items)).toEqual(pages);
    });

    test("sortBy=code: demand first, then the code order for the rest; list order equals report order", async () => {
        // Codes are opposite to the usage order: X is the last code and the largest usage.
        const x = await createRm("ZZ", { isOthers: true });
        const y = await createRm("AA", { isOthers: true });
        const z = await createRm("MM", { isOthers: true });
        await rmIssuance(x.id, REF, 50);
        await rmIssuance(z.id, REF, 5);

        const query = { ...listQuery, sortBy: "code" as const, sortOrder: "asc" as const };
        const pages: string[] = [];
        for (let page = 1; page <= 3; page += 1) {
            pages.push(...codes((await getForecastRm(prisma, { ...query, page, take: 1 })).items));
        }
        expect(pages).toEqual([x.slug, z.slug, y.slug]);
        expect(codes((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual(pages);
    });
});

describe("Forecast Others order with a search filter while FG Forecast is inactive (BR9)", () => {
    test("sortBy=code: demand before the code order inside the filtered set; a second page; list order equals report order", async () => {
        // The search keeps ZZ and AA (barcode prefix ORDX-FA); MM is outside the filter and has no usage.
        const zz = await createRm("FA-ZZ", { isOthers: true });
        const aa = await createRm("FA-AA", { isOthers: true });
        await createRm("MM", { isOthers: true });
        await rmIssuance(zz.id, REF, 50);

        const query = { is_others: true, search: `${PREFIX}FA`, sortBy: "code" as const, sortOrder: "asc" as const, start_month: ANCHOR.month, start_year: ANCHOR.year };
        const first = await getForecastRm(prisma, { ...query, page: 1, take: 1 });
        const second = await getForecastRm(prisma, { ...query, page: 2, take: 1 });
        expect(first.total).toBe(2);
        expect(codes(first.items)).toEqual([zz.slug]);
        expect(codes(second.items)).toEqual([aa.slug]);
        expect(codes((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual([zz.slug, aa.slug]);
    });
});

describe("Forecast Others order while FG Forecast is active (BR11)", () => {
    beforeEach(async () => {
        await setMode(true);
    });

    test("sortBy=code: BOM demand comes before the code order; list order equals report order", async () => {
        // ZZ has BOM demand 900 with the later code; AA has an earlier code and no demand. Both are in an ACTIVE recipe.
        const zz = await createRm("ZZ", { isOthers: true });
        const aa = await createRm("AA", { isOthers: true });
        await bomUsage("ZZ", zz.id, 900);
        await createFg("NODEMAND").then((fg) => linkRecipe(fg.id, aa.id, 1));

        const query = { ...listQuery, sortBy: "code" as const, sortOrder: "asc" as const };
        expect(codes((await getForecastRm(prisma, query)).items)).toEqual([zz.slug, aa.slug]);
        expect(codes((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual([zz.slug, aa.slug]);
    });

    test("sortBy=code without demand: the code order and rm.id tie-breaker; list order equals report order", async () => {
        const later = await createRm("ZZ", { isOthers: true });
        const earlier = await createRm("AA", { isOthers: true });
        await createFg("NODEMAND").then((fg) => linkRecipe(fg.id, later.id, 1));
        await createFg("NODEMAND2").then((fg) => linkRecipe(fg.id, earlier.id, 1));

        const query = { ...listQuery, sortBy: "code" as const, sortOrder: "asc" as const };
        expect(codes((await getForecastRm(prisma, query)).items)).toEqual([earlier.slug, later.slug]);
        expect(codes((await getForecastRm(prisma, query, { maxRows: 1000 })).items)).toEqual([earlier.slug, later.slug]);
    });

    test("the order uses BOM demand only: an RM Issuance of the reference month does not change it", async () => {
        // A: BOM 100 + RM Issuance 900. B: BOM 500. Inactive would put A first (1,000 > 500); active puts B first.
        const a = await createRm("OA", { isOthers: true, id: "00000000-0000-4000-8000-0000000000a1" });
        const b = await createRm("OB", { isOthers: true, id: "00000000-0000-4000-8000-0000000000b1" });
        await bomUsage("A", a.id, 100);
        await bomUsage("B", b.id, 500);
        await rmIssuance(a.id, REF, 900);

        expect(codes((await getForecastRm(prisma, listQuery)).items)).toEqual([b.slug, a.slug]);
        expect(codes((await getForecastRm(prisma, listQuery, { maxRows: 1000 })).items)).toEqual([b.slug, a.slug]);
    });
});

describe("Others visibility while FG Forecast is active (BR11, review P32)", () => {
    beforeEach(async () => {
        await setMode(true);
    });

    test("VISIBLE: sortBy=code and sortBy=need_produce return the same visible id set and count; the hidden RM and FO-ALK are absent", async () => {
        const visible = await createRm("VIS", { isOthers: true });
        const hidden = await createRm("HID", { isOthers: true });
        await bomUsage("VIS", visible.id, 10);
        await bomUsage("HID", hidden.id, 20);
        await prisma.rMPlanningVisibility.create({ data: { rm_id: hidden.id, month: ANCHOR.month, year: ANCHOR.year, hidden_by: ACTOR } });
        // FO-ALK is an Others RM in an ACTIVE recipe, so only the excluded barcode keeps it out.
        // The name carries PREFIX so that the search reaches it.
        const fo = await prisma.rawMaterial.upsert({
            where: { barcode: "FO-ALK" },
            update: {},
            create: { barcode: "FO-ALK", slug: FO_ALK_TEST_SLUG, name: `${PREFIX}FO ALK`, is_others: true, updated_by: ACTOR },
        });
        await linkRecipe((await createFg("FOALK")).id, fo.id, 1);

        const base = { is_others: true, search: PREFIX, start_month: ANCHOR.month, start_year: ANCHOR.year, visibility: "VISIBLE" as const };
        const expected = [visible.slug];
        for (const sortBy of ["code", "need_produce"] as const) {
            const list = await getForecastRm(prisma, { ...base, sortBy, sortOrder: "asc", page: 1, take: 100 });
            expect(list.total).toBe(1);
            expect(codes(list.items)).toEqual(expected);
            const report = await getForecastRm(prisma, { ...base, sortBy, sortOrder: "asc" }, { maxRows: 1000 });
            expect(codes(report.items)).toEqual(expected);
        }
    });
});

describe("Forecast Others order: an excluded barcode and a hidden RM are not in the list (BR11)", () => {
    test("FO-ALK is not in the active Others list or report", async () => {
        const visible = await createRm("VIS", { isOthers: true });
        await bomUsage("VIS", visible.id, 10);
        await setMode(true);
        await prisma.rawMaterial.upsert({
            where: { barcode: "FO-ALK" },
            update: {},
            create: { barcode: "FO-ALK", slug: FO_ALK_TEST_SLUG, name: "FO ALK", is_others: true, updated_by: ACTOR },
        });
        const fo = await prisma.rawMaterial.findUniqueOrThrow({ where: { barcode: "FO-ALK" } });
        const fg = await createFg("FOALK");
        await linkRecipe(fg.id, fo.id, 1);

        const query = { is_others: true, start_month: ANCHOR.month, start_year: ANCHOR.year };
        const list = await getForecastRm(prisma, { ...query, page: 1, take: 100 });
        expect(list.items.map((item) => item.rm_slug)).not.toContain(fo.slug);
        expect(list.items.map((item) => item.rm_slug)).toContain(visible.slug);
        const report = await getForecastRm(prisma, query, { maxRows: 1000 });
        expect(report.items.map((item) => item.rm_slug)).not.toContain(fo.slug);
        expect(report.items.map((item) => item.rm_slug)).toContain(visible.slug);
    });
});
