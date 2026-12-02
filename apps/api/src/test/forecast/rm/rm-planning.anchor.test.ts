import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { runRmForecast } from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import * as rmForecastService from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import * as recipeService from "../../../modules/application/forecast/recipe/recipe.service.js";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { givePairUnit } from "../../fixtures/pair-unit.js";

const ACTOR = "rm-planning-anchor@test.local";
const RM_PREFIX = "RMAN-";
const FG_PREFIX = "RMANFG-";
const GROUP_NAME = "RMAN Kertas Tester";
const SUP_CODE = "RMAN-SUP";
const PERIOD = { start_month: 10, start_year: 2026 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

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
afterAll(async () => {
    if (previousFgForecastActive === null) await prisma.forecastSetting.deleteMany({ where: { id: FORECAST_SETTING_ID } });
    else await setMode(previousFgForecastActive);
});

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderItem.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.purchaseOrder.deleteMany({ where: { supplier: { code: SUP_CODE } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.supplier.deleteMany({ where: { code: SUP_CODE } });
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: GROUP_NAME } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: RM_PREFIX } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.rmRecommendationSetting.deleteMany({ where: { group: "TESTER" } });
    await prisma.unit.deleteMany({ where: { slug: "rman-kg" } });
    await prisma.warehouse.deleteMany({ where: { slug: "rman-qc-wh" } });
}
beforeEach(cleanup);
afterEach(cleanup);

let counter = 0;
const next = () => (counter += 1);

async function createRm(suffix: string, pairedFgId?: string) {
    return prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${suffix}`, slug: `${RM_PREFIX}${suffix}`.toLowerCase(), name: `RMAN ${suffix}`, is_others: false, unit_id: pairedFgId ? await givePairUnit(pairedFgId) : null, paired_fg_id: pairedFgId ?? null },
    });
}

async function setForecast(fgId: string, month: number, year: number, value: number) {
    await prisma.forecast.create({
        data: {
            fg_id: fgId, month, year,
            base_forecast: new Prisma.Decimal(value), final_forecast: new Prisma.Decimal(value),
            model_used: "LINEAR_REGRESSION", status: "DRAFT",
            forecast_for: monthDate(month, year), generated_in: monthDate(month, year),
        },
    });
}

/** Anchor with no recipe line, one ACTIVE member FG (paired RM, recipe line of the member RM only). */
async function createTesterGroup(options: { yieldPerUnit?: number; forecast?: number; safetyPercentage?: number; stockPerAnchorUnit?: number } = {}) {
    const n = next();
    const fg = await prisma.finishGood.create({
        data: { code: `${FG_PREFIX}${n}`, slug: `${FG_PREFIX}${n}`.toLowerCase(), name: `RMAN FG ${n}`, is_others: false, status: "ACTIVE", updated_by: ACTOR },
    });
    const anchor = await createRm(`A${n}`);
    const member = await createRm(`M${n}`, fg.id);
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: member.id, quantity: new Prisma.Decimal(1) } });
    await prisma.rmAnchorGroup.create({
        data: {
            name: `${GROUP_NAME} ${n}`,
            anchor_unit_label: "lembar",
            units_per_pack: 100,
            stock_per_anchor_unit: new Prisma.Decimal(options.stockPerAnchorUnit ?? 2),
            // 0 by default so the older cases keep their numbers; the BR14 cases pass a percentage.
            safety_percentage: new Prisma.Decimal(options.safetyPercentage ?? 0),
            items: {
                create: [
                    { rm_id: anchor.id, role: "ANCHOR" },
                    { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(options.yieldPerUnit ?? 250) },
                ],
            },
        },
    });
    await setForecast(fg.id, 10, 2026, options.forecast ?? 500);
    await setForecast(fg.id, 11, 2026, options.forecast ?? 500);
    return { fg, anchor, member, groupName: `${GROUP_NAME} ${n}` };
}

const testerQuery = (overrides: Partial<QueryForecastRmDTO> = {}): QueryForecastRmDTO => ({
    group: "TESTER", visibility: "ALL", ...PERIOD, horizon: 2, ...overrides,
} as QueryForecastRmDTO);

const BOTH_MODES = [
    { label: "FG_BOM", active: true },
    { label: "RM_ENGINE", active: false },
];

describe.each(BOTH_MODES)("TESTER tab in $label mode", ({ active }) => {
    beforeEach(async () => { await setMode(active); });

    test("forecast model projection does not label anchor-group BOM results with a stored RM model", async () => {
        const { member } = await createTesterGroup();
        const forecast_for = new Date(Date.UTC(PERIOD.start_year, PERIOD.start_month - 1, 1));
        await prisma.rMForecast.create({ data: {
            rm_id: member.id, year: PERIOD.start_year, month: PERIOD.start_month,
            forecast_for, generated_in: forecast_for, base_forecast: 50, final_forecast: 50, model_used: "HOLT_WINTERS",
        } });
        const query = testerQuery();
        const report = await rmForecastService.reportRows({
            scope: "SELECTED", selected_ids: [member.slug],
            query: { group: query.group, start_year: PERIOD.start_year, start_month: PERIOD.start_month, visibility: "ALL" },
            columns: ["rm_name", "model_used"],
        });
        expect(report.rows).toEqual([{ rm_name: member.name, model_used: null }]);
    });

    test("AC6: lists the anchor without a recipe line and its member, counted, with the member need on the anchor", async () => {
        const { anchor, member } = await createTesterGroup();

        const result = await rmForecastService.get(testerQuery());

        expect(result.total).toBe(2);
        expect(result.items.map((row) => row.rm_slug)).toEqual([anchor.slug, member.slug]);
        const [anchorRow, memberRow] = result.items;
        expect(anchorRow!.planning).toMatchObject({ group: "TESTER", anchor: { role: "ANCHOR", sheets: 4, packs: 0.04 } });
        expect(anchorRow!.planning!.monthly[0]).toMatchObject({ source_need: 4 });
        expect(memberRow!.planning).toMatchObject({ group: "TESTER", source: "FG_BOM", anchor: { role: "MEMBER" } });
        expect(memberRow!.planning!.monthly[0]).toMatchObject({ source_need: 500 });
    });

    test("BR11: a group whose member FG is FAVOURITE keeps its anchor and member in the TESTER tab", async () => {
        const { fg, anchor, member } = await createTesterGroup();
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "FAVOURITE" } });

        const result = await rmForecastService.get(testerQuery());

        expect(result.items.map((row) => row.rm_slug)).toEqual([anchor.slug, member.slug]);
    });

    test.each(["PENDING", "DISCONTINUE", "NEW_LAUNCHING"] as const)("BR11: a group whose only member FG is %s has no row in the TESTER tab", async (status) => {
        const { fg } = await createTesterGroup();
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status } });

        const result = await rmForecastService.get(testerQuery());

        expect(result.total).toBe(0);
    });

    test("a TESTER row keeps the purchase category of its preferred supplier; without one it is null", async () => {
        const { anchor, member } = await createTesterGroup();
        const supplier = await prisma.supplier.create({
            data: { code: SUP_CODE, slug: SUP_CODE.toLowerCase(), name: "RMAN supplier", is_fragrance: false, source: "LOCAL", currency: "IDR", updated_by: ACTOR },
        });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: anchor.id, unit_price: new Prisma.Decimal(1000), is_preferred: true } });

        const result = await rmForecastService.get(testerQuery());

        const bySlug = new Map(result.items.map((row) => [row.rm_slug, row.planning]));
        expect(bySlug.get(anchor.slug)).toMatchObject({ group: "TESTER", purchase_category: "LOCAL" });
        expect(bySlug.get(member.slug)).toMatchObject({ group: "TESTER", purchase_category: null });
    });

    test("AC6: search finds the group by its name and by an RM name; sort and pagination use one base query", async () => {
        const first = await createTesterGroup();
        await createTesterGroup();

        const byGroup = await rmForecastService.get(testerQuery({ search: first.groupName }));
        expect(byGroup.items.map((row) => row.rm_slug)).toEqual([first.anchor.slug, first.member.slug]);
        const byRm = await rmForecastService.get(testerQuery({ search: first.member.name }));
        expect(byRm.items.map((row) => row.rm_slug)).toEqual([first.member.slug]);

        const sorted = await rmForecastService.get(testerQuery({ sortBy: "code", sortOrder: "desc" }));
        // BR15: the code sort runs inside each role block; the anchors stay on top.
        const codesOf = (role: "ANCHOR" | "MEMBER") => sorted.items.filter((row) => row.planning!.anchor!.role === role).map((row) => row.rm_code);
        expect(sorted.items.map((row) => row.planning!.anchor!.role)).toEqual(["ANCHOR", "ANCHOR", "MEMBER", "MEMBER"]);
        expect(codesOf("ANCHOR")).toEqual([...codesOf("ANCHOR")].sort().reverse());
        expect(codesOf("MEMBER")).toEqual([...codesOf("MEMBER")].sort().reverse());

        const pageOne = await rmForecastService.get(testerQuery({ page: 1, take: 1 }));
        expect(pageOne.total).toBe(4);
        expect(pageOne.items).toHaveLength(1);
        expect(pageOne.items[0]!.planning!.anchor).toMatchObject({ role: "ANCHOR" });
        // an anchor-only page carries the whole-group need (anchor-only read)
        expect(pageOne.items[0]!.planning!.monthly[0]).toMatchObject({ source_need: 4 });
    });

    test("AC4b/AC4c/AC4d: the member row shows the paired FG stock in current_stock, its coverage, and the recommendation; the anchor row keeps its RM stock", async () => {
        const { fg, anchor, member } = await createTesterGroup({ forecast: 23_750, safetyPercentage: 25 });
        for (const [month, year] of [[12, 2026], [1, 2027]] as const) await setForecast(fg.id, month, year, 23_750);
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 14_373 } });
        // BR8: the member RM stock is ignored (cut KT arrives as FG stock).
        await prisma.rMStock.create({ data: { rm_id: member.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 82_100 } });
        await prisma.rMStock.create({ data: { rm_id: anchor.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 10 } });

        const list = await rmForecastService.get(testerQuery({ horizon: 4 }));
        const rows = new Map(list.items.map((row) => [row.rm_slug, row]));
        const detail = await rmForecastService.detail(member.slug, 10, 2026, 4);

        for (const row of [rows.get(member.slug)!, detail]) {
            expect(row.current_stock).toBe(14_373);
            expect(row.planning!).not.toHaveProperty("safety_stock_outlet");
            expect(row.planning!.safety_stock).toBe(5938);
            // BR19: the Base 86,565 rounds up to 347 whole sheets of yield 250.
            expect(row.planning!.anchor!.base_recommendation_quantity).toBe(86_565);
            expect(row.planning!.recommendation_quantity).toBe(86_750);
            // 14,373 / mean need 23,750
            expect(row.planning!.anchor!.coverage_months).toBe(0.61);
        }
        expect(rows.get(anchor.slug)!.current_stock).toBe(10);
    });

    test("AC16, AC17: the member Final is the Base rounded up to whole sheets × yield; the anchor row keeps the unrounded need", async () => {
        const { fg, anchor, member } = await createTesterGroup({ yieldPerUnit: 232, forecast: 23_750, safetyPercentage: 25 });
        for (const [month, year] of [[12, 2026], [1, 2027]] as const) await setForecast(fg.id, month, year, 23_750);
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 14_373 } });

        const list = await rmForecastService.get(testerQuery({ horizon: 4 }));
        const rows = new Map(list.items.map((row) => [row.rm_slug, row]));
        const detail = await rmForecastService.detail(member.slug, 10, 2026, 4);

        for (const row of [rows.get(member.slug)!, detail]) {
            expect(row.recommendation_quantity).toBe(86_768);
            expect(row.planning!.recommendation_quantity).toBe(86_768);
            expect(row.planning!.anchor).toMatchObject({ base_recommendation_quantity: 86_565, recommendation_sheets: 374, yield_per_anchor_unit: 232 });
        }
        // AC17: the anchor need is the uncovered member need ÷ yield × 2 KG per sheet, unrounded: 86,565 ÷ 232 × 2.
        const anchorRow = rows.get(anchor.slug)!;
        expect(anchorRow.planning!.recommendation_quantity).toBe(746.25);
        expect(anchorRow.planning!.anchor).toMatchObject({ base_recommendation_quantity: null, recommendation_sheets: null });
    });

    test("AC18: the planning report, the table CSV, and the table report carry the Base and the TESTER labels", async () => {
        const { fg, anchor, member } = await createTesterGroup({ yieldPerUnit: 232, forecast: 23_750, safetyPercentage: 25 });
        for (const [month, year] of [[12, 2026], [1, 2027]] as const) await setForecast(fg.id, month, year, 23_750);
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 14_373 } });
        const query = testerQuery({ horizon: 4 });
        const columns = ["rm_name", "recommendation_base", "recommendation"] as const;

        // GET /planning/report
        const planning = new Map((await rmForecastService.planningReport(query)).map((row) => [row.rm_slug, row]));
        expect(planning.get(member.slug)!.planning!.anchor!.base_recommendation_quantity).toBe(86_565);
        expect(planning.get(member.slug)!.recommendation_quantity).toBe(86_768);

        // GET /export?export_mode=table
        const csv = (await rmForecastService.exportCsv({ ...query, export_mode: "table", export_columns: columns.join(",") } as QueryForecastRmDTO)).toString("utf8").split("\r\n");
        expect(csv[0]).toBe("\uFEFFRM_NAME,RECOMMENDATION_BASE,RECOMMENDATION");
        expect(csv).toContain(`${member.name},86565,86768`);
        expect(csv).toContain(`${anchor.name},,746.25`);

        // POST /report/print (rows) and POST /report/csv
        const request = { scope: "ALL" as const, query, columns: [...columns] };
        const report = await rmForecastService.reportRows(request);
        expect(report.columns).toEqual([
            { key: "rm_name", label: "Material / Kode" },
            { key: "recommendation_base", label: "Rekomendasi Base" },
            { key: "recommendation", label: "Final Rekomendasi" },
        ]);
        expect(report.rows).toContainEqual({ rm_name: member.name, recommendation_base: 86_565, recommendation: 86_768 });
        expect(report.rows).toContainEqual({ rm_name: anchor.name, recommendation_base: null, recommendation: 746.25 });
        const reportCsv = (await rmForecastService.reportCsv(request)).toString("utf8").split("\r\n");
        expect(reportCsv[0]).toBe("\uFEFFMaterial / Kode,Rekomendasi Base,Final Rekomendasi");
        expect(reportCsv).toContain(`${member.name},86565,86768`);
    });

    test("AC18: outside the TESTER tab the Final column keeps the label Rekomendasi and the Base is empty", async () => {
        const report = await rmForecastService.reportRows({ scope: "ALL", query: testerQuery({ group: "FFO" }), columns: ["recommendation_base", "recommendation"] });
        expect(report.columns).toEqual([
            { key: "recommendation_base", label: "Rekomendasi Base" },
            { key: "recommendation", label: "Rekomendasi" },
        ]);
    });

    test("AC16: a member Base of 0 keeps a Final of 0", async () => {
        const { fg, member } = await createTesterGroup({ yieldPerUnit: 232 });
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 5_000 } });

        const row = (await rmForecastService.get(testerQuery())).items.find((item) => item.rm_slug === member.slug)!;

        expect(row.planning!.recommendation_quantity).toBe(0);
        expect(row.planning!.anchor).toMatchObject({ base_recommendation_quantity: 0, recommendation_sheets: 0 });
    });

    test("AC12: with two groups, every anchor comes first, then the members, before pagination and in the report", async () => {
        const a = await createTesterGroup();
        const b = await createTesterGroup();
        const expected = [a.anchor.slug, b.anchor.slug, a.member.slug, b.member.slug];

        const list = await rmForecastService.get(testerQuery());
        expect(list.items.map((row) => row.rm_slug)).toEqual(expected);

        const paged = await Promise.all([1, 2, 3, 4].map((page) => rmForecastService.get(testerQuery({ page, take: 1 }))));
        expect(paged.flatMap((result) => result.items.map((row) => row.rm_slug))).toEqual(expected);
        expect(paged.every((result) => result.total === 4)).toBe(true);

        const report = await rmForecastService.planningReport(testerQuery());
        expect(report.map((row) => row.rm_slug)).toEqual(expected);
    });

    test("AC12: a user sort applies inside each role block, so the anchors stay on top", async () => {
        const a = await createTesterGroup();
        const b = await createTesterGroup();

        const list = await rmForecastService.get(testerQuery({ sortBy: "code", sortOrder: "desc" }));
        const slugs = list.items.map((row) => row.rm_slug);
        expect(slugs).toEqual([b.anchor.slug, a.anchor.slug, b.member.slug, a.member.slug]);

        const byNeed = await rmForecastService.get(testerQuery({ sortBy: "need_produce", sortOrder: "asc" }));
        expect(byNeed.items.slice(0, 2).map((row) => row.planning!.anchor!.role)).toEqual(["ANCHOR", "ANCHOR"]);
        expect(byNeed.items.slice(2).map((row) => row.planning!.anchor!.role)).toEqual(["MEMBER", "MEMBER"]);
    });

    test("AC6: the report and the table CSV carry the anchor with its member need", async () => {
        const { anchor } = await createTesterGroup();

        const rows = await rmForecastService.planningReport(testerQuery());
        expect(rows.map((row) => row.rm_slug)).toContain(anchor.slug);
        expect(rows.find((row) => row.rm_slug === anchor.slug)!.planning!.total_need).toBe(8);

        const csv = (await rmForecastService.exportCsv({ ...testerQuery(), export_mode: "table" } as QueryForecastRmDTO)).toString("utf8");
        expect(csv).toContain(anchor.barcode!);
    });

    test("a saved TESTER horizon and open PO months win over the query", async () => {
        await createTesterGroup();
        await prisma.rmRecommendationSetting.upsert({
            where: { group: "TESTER" },
            create: { group: "TESTER", need_horizon: 1, open_po_months: 2 },
            update: { need_horizon: 1, open_po_months: 2 },
        });

        const list = await rmForecastService.get(testerQuery({ horizon: 3 }));
        expect(list.items[0]!.planning!.monthly).toHaveLength(1);
        const report = await rmForecastService.planningReport(testerQuery({ horizon: 3 }));
        expect(report[0]!.planning!.monthly).toHaveLength(1);
    });

    test("AC6b: the detail of a group RM answers 200 without an RM run", async () => {
        const { anchor, member } = await createTesterGroup();

        const detail = await rmForecastService.detail(anchor.slug, 10, 2026, 2);
        expect(detail.planning).toMatchObject({ group: "TESTER", source: "FG_BOM", anchor: { role: "ANCHOR" } });
        expect((await rmForecastService.detail(member.slug, 10, 2026, 2)).planning!.monthly[0]).toMatchObject({ source_need: 500 });
    });
});

describe("C4/C17 magnitude guard scope", () => {
    test("C4: a member source need above the BOM magnitude answers 400 in list and detail, even with an override of 0", async () => {
        await setMode(true);
        const { fg, member } = await createTesterGroup({ yieldPerUnit: 1_000_000, forecast: 10_000_000_000 });
        await prisma.fGRecipeItem.updateMany({ where: { fg_id: fg.id, rm_id: member.id }, data: { quantity: new Prisma.Decimal(1_000_000) } });
        await prisma.rMNeedOverride.createMany({ data: [10, 11].map((month) => ({
            rm_id: member.id, month, year: 2026, quantity: new Prisma.Decimal(0), created_by: ACTOR,
        })) });

        await expect(rmForecastService.get(testerQuery())).rejects.toMatchObject({ statusCode: 400 });
        await expect(rmForecastService.detail(member.slug, 10, 2026, 2)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("AB8: a member Final above the BOM magnitude answers 400 with the group name", async () => {
        await setMode(true);
        const { member, groupName } = await createTesterGroup({ yieldPerUnit: 1_000_000 });
        // Base 9,007,199,254,740,000 passes the guard; 9,007,199,255 whole sheets × 1,000,000 does not.
        await prisma.rMNeedOverride.createMany({ data: [
            { rm_id: member.id, month: 10, year: 2026, quantity: new Prisma.Decimal("9007199254740000"), created_by: ACTOR },
            { rm_id: member.id, month: 11, year: 2026, quantity: new Prisma.Decimal(0), created_by: ACTOR },
        ] });

        await expect(rmForecastService.get(testerQuery())).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining(`Grup anchor ${groupName}`) });
        await expect(rmForecastService.detail(member.slug, 10, 2026, 2)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("C17: an RM_ENGINE RM outside any group keeps the unguarded aggregate (1e16)", async () => {
        await setMode(false);
        const rm = await createRm("OUTSIDE");
        await Promise.all([10, 11].map((month) => prisma.rMForecast.create({
            data: {
                rm_id: rm.id, month, year: 2026, status: "DRAFT", need_produce: new Prisma.Decimal(0),
                base_forecast: new Prisma.Decimal(5e15), final_forecast: new Prisma.Decimal(5e15),
                forecast_for: monthDate(month, 2026), generated_in: monthDate(10, 2026),
            },
        })));

        const list = await rmForecastService.get({ visibility: "ALL", ...PERIOD, horizon: 2, search: rm.name } as QueryForecastRmDTO);
        expect(list.items.find((row) => row.rm_slug === rm.slug)!.planning!.total_need).toBe(1e16);
        const detail = await rmForecastService.detail(rm.slug, 10, 2026, 2);
        expect(detail.planning!.total_need).toBe(1e16);
    });
});

describe("TESTER in RM_ENGINE mode", () => {
    beforeEach(async () => { await setMode(false); });

    test("AC6b: the detail of an RM outside a group still needs an RM run (404)", async () => {
        const plain = await createRm("PLAIN");

        await expect(rmForecastService.detail(plain.slug, 10, 2026, 2)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("C2: grouped RM sort by their FG-path need, not the persisted need; plain RM keep the persisted need", async () => {
        const high = await createTesterGroup({ forecast: 500 });
        const low = await createTesterGroup({ forecast: 1 });
        const plain = await createRm("PLAINSORT");
        const persist = (rmId: string, needProduce: number) => prisma.rMForecast.create({
            data: {
                rm_id: rmId, month: 10, year: 2026, status: "DRAFT", need_produce: new Prisma.Decimal(needProduce),
                base_forecast: new Prisma.Decimal(0), final_forecast: new Prisma.Decimal(0),
                forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
            },
        });
        // The low group member carries a large persisted need; the high one carries none.
        await persist(low.member.id, 50);
        await persist(plain.id, 7);

        const desc = await rmForecastService.get(testerQuery({ sortBy: "need_produce", sortOrder: "desc" }));
        // BR15: anchors first, the need sort inside each role block.
        expect(desc.items.map((row) => row.rm_slug)).toEqual([high.anchor.slug, low.anchor.slug, high.member.slug, low.member.slug]);
        const asc = await rmForecastService.get(testerQuery({ sortBy: "need_produce", sortOrder: "asc" }));
        expect(asc.items.map((row) => row.rm_slug)).toEqual([low.anchor.slug, high.anchor.slug, low.member.slug, high.member.slug]);
    });

    test("C14: a member whose FG is DISCONTINUE uses the FG path (0) in the unfiltered list, the detail, and the sort", async () => {
        const stale = await createTesterGroup({ forecast: 500 });
        const live = await createTesterGroup({ forecast: 100 });
        await prisma.finishGood.update({ where: { id: stale.fg.id }, data: { status: "DISCONTINUE" } });
        await prisma.rMForecast.create({
            data: {
                rm_id: stale.member.id, month: 10, year: 2026, status: "DRAFT", need_produce: new Prisma.Decimal(321),
                base_forecast: new Prisma.Decimal(321), final_forecast: new Prisma.Decimal(321),
                forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
            },
        });
        const unfiltered = (overrides: Partial<QueryForecastRmDTO> = {}) =>
            testerQuery({ group: undefined, search: "RMAN M", ...overrides });

        const list = await rmForecastService.get(unfiltered());
        const row = list.items.find((item) => item.rm_slug === stale.member.slug)!;
        expect(row.planning).toMatchObject({ source: "FG_BOM", anchor: { role: "MEMBER" } });
        expect(row.planning!.monthly[0]).toMatchObject({ source_need: 0 });

        const detail = await rmForecastService.detail(stale.member.slug, 10, 2026, 2);
        expect(detail.planning).toMatchObject({ source: "FG_BOM", anchor: { role: "MEMBER" } });
        expect(detail.planning!.monthly[0]).toMatchObject({ source_need: 0 });

        const desc = await rmForecastService.get(unfiltered({ sortBy: "need_produce", sortOrder: "desc" }));
        expect(desc.items.map((item) => item.rm_slug)).toEqual([live.member.slug, stale.member.slug]);
    });

    test("AC8: the RM engine run writes the same output and history for group RM before and after the group exists", async () => {
        const n = next();
        const fg = await prisma.finishGood.create({
            data: { code: `${FG_PREFIX}RUN${n}`, slug: `${FG_PREFIX}run${n}`.toLowerCase(), name: `RMAN FG run ${n}`, is_others: false, status: "ACTIVE", updated_by: ACTOR },
        });
        const anchor = await createRm(`RA${n}`);
        const member = await createRm(`RM${n}`, fg.id);
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.createMany({ data: [
            { fg_id: fg.id, rm_id: member.id, quantity: new Prisma.Decimal(1) },
            { fg_id: fg.id, rm_id: anchor.id, quantity: new Prisma.Decimal(2) },
        ] });
        const channel = await prisma.issuanceChannel.create({ data: { code: `${RM_PREFIX}CH${n}`, name: `RMAN channel ${n}`, created_by: ACTOR } });
        await prisma.fGIssuance.createMany({
            data: Array.from({ length: 14 }, (_, index) => {
                const date = new Date(Date.UTC(2026, 8 - index, 1));
                return { fg_id: fg.id, channel_id: channel.id, year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, qty: 100, created_by: ACTOR };
            }),
        });
        const output = async () => {
            const rmIds = [anchor.id, member.id];
            const forecasts = await prisma.rMForecast.findMany({ where: { rm_id: { in: rmIds } }, orderBy: [{ rm_id: "asc" }, { year: "asc" }, { month: "asc" }] });
            const safety = await prisma.rMSafetyStock.findMany({ where: { rm_id: { in: rmIds } }, orderBy: [{ rm_id: "asc" }, { year: "asc" }, { month: "asc" }] });
            const strip = <T extends { id: number | string; created_at: Date; updated_at: Date }>(row: T) => {
                const { id: _id, created_at: _created, updated_at: _updated, ...rest } = row;
                return rest;
            };
            return { forecasts: forecasts.map(strip), safety: safety.map(strip) };
        };
        const runBoth = async () => {
            for (const rm of [anchor, member]) {
                await runRmForecast(prisma, { rm_slug: rm.slug, start_month: 10, start_year: 2026, horizon: 2, model_used: "AUTO" }, ACTOR);
            }
        };
        const supplier = await prisma.supplier.create({
            data: { code: SUP_CODE, slug: SUP_CODE.toLowerCase(), name: "RMAN supplier", currency: "IDR", updated_by: ACTOR },
        });
        await prisma.supplierMaterial.createMany({
            data: [anchor, member].map((rm) => ({ supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm.id, unit_price: new Prisma.Decimal(1), is_preferred: true, lead_time: 30 })),
        });

        await runBoth();
        const before = await output();
        expect(before.forecasts.length).toBeGreaterThan(0);

        await prisma.rmAnchorGroup.create({
            data: {
                name: `${GROUP_NAME} run ${n}`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: new Prisma.Decimal(2),
                items: { create: [
                    { rm_id: anchor.id, role: "ANCHOR" },
                    { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(250) },
                ] },
            },
        });
        await runBoth();

        expect(await output()).toEqual(before);
    });

    test("AC8: group RM equal the FG_BOM values, other RM keep the engine value, and the read writes no RM run row", async () => {
        const { anchor, member } = await createTesterGroup();
        const plain = await createRm("ENGINE");
        await prisma.rMForecast.create({
            data: {
                rm_id: plain.id, month: 10, year: 2026, status: "DRAFT",
                base_forecast: new Prisma.Decimal(321), final_forecast: new Prisma.Decimal(321),
                forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
            },
        });
        const runRowsBefore = await prisma.rMForecast.count({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });

        const engine = await rmForecastService.get({ visibility: "ALL", search: RM_PREFIX, ...PERIOD, horizon: 2 } as QueryForecastRmDTO);
        const engineRows = new Map(engine.items.map((row) => [row.rm_slug, row]));
        await setMode(true);
        const bom = await rmForecastService.get(testerQuery());
        const bomRows = new Map(bom.items.map((row) => [row.rm_slug, row]));

        // The TESTER view applies the saved horizon, so compare the months both reads share.
        const firstMonth = (row: { planning?: { monthly: Array<{ source_need: number }> } | undefined } | undefined) =>
            row?.planning?.monthly.slice(0, 2).map((m) => m.source_need);
        expect(firstMonth(engineRows.get(anchor.slug))).toEqual(firstMonth(bomRows.get(anchor.slug)));
        expect(firstMonth(engineRows.get(member.slug))).toEqual(firstMonth(bomRows.get(member.slug)));
        expect(engineRows.get(plain.slug)?.planning).toMatchObject({ source: "RM_ENGINE" });
        expect(engineRows.get(plain.slug)?.planning?.monthly[0]).toMatchObject({ source_need: 321 });
        expect(await prisma.rMForecast.count({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } })).toBe(runRowsBefore);
    });
});

describe("AC6a open PO outside the horizon", () => {
    test("member need 232, yield 232, no stock, open PO 232 due after the horizon: member and anchor are both 0", async () => {
        await setMode(true);
        const { member, anchor } = await createTesterGroup({ yieldPerUnit: 232, forecast: 232 });
        await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } }, month: 11 } });
        const supplier = await prisma.supplier.create({
            data: { code: SUP_CODE, slug: SUP_CODE.toLowerCase(), name: "RMAN supplier", currency: "IDR", updated_by: ACTOR },
        });
        await prisma.purchaseOrder.create({
            data: {
                slug: "rman-po-1", po_number: "PO-RMAN1", supplier_id: supplier.id, source: "MANUAL", status: "ORDERED",
                currency: "IDR", exchange_rate: new Prisma.Decimal(1), version: 1, po_date: monthDate(3, 2027),
                total_amount: new Prisma.Decimal(232000), total_amount_idr: new Prisma.Decimal(232000),
                supplier_payable_amount: new Prisma.Decimal(232000), supplier_payable_amount_idr: new Prisma.Decimal(232000),
                created_by: ACTOR, updated_by: ACTOR,
                items: { create: [{
                    slug: "rman-po-1-item", rm_id: member.id, rm_name_snapshot: "RMAN", rm_uom_snapshot: "PCS",
                    ordered_qty: new Prisma.Decimal(232), cancelled_qty: new Prisma.Decimal(0), manual_qty: new Prisma.Decimal(232),
                    unit_price: new Prisma.Decimal(1000),
                }] },
            },
        });

        const result = await rmForecastService.get(testerQuery({ horizon: 1 }));
        const rows = new Map(result.items.map((row) => [row.rm_slug, row]));

        expect(rows.get(member.slug)!.planning!.recommendation_quantity).toBe(0);
        expect(rows.get(anchor.slug)!.planning!.monthly[0]).toMatchObject({ source_need: 0 });
        expect(rows.get(anchor.slug)!.planning!.recommendation_quantity).toBe(0);
    });
});

describe("anchor override on the row", () => {
    test("README handover-to-fg AC6: RM in QC (HOLD + GOOD, REJECT out) shows as in_qc_quantity and lowers the recommendation; stock is unchanged", async () => {
        const { anchor } = await createTesterGroup({ forecast: 0 });
        const other = await prisma.finishGood.create({
            data: { code: `${FG_PREFIX}Q${next()}`, slug: `${FG_PREFIX}q${next()}`, name: "RMAN in QC", is_others: false, status: "ACTIVE", updated_by: ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: other.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: other.id, rm_id: anchor.id, quantity: new Prisma.Decimal(1) } });
        await setForecast(other.id, 10, 2026, 200);
        const qc = await prisma.warehouse.create({ data: { slug: "rman-qc-wh", name: "RMAN QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        await prisma.rMStock.createMany({ data: [
            { rm_id: anchor.id, location_id: qc.id, stock_condition: "HOLD", period_month: monthDate(10, 2026), qty: 60 },
            { rm_id: anchor.id, location_id: qc.id, stock_condition: "GOOD", period_month: monthDate(10, 2026), qty: 30.25 },
            { rm_id: anchor.id, location_id: qc.id, stock_condition: "REJECT", period_month: monthDate(10, 2026), qty: 10 },
        ] });

        const list = await rmForecastService.get(testerQuery());
        const row = list.items.find((item) => item.rm_slug === anchor.slug)!;

        expect(row.in_qc_quantity).toBe(90.25);
        expect(row.current_stock).toBe(0);
        // need 200 − in QC 90.25.
        expect(row.planning!.recommendation_quantity).toBe(109.75);
    });

    test("audit #5: the anchor row carries the stock units per pack; a member row carries none", async () => {
        const { anchor, member } = await createTesterGroup();
        const list = await rmForecastService.get(testerQuery());
        const rows = new Map(list.items.map((row) => [row.rm_slug, row]));
        // 100 sheets per pack × 2 stock units per sheet.
        expect(rows.get(anchor.slug)!.planning!.anchor!.stock_per_pack).toBe(200);
        expect(rows.get(member.slug)!.planning!.anchor!.stock_per_pack).toBeNull();
    });

    test("rm-stock BR9: a member row has no RM last balance; the anchor row carries its own", async () => {
        const { anchor, member } = await createTesterGroup();
        const september = new Date(Date.UTC(2026, 8, 1));
        await prisma.rMStock.create({ data: { rm_id: member.id, location_id: "RMAN-LOC", period_month: september, qty: 500 } });
        await prisma.rMStock.create({ data: { rm_id: anchor.id, location_id: "RMAN-LOC", period_month: september, qty: 7 } });

        const rows = new Map((await rmForecastService.get(testerQuery())).items.map((row) => [row.rm_slug, row]));

        expect(rows.get(member.slug)!.stock_last_balance).toBeNull();
        expect(rows.get(anchor.slug)!.stock_last_balance).toEqual({ period_month: "2026-09", qty: 7 });
    });

    test("a member row carries its yield per anchor unit; the anchor row carries none", async () => {
        const { anchor, member } = await createTesterGroup({ yieldPerUnit: 144 });
        const list = await rmForecastService.get(testerQuery());
        const rows = new Map(list.items.map((row) => [row.rm_slug, row]));
        expect(rows.get(member.slug)!.planning!.anchor!.yield_per_anchor_unit).toBe(144);
        expect(rows.get(anchor.slug)!.planning!.anchor!.yield_per_anchor_unit).toBeNull();
    });

    test("the row carries the RM stock unit name (uom) for the unit labels", async () => {
        const { anchor } = await createTesterGroup();
        const unit = await prisma.unit.create({ data: { name: "KG", slug: "rman-kg" } });
        await prisma.rawMaterial.update({ where: { id: anchor.id }, data: { unit_id: unit.id } });

        const list = await rmForecastService.get(testerQuery());

        expect(list.items.find((row) => row.rm_slug === anchor.slug)!.uom).toBe("KG");
    });

    test("audit #4: anchor coverage uses the anchor's effective need in KG (non-member need and override included) over its effective horizon", async () => {
        const { anchor } = await createTesterGroup({ forecast: 0 });
        // Non-member FG with a recipe line of the anchor: 100 × 1 = 100 KG per month.
        const other = await prisma.finishGood.create({
            data: { code: `${FG_PREFIX}NM${next()}`, slug: `${FG_PREFIX}nm${next()}`, name: "RMAN non-member", is_others: false, status: "ACTIVE", updated_by: ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: other.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: other.id, rm_id: anchor.id, quantity: new Prisma.Decimal(1) } });
        // The TESTER view uses its saved horizon (default 4).
        for (const [month, year] of [[10, 2026], [11, 2026], [12, 2026], [1, 2027]] as const) await setForecast(other.id, month, year, 100);
        await prisma.rMStock.create({ data: { rm_id: anchor.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 300 } });

        const before = await rmForecastService.get(testerQuery());
        const anchorRow = () => before.items.find((row) => row.rm_slug === anchor.slug)!;
        // 300 KG ÷ mean 100 KG = 3 months (the members are fully covered, so member sheets alone gave null).
        expect(anchorRow().planning!.anchor!.coverage_months).toBe(3);

        await prisma.rMNeedOverride.create({ data: { rm_id: anchor.id, month: 10, year: 2026, quantity: new Prisma.Decimal(200), created_by: ACTOR } });
        const overridden = await rmForecastService.get(testerQuery());
        // effective need 200, 100, 100, 100 → mean 125 → 2.4 months.
        expect(overridden.items.find((row) => row.rm_slug === anchor.slug)!.planning!.anchor!.coverage_months).toBe(2.4);
    });

    test("C4: anchor coverage above the BOM magnitude answers 400 and names the group", async () => {
        const { anchor, groupName } = await createTesterGroup({ forecast: 0 });
        const other = await prisma.finishGood.create({
            data: { code: `${FG_PREFIX}OV${next()}`, slug: `${FG_PREFIX}ov${next()}`, name: "RMAN overflow", is_others: false, status: "ACTIVE", updated_by: ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: other.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: other.id, rm_id: anchor.id, quantity: new Prisma.Decimal(1) } });
        // Need only in M1 of a 4-month horizon: mean 0.25 KG.
        await setForecast(other.id, 10, 2026, 1);
        // 9e15 KG ÷ mean 0.25 KG = 3.6e16 months, above the MAX_SAFE_INTEGER BOM limit.
        await prisma.rMStock.create({ data: { rm_id: anchor.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: new Prisma.Decimal("9000000000000000") } });

        await expect(rmForecastService.get(testerQuery())).rejects.toMatchObject({
            statusCode: 400,
            message: expect.stringContaining(groupName),
        });
    });

    test("audit #11: a member horizon longer than the anchor horizon does not inflate the anchor safety", async () => {
        const { anchor, member, fg } = await createTesterGroup({ forecast: 100, yieldPerUnit: 1, safetyPercentage: 100 });
        for (const [month, year] of [[12, 2026], [1, 2027]] as const) await setForecast(fg.id, month, year, 100);
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: member.id, total_need_horizon: 4 } });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: anchor.id, total_need_horizon: 2 } });
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 300 } });

        const list = await rmForecastService.get(testerQuery({ horizon: 4 }));
        const anchorRow = list.items.find((row) => row.rm_slug === anchor.slug)!;
        // Anchor horizon 2: stock 300 covers M1, M2 (200) and the safety (100); the anchor needs nothing.
        expect(anchorRow.planning!.safety_stock).toBe(0);
        expect(anchorRow.planning!.recommendation_quantity).toBe(0);
        // Review F4: the member coverage still uses the member's own 4-month horizon: 300 ÷ mean 100 = 3.
        const memberRow = list.items.find((row) => row.rm_slug === member.slug)!;
        expect(memberRow.planning!.effective_horizon).toBe(4);
        expect(memberRow.planning!.anchor!.coverage_months).toBe(3);
    });

    test("review F5: the anchor total need sums unrounded months and rounds once", async () => {
        // yield 250, 2 stock units per sheet: 251 pcs → 1.004 sheets → 2.008 per month, 3 months.
        const { anchor, fg } = await createTesterGroup({ forecast: 251 });
        await setForecast(fg.id, 12, 2026, 251);
        await prisma.rmRecommendationSetting.create({ data: { group: "TESTER", need_horizon: 3, open_po_months: 3 } });

        const list = await rmForecastService.get(testerQuery({ horizon: 3 }));
        const anchorRow = list.items.find((row) => row.rm_slug === anchor.slug)!;

        expect(anchorRow.planning!.monthly.slice(0, 3).map((month) => month.effective_need)).toEqual([2.01, 2.01, 2.01]);
        // 3 × 2.008 = 6.024 → 6.02, not 3 × 2.01 = 6.03.
        expect(anchorRow.planning!.total_need).toBe(6.02);
        expect(anchorRow.planning!.recommendation_quantity).toBe(6.02);
    });

    test("review F4: member coverage uses the member horizon even when the anchor horizon is shorter", async () => {
        const { anchor, member, fg } = await createTesterGroup({ forecast: 100, yieldPerUnit: 1 });
        for (const [month, year] of [[12, 2026], [1, 2027]] as const) await setForecast(fg.id, month, year, 1000);
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: member.id, total_need_horizon: 4 } });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: anchor.id, total_need_horizon: 2 } });
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "RMAN-LOC", period_month: monthDate(10, 2026), qty: 200 } });

        const list = await rmForecastService.get(testerQuery({ horizon: 4 }));
        const memberRow = list.items.find((row) => row.rm_slug === member.slug)!;

        // 200 ÷ mean(100, 100, 1000, 1000) = 0.36 months, not 200 ÷ mean(100, 100) = 2.
        expect(memberRow.planning!.anchor!.coverage_months).toBe(0.36);
    });

    test("BR10: an anchor override shows anchor_overridden and changes no member row", async () => {
        await setMode(true);
        const { anchor, member } = await createTesterGroup();
        const before = await rmForecastService.get(testerQuery());
        await prisma.rMNeedOverride.create({ data: { rm_id: anchor.id, month: 10, year: 2026, quantity: new Prisma.Decimal(99), created_by: ACTOR } });

        const after = await rmForecastService.get(testerQuery());
        const rows = new Map(after.items.map((row) => [row.rm_slug, row]));

        expect(rows.get(anchor.slug)!.planning!.anchor).toMatchObject({ anchor_overridden: true });
        expect(rows.get(anchor.slug)!.planning!.monthly[0]).toMatchObject({ source_need: 4, override_need: 99, effective_need: 99 });
        expect(rows.get(member.slug)!.planning!.monthly).toEqual(before.items.find((row) => row.rm_slug === member.slug)!.planning!.monthly);
    });
});

describe("rm-model-safety: the Model safety line on anchor group reads (FG Forecast active)", () => {
    const NOV = { month: 11, year: 2026 };
    const LATER_MONTHS = [{ month: 12, year: 2026 }, { month: 1, year: 2027 }, { month: 2, year: 2027 }];
    const BOM_BOUND_MESSAGE = "Hasil perhitungan BOM melebihi batas angka yang didukung";
    const novTesterQuery = () => testerQuery({ start_month: NOV.month, start_year: NOV.year, horizon: 4 });

    beforeEach(async () => { await setMode(true); });

    type ModelM1 = { base: string; final: string; actionable: boolean };
    type SafetyRow = { quantity: string; ratio: string; additional: string };

    /** A Model (LINEAR_REGRESSION) M1 row of 11/2026, its `fg_safety_stocks` row, and later rows with Base = Final. */
    async function setModelForecast(fgId: string, m1: ModelM1, safety: SafetyRow | null, later: number[] = []): Promise<void> {
        await prisma.forecast.create({
            data: {
                fg_id: fgId, ...NOV,
                base_forecast: new Prisma.Decimal(m1.base), final_forecast: new Prisma.Decimal(m1.final),
                model_used: "LINEAR_REGRESSION", is_actionable: m1.actionable, status: "DRAFT",
                forecast_for: monthDate(NOV.month, NOV.year), generated_in: monthDate(NOV.month, NOV.year),
            },
        });
        for (const [index, value] of later.entries()) {
            const period = LATER_MONTHS[index]!;
            await prisma.forecast.create({
                data: {
                    fg_id: fgId, ...period,
                    base_forecast: new Prisma.Decimal(value), final_forecast: new Prisma.Decimal(value),
                    model_used: "LINEAR_REGRESSION", status: "DRAFT",
                    forecast_for: monthDate(period.month, period.year), generated_in: monthDate(NOV.month, NOV.year),
                },
            });
        }
        if (safety) {
            await prisma.fGSafetyStock.create({
                data: {
                    fg_id: fgId, ...NOV, mean_absolute_error: 0, z_value_used: 1.65,
                    safety_stock_quantity: new Prisma.Decimal(safety.quantity),
                    safety_stock_ratio: new Prisma.Decimal(safety.ratio),
                    additional_ratio: new Prisma.Decimal(safety.additional),
                },
            });
        }
    }

    /** A regular ACTIVE FG outside every group, with one recipe line of `rmId`. */
    async function createRecipeFg(suffix: string, rmId: string, quantity: string) {
        const fg = await prisma.finishGood.create({
            data: { code: `${FG_PREFIX}${suffix}`, slug: `${FG_PREFIX}${suffix}`.toLowerCase(), name: `RMAN FG ${suffix}`, is_others: false, status: "ACTIVE", updated_by: ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rmId, quantity: new Prisma.Decimal(quantity) } });
        return fg;
    }

    /**
     * AC9 c: FG Y of AC7 with stock 0 is the paired FG of member RM M in valid group G with anchor RM A. The recipe of
     * FG Y holds only RM M (multiplier 1) and RM A, so G stays valid. Member horizon 1, group safety 10%, yield 2, and
     * anchor conversion 1 (AC19 b). FG Y: Base M1 200, % sistem 35, % manual 0, Final M1 270 on the first month of its
     * run, M2–M4 100. The Safety FC 50 is not read on the first month (BR4).
     */
    async function createModelMemberGroup() {
        const group = await createTesterGroup({ yieldPerUnit: 2, safetyPercentage: 10, stockPerAnchorUnit: 1 });
        await prisma.forecast.deleteMany({ where: { fg_id: group.fg.id } });
        await prisma.fGRecipeItem.create({ data: { fg_id: group.fg.id, rm_id: group.anchor.id, quantity: new Prisma.Decimal(1) } });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: group.member.id, total_need_horizon: 1 } });
        await setModelForecast(group.fg.id, { base: "200", final: "270", actionable: true }, { quantity: "50", ratio: "35", additional: "0" }, [100, 100, 100]);
        return group;
    }

    test("AC9 c: RM M keeps the gross M1 270 and safety 27 of member FG Y; Komposisi bahan of FG Y reads M1 200 and safety line 70 (before T6: 270 and 0)", async () => {
        const { fg, member } = await createModelMemberGroup();

        const list = await rmForecastService.get(novTesterQuery());
        const detail = await rmForecastService.detail(member.slug, NOV.month, NOV.year, 4);
        const recipes = await recipeService.list({ search: fg.code, start_month: NOV.month, start_year: NOV.year, horizon: 4 } as QueryFGRecipeDTO);

        // RM planning reads FG Y as a member (BR8): gross M1 270 and ROUND(270 × 10 ÷ 100) = 27, the same as before T6.
        for (const row of [list.items.find((item) => item.rm_slug === member.slug)!, detail]) {
            expect(row.planning).toMatchObject({ source: "FG_BOM", anchor: { role: "MEMBER" }, safety_stock: 27 });
            expect(row.planning!.monthly[0]).toMatchObject({ source_need: 270 });
        }
        // Recipe passes no member set, so FG Y is a regular Model FG there (BR7): S = 200 × 35 ÷ 100 = 70, M1 read 270 − 70.
        const calculation = recipes.items.find((item) => item.fg_slug === fg.slug)!.calculation!;
        expect(calculation.forecast[0]!.amount).toEqual({ available: true, value: 200 });
        expect(calculation.safety_stock).toEqual({ available: true, value: 70 });
        const memberLine = calculation.ingredients.find((line) => line.rm_slug === member.slug)!;
        expect(memberLine.monthly[0]!.amount).toEqual({ available: true, value: 200 });
        expect(memberLine.safety_stock).toEqual({ available: true, value: 70 });
    });

    test("AC19 b: sortBy need_produce desc, take 1, no group filter pages RM M (270, safety 27), RM T (230), RM A (135) (before T6: the same)", async () => {
        const { member, anchor } = await createModelMemberGroup();
        // RM T: need 230 from a Model FG whose M1 row is not the first month of its run and has no safety row (S = 0).
        const rmT = await createRm(`T${next()}`);
        const fgT = await createRecipeFg(`T${next()}`, rmT.id, "1");
        await setModelForecast(fgT.id, { base: "230", final: "230", actionable: false }, null);
        // No TESTER group filter; the search narrows the list to the three fixture RM by their code.
        const query = {
            visibility: "ALL", start_month: NOV.month, start_year: NOV.year, horizon: 4,
            search: RM_PREFIX, sortBy: "need_produce", sortOrder: "desc", take: 1,
        } as QueryForecastRmDTO;

        const pages = await Promise.all([1, 2, 3].map((page) => rmForecastService.get({ ...query, page })));

        // The sort read and the page read both pass the member set, so RM M keeps the gross M1 270 of FG Y.
        // RM A: the uncovered member M1 270 ÷ yield 2 × conversion 1 = 135.
        expect(pages.map((page) => page.total)).toEqual([3, 3, 3]);
        expect(pages.map((page) => page.items.map((row) => row.rm_slug))).toEqual([[member.slug], [rmT.slug], [anchor.slug]]);
        expect(pages.map((page) => page.items[0]!.need_produce)).toEqual([270, 230, 135]);
        expect(pages[0]!.items[0]!.planning).toMatchObject({ anchor: { role: "MEMBER" }, safety_stock: 27 });
    });

    test("AC15: anchor RM R of the non-member Model FG X gets planning.safety_stock 160 and need M1 440 (before T6: 0 and 600)", async () => {
        const { fg: memberFg, anchor } = await createTesterGroup();
        // The member FG has no forecast row in the cover horizon 11/2026–2/2027, so the members add no need and no safety.
        await prisma.forecast.deleteMany({ where: { fg_id: memberFg.id } });
        // FG X of the common data: Base M1 200, Safety FC 70, % sistem 35, % manual 5, Manual Ratio 10, Final M1 300,
        // M2 90, M3 95, M4 95, FG stock 0, 2 RM R per FG X. S = 80, M1 read 220, safety line 80.
        const fgX = await createRecipeFg(`X${next()}`, anchor.id, "2");
        await setModelForecast(fgX.id, { base: "200", final: "300", actionable: true }, { quantity: "70", ratio: "35", additional: "5" }, [90, 95, 95]);

        const list = await rmForecastService.get(novTesterQuery());
        const detail = await rmForecastService.detail(anchor.slug, NOV.month, NOV.year, 4);

        for (const row of [list.items.find((item) => item.rm_slug === anchor.slug)!, detail]) {
            expect(row.planning).toMatchObject({ source: "FG_BOM", anchor: { role: "ANCHOR" }, safety_stock: 160 });
            expect(row.planning!.monthly[0]).toMatchObject({ source_need: 440 });
        }
    });

    test("AC18 b: an RM safety above the bound from a non-member FG of an anchor RM answers 400 with the group prefix on list and detail (before T6: 200, Safety Stock 0)", async () => {
        const { anchor, groupName } = await createTesterGroup();
        // Base 1,000, % sistem 35, % manual 999.99, Final 1: S = 10,349.9, safety line 10,350, inside the bound.
        // × recipe 999,999,999,999 = 10,349,999,999,989,650 > MAX_SAFE_INTEGER, found by the anchor source guard.
        const fg = await createRecipeFg(`OVB${next()}`, anchor.id, "999999999999");
        await setModelForecast(fg.id, { base: "1000", final: "1", actionable: true }, { quantity: "1", ratio: "35", additional: "999.99" });
        const expected = { statusCode: 400, code: "BAD_REQUEST", message: `Grup anchor ${groupName}: ${BOM_BOUND_MESSAGE}` };

        await expect(rmForecastService.get(novTesterQuery())).rejects.toMatchObject(expected);
        await expect(rmForecastService.detail(anchor.slug, NOV.month, NOV.year, 4)).rejects.toMatchObject(expected);
    });

    test("AC18 d: S above the safe integer on a non-member FG of an anchor RM answers 400 without a prefix on list and detail (before T6: 200, Safety Stock 0)", async () => {
        const { anchor } = await createTesterGroup();
        // Base 900,719,925,474,099.50, % sistem 35, % manual 965: S = 9,007,199,254,740,995 > MAX_SAFE_INTEGER. The
        // projection answers 400 before any number conversion, outside the group guard (BR11).
        const fg = await createRecipeFg(`OVD${next()}`, anchor.id, "1");
        await setModelForecast(fg.id, { base: "900719925474099.50", final: "1000", actionable: true }, { quantity: "1", ratio: "35", additional: "965" });
        const expected = { statusCode: 400, code: "BAD_REQUEST", message: BOM_BOUND_MESSAGE };

        await expect(rmForecastService.get(novTesterQuery())).rejects.toMatchObject(expected);
        await expect(rmForecastService.detail(anchor.slug, NOV.month, NOV.year, 4)).rejects.toMatchObject(expected);
    });

    // CODE review be r1 BB2: the guard compares the Decimal magnitude before the number conversion.
    test("BB2: an anchor RM safety of 9,007,199,254,740,991.01 answers 400 with the group prefix on list and detail; toNumber() would round it to the bound (BR11)", async () => {
        // Member FG: forecast 10, member horizon 1, group safety ROUND(10 × 10 ÷ 100) = 1. Yield 100, conversion 1, and no
        // stock or supply leave 1 ÷ 100 × 1 = 0.01 on the anchor.
        const { anchor, member, groupName } = await createTesterGroup({ forecast: 10, yieldPerUnit: 100, safetyPercentage: 10, stockPerAnchorUnit: 1 });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: member.id, total_need_horizon: 1 } });
        // Non-member FG: a later-month Model M1 (S = 0), so the line is ROUND(Safety FC) = MAX_SAFE_INTEGER, × recipe 1.
        // Its Final M1 0 keeps the anchor need at 0.1, so no other sum crosses the bound before the safety guard.
        const fg = await createRecipeFg(`OVG${next()}`, anchor.id, "1");
        await setModelForecast(fg.id, { base: "0", final: "0", actionable: false }, { quantity: "9007199254740991", ratio: "35", additional: "0" });
        const expected = { statusCode: 400, code: "BAD_REQUEST", message: `Grup anchor ${groupName}: ${BOM_BOUND_MESSAGE}` };

        await expect(rmForecastService.get(novTesterQuery())).rejects.toMatchObject(expected);
        await expect(rmForecastService.detail(anchor.slug, NOV.month, NOV.year, 4)).rejects.toMatchObject(expected);
    });
});
