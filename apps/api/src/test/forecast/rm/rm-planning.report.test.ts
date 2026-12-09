import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryForecastRmSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import { BadRequestError } from "../../../lib/errors.js";
import { buildRmPlanningTableCsv, getRmPlanningReport, singleValue } from "../../../modules/application/forecast/rm/internal/rm-planning.report.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// The planning report and the table CSV on items (S3b-1 T10, BR3, BR8, BR19). Real Postgres.
// Removed with the RM key (L234): the `in_qc` column test (BR8, ID4: no "Di QC"), `rm_code` and `rm_name` header tests (the keys are
// `sku` and `name`), and the rm-model-safety RM report tests (the Model safety rules are tested on items in `recipe/recipe-bom.item.test.ts`).
const PREFIX = "RMRP-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "rm-report@test.local";

const query = (extra: Record<string, string> = {}): QueryForecastRmDTO =>
    QueryForecastRmSchema.parse({ start_month: "1", start_year: "2027", horizon: "2", search: PREFIX, sortBy: "sku", sortOrder: "asc", ...extra });

async function cleanupAll(): Promise<void> {
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rmPlanningNote.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMNeedOverride.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await fixture.cleanup();
}

async function seedTwo(nameOfFirst?: string) {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
    if (nameOfFirst) await prisma.item.update({ where: { id: r1.id }, data: { name: nameOfFirst } });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 2 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 100 });
    return { r1, r2 };
}

beforeEach(async () => {
    await cleanupAll();
    await fixture.pinSetting();
});
afterEach(async () => {
    await cleanupAll();
    await fixture.restoreSetting();
});

describe("getRmPlanningReport", () => {
    test("no selection returns the full filtered dataset across pages", async () => {
        await seedTwo();

        const rows = await getRmPlanningReport(prisma, { ...query(), page: 1, take: 1 });

        expect(rows.map((row) => row.sku)).toEqual([`${PREFIX}R1`, `${PREFIX}R2`]);
    });

    test("an explicit selection of item ids returns those items only; a stale selection is rejected", async () => {
        const { r2 } = await seedTwo();

        const rows = await getRmPlanningReport(prisma, { ...query(), selected_item_ids: r2.id });

        expect(rows.map((row) => row.sku)).toEqual([`${PREFIX}R2`]);
        await expect(getRmPlanningReport(prisma, { ...query(), selected_item_ids: `${r2.id},00000000-0000-4000-8000-000000000000` })).rejects.toBeInstanceOf(BadRequestError);
    });

    test("reads the effective planning values (override, two-month, safety) from the backend", async () => {
        const { r1 } = await seedTwo();
        await prisma.rMNeedOverride.create({ data: { item_id: r1.id, item_type: "RM", month: 2, year: 2027, quantity: 0, created_by: ACTOR } });

        const row = (await getRmPlanningReport(prisma, query())).find((item) => item.sku === `${PREFIX}R1`);

        expect(row?.planning?.monthly.map((month) => month.effective_need)).toEqual([100, 0]);
        expect(row?.planning?.total_need_two_months).toBe(100);
    });
});

describe("buildRmPlanningTableCsv", () => {
    test("emits the headers SKU and NAME and the month expansion; there is no IN_QC column", async () => {
        await seedTwo();
        const rows = await getRmPlanningReport(prisma, query());

        const csv = buildRmPlanningTableCsv(rows, ["sku", "name", "forecast-values", "total_need"]).toString("utf8");

        expect(csv.split("\r\n")[0]).toBe("﻿SKU,NAME,NEED_1/2027,NEED_2/2027,TOTAL_NEED");
        expect(() => singleValue("in_qc", rows[0]!)).toThrow(BadRequestError);
        expect(() => singleValue("rm_code", rows[0]!)).toThrow(BadRequestError);
        expect(csv.split("\r\n")[1]?.startsWith(`${PREFIX}R1,`)).toBe(true);
    });

    test("exports the per-period recommendation correction without changing the recommendation", async () => {
        const { r1 } = await seedTwo();
        await prisma.rMRecommendationCorrection.create({ data: { item_id: r1.id, item_type: "RM", month: 1, year: 2027, quantity: 321, reason: "Reviewed", created_by: ACTOR } });
        const rows = await getRmPlanningReport(prisma, query());

        const row = rows.find((item) => item.sku === `${PREFIX}R1`);
        const csv = buildRmPlanningTableCsv(rows, ["recommendation", "recommendation_correction"]).toString("utf8");

        expect(row?.recommendation_correction?.quantity).toBe(321);
        expect(row?.recommendation_quantity).toBe(100);
        expect(csv).toContain("RECOMMENDATION,RECOMMENDATION_CORRECTION");
        expect(csv.split("\r\n").find((line) => line.includes(",321"))).toBeDefined();
    });

    test("guards formula-injection text while numeric cells stay numbers", async () => {
        await seedTwo("=CMD()");
        const rows = await getRmPlanningReport(prisma, query());

        const csv = buildRmPlanningTableCsv(rows, ["name", "current_stock"]).toString("utf8");

        const [header, first] = csv.split("\r\n");
        expect(header).toBe("﻿NAME,CURRENT_STOCK");
        expect(first).toBe("'=CMD(),0");
    });

    test("rm-notes AC9, AB6: the NOTE column carries the read-month note of the item, formula-guarded; no note is empty", async () => {
        const { r1 } = await seedTwo();
        await prisma.rmPlanningNote.create({ data: { item_id: r1.id, item_type: "RM", month: 1, year: 2027, note: "=HYPERLINK(\"x\")", created_by: ACTOR, updated_by: ACTOR } });
        const rows = await getRmPlanningReport(prisma, query());

        const [header, first, second] = buildRmPlanningTableCsv(rows, ["sku", "note"]).toString("utf8").split("\r\n");

        expect(header).toBe("﻿SKU,NOTE");
        expect(first).toBe(`${PREFIX}R1,"'=HYPERLINK(""x"")"`);
        expect(second).toBe(`${PREFIX}R2,`);
    });

    test("escapes commas and quotes in untrusted text", async () => {
        await seedTwo(`RM "quoted", name`);
        const rows = await getRmPlanningReport(prisma, query());

        expect(buildRmPlanningTableCsv(rows, ["name"]).toString("utf8").split("\r\n")[1]).toBe(`"RM ""quoted"", name"`);
    });

    test("open PO columns expand the union of months and stay 0 for items (BR9)", async () => {
        await seedTwo();
        const rows = await getRmPlanningReport(prisma, query({ start_month: "12", start_year: "2026" }));
        const first = { ...rows[0]!, open_po_monthly: [] };
        const second = { ...rows[0]!, open_po_monthly: [{ month: 11, year: 2026, quantity: 7 }, { month: 1, year: 2027, quantity: 20 }] };

        const csv = buildRmPlanningTableCsv([first, second], ["open_po_monthly"], { start_month: 12, start_year: 2026, po_months: 2 }).toString("utf8");

        expect(csv.split("\r\n")).toEqual(["﻿OPEN_PO_11/2026,OPEN_PO_12/2026,OPEN_PO_1/2027", "0,0,0", "7,0,20", ""]);
        expect(rows.every((row) => row.open_po_quantity === 0 && row.open_po_monthly.length === 0)).toBe(true);
    });
});
