import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryForecastRmSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import * as rmForecastService from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// rm-category-filter on items (S3b-1 T10, BR1, BR3, BR4 of rm-category-filter): the filter reads the item category slug.
// Removed with the RM key (L234): the Others-path tests (default, status, need_produce, report SQL) of the inactive mode, which
// need the RM engine (S3b-2). The filter has one in-memory path for every sort and every report.
const PREFIX = "RMCF-";
const fixture = itemPlanningFixture(PREFIX);

const query = (extra: Record<string, string> = {}): QueryForecastRmDTO =>
    QueryForecastRmSchema.parse({ start_month: "1", start_year: "2027", horizon: "2", take: "500", search: PREFIX, sortBy: "sku", ...extra });
const skus = (items: Array<{ sku: string }>) => items.map((row) => row.sku);

let keepSlug = "";
let otherSlug = "";

beforeEach(async () => {
    await fixture.cleanup();
    await fixture.pinSetting();
    const keep = await fixture.createRm({ sku: `${PREFIX}R1` });
    const other = await fixture.createRm({ sku: `${PREFIX}R2` });
    const category = await prisma.itemCategory.create({ data: { slug: `${PREFIX.toLowerCase()}kategori-lain`, name: `${PREFIX}LAIN` } });
    await prisma.item.update({ where: { id: other.id }, data: { category_id: category.id } });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: keep.id, quantity: 1 }, { componentId: other.id, quantity: 1 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 10 });
    keepSlug = `${PREFIX.toLowerCase()}kategori-rm`;
    otherSlug = category.slug;
});
afterEach(async () => {
    await fixture.cleanup();
    await fixture.restoreSetting();
});

describe("item scope (Master RM and groups)", () => {
    test("AC1: keeps only items of the chosen categories and counts them in total", async () => {
        const result = await getForecastRm(prisma, query({ category_slugs: keepSlug }));

        expect(skus(result.items)).toEqual([`${PREFIX}R1`]);
        expect(result.total).toBe(1);
    });

    test("BR1: without the field every item stays; several slugs match any of them", async () => {
        expect(skus((await getForecastRm(prisma, query())).items)).toEqual([`${PREFIX}R1`, `${PREFIX}R2`]);
        expect(skus((await getForecastRm(prisma, query({ category_slugs: `${keepSlug},${otherSlug}` }))).items)).toEqual([`${PREFIX}R1`, `${PREFIX}R2`]);
    });

    test("AC2: a Recommendation group applies the filter too", async () => {
        const result = await getForecastRm(prisma, query({ group: "FP_IMPORT", category_slugs: otherSlug }));

        expect(skus(result.items)).toEqual([`${PREFIX}R2`]);
    });

    test("BR3: an unknown slug returns no row and no error; AB1: an injection string is a bound value", async () => {
        expect((await getForecastRm(prisma, query({ category_slugs: "tidak-ada" }))).items).toEqual([]);
        expect((await getForecastRm(prisma, query({ category_slugs: "x') OR 1=1 --" }))).items).toEqual([]);
    });
});

describe("report, export, and planning report (AC2)", () => {
    test("the table report rows hold only matching items", async () => {
        const report = await rmForecastService.reportRows({
            scope: "ALL", query: { start_month: 1, start_year: 2027, horizon: 2, search: PREFIX, category_slugs: keepSlug }, columns: ["sku", "name"],
        });

        expect(report.rows.map((row) => row.sku)).toEqual([`${PREFIX}R1`]);
        expect(report.columns.map((column) => column.key)).toEqual(["sku", "name"]);
        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "Nama"]);
    });

    test("the planning report rows hold only matching items", async () => {
        const rows = await rmForecastService.planningReport(query({ category_slugs: keepSlug }));

        expect(skus(rows)).toEqual([`${PREFIX}R1`]);
    });

    test("the CSV export holds only matching items", async () => {
        const csv = (await rmForecastService.exportCsv(query({ category_slugs: keepSlug, export_mode: "table", export_columns: "sku,name" }))).toString("utf8");

        expect(csv.split("\r\n")[0]).toBe("﻿SKU,NAME");
        expect(csv).toContain(`${PREFIX}R1`);
        expect(csv).not.toContain(`${PREFIX}R2`);
    });
});
