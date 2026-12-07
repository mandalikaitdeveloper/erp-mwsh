import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import type { ResponseProductionRecipeReportDTO } from "@erp/shared/production/recipe/recipe.schema";
import { readRecipeReport, type RecipeReportRequest } from "../../../modules/application/production/recipe/recipe-report.shared.js";
import {
    FORMULA_UNIT_PREFIX,
    PREFIX,
    READ_PERMS,
    RECIPE_URL,
    WRITE_PERMS,
    bearer,
    cleanup,
    deleteRecipe,
    mint,
    seedConvertedRm,
    seedFg,
    seedRecipe,
    seedRm,
    seedTwoRecipes,
    seedUnitConversion,
    unitByName,
    writerActivity,
} from "./recipe.fixture.js";

// The table report of the recipe (T10): CSV and print of the list rows, default columns, the cap,
// the selection, the formula escaping, the activity log, and the auth of both routes (docs/modules/production/recipe).

const REPORT_HEADER = "FG SKU,FG NAME,FG UNIT,RM SKU,RM NAME,RM UNIT,QUANTITY,UNIT,QUANTITY RM UNIT,USE SIZE CALC";
const DEFAULT_KEYS = ["fg_sku", "fg_name", "fg_unit", "rm_sku", "rm_name", "rm_unit", "quantity", "unit", "quantity_item_unit", "use_size_calc"];
const REPORT_TOO_LARGE = "Data terlalu besar. Persempit filter; maksimal 50.000 baris.";
const STALE_SELECTION = "Pilihan data berubah. Refresh dan pilih ulang.";
const REPORT_ROUTES = ["csv", "print"] as const;

let reader: string;
let writer: string;

beforeAll(async () => {
    reader = await mint(READ_PERMS);
    writer = await mint(WRITE_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

const postReport = (route: "csv" | "print", token: string | null, body: unknown) =>
    app.request(`${RECIPE_URL}/report/${route}`, {
        method: "POST",
        headers: { ...(token ? bearer(token) : {}), "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });

type ReportData = {
    title: string;
    columns: Array<{ key: string; label: string }>;
    rows: Array<Record<string, string | number | boolean | null>>;
    total: number;
};

const printData = async (response: Response): Promise<ReportData> =>
    ((await response.json()) as { data: ReportData }).data;

const errorBody = async (response: Response) => (await response.json()) as { code: string; message: string };

// The CSV bytes start with the UTF-8 BOM (EF BB BF). Response.text() drops the BOM, so the bytes are read.
async function csvLines(response: Response): Promise<{ bom: boolean; lines: string[] }> {
    const bytes = Buffer.from(await response.arrayBuffer());
    const bom = bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]));
    const text = bytes.subarray(bom ? 3 : 0).toString("utf8");
    return { bom, lines: text.split("\r\n").filter((line) => line.length > 0) };
}

// 50,001 lines on one recipe: the cap is on emitted rows, not on recipes (BR15, AB7). The insert is one statement.
async function seedLines(itemId: string, componentId: string, count: number): Promise<void> {
    await prisma.$executeRaw`
        INSERT INTO production_recipe_lines (recipe_item_id, component_item_id, quantity, use_size_calc, created_at, updated_at)
        SELECT ${itemId}, ${componentId}, 1, false, now(), now() FROM generate_series(1, ${count}::int)`;
}

// AB7, stale statistics: 50,000 live lines on one FG after 50,001 dead ones, then the report of the query.
// ANALYZE sees 2 lines, and no autovacuum runs on the table, so the dead tuples stay ahead of the live lines.
async function reportAfterStaleStatistics(query: RecipeReportRequest["query"]): Promise<ResponseProductionRecipeReportDTO> {
    const gor = await seedFg(`${PREFIX}GOR-30`);
    const foA = await seedRm(`${PREFIX}FO-AAA`);
    await seedRecipe(gor.id, []);
    // No autovacuum on this table during the test. A vacuum would reuse the dead tuples, and the live lines
    // would then start early in the heap, where the planner's per-row probe finds its match at once.
    await prisma.$executeRaw`ALTER TABLE production_recipe_lines SET (autovacuum_enabled = false)`;
    try {
        // The item read joins items once per line row under the forced nested loops, so dead items slow it down.
        await prisma.$executeRaw`VACUUM FULL items`;
        await prisma.$executeRaw`VACUUM FULL production_recipe_lines`;
        await seedLines(gor.id, foA.id, 2);
        // ANALYZE sees 2 lines. The planner keeps this estimate after the bulk below (stale statistics).
        await prisma.$executeRaw`ANALYZE production_recipe_lines`;
        await seedLines(gor.id, foA.id, 50_001);
        // The delete leaves 50,001 dead tuples. The 50,000 live lines follow them in the heap.
        await prisma.$executeRaw`DELETE FROM production_recipe_lines WHERE recipe_item_id = ${gor.id}`;
        await seedLines(gor.id, foA.id, 50_000);

        return await prisma.$transaction(
            async (tx) => {
                // The nested loops of the stale plan: no index, bitmap, hash, merge, or materialize step.
                await tx.$executeRaw`SET LOCAL enable_indexscan = off`;
                await tx.$executeRaw`SET LOCAL enable_indexonlyscan = off`;
                await tx.$executeRaw`SET LOCAL enable_bitmapscan = off`;
                await tx.$executeRaw`SET LOCAL enable_hashjoin = off`;
                await tx.$executeRaw`SET LOCAL enable_mergejoin = off`;
                await tx.$executeRaw`SET LOCAL enable_material = off`;
                // 2s, not 5s: the stale plan takes about 3.4 s on this machine, so 5s would not catch it.
                await tx.$executeRaw`SET LOCAL statement_timeout = '2s'`;
                return readRecipeReport(tx, { scope: "ALL", query });
            },
            { maxWait: 10_000, timeout: 30_000 },
        );
    } finally {
        await prisma.$executeRaw`ALTER TABLE production_recipe_lines RESET (autovacuum_enabled)`;
    }
}

describe("AC11, AC21, AC22: the CSV carries the default columns, one row per recipe line", () => {
    test("AC21: the CSV of two recipes with 2 and 3 lines has the 5 data rows and the BR15 header, with no DESCRIPTION", async () => {
        await seedTwoRecipes();

        const response = await postReport("csv", reader, { scope: "ALL" });
        const { bom, lines } = await csvLines(response);

        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
        expect(bom).toBe(true);
        expect(lines[0]).toBe(REPORT_HEADER);
        expect(lines).toHaveLength(6);
        expect(lines.join("\n")).not.toContain("DESCRIPTION");
    });

    test("AC11: the size flag of the line FO-AAA is the cell TRUE and the quantity is 0.9", async () => {
        await seedTwoRecipes();

        const response = await postReport("csv", reader, { scope: "ALL", query: { search: "GOR-30" } });
        const { lines } = await csvLines(response);
        const foLine = lines.find((line) => line.includes(",PRD-FO-AAA,"));

        // BR44: a line without a unit shows the item unit and its own quantity (BR37, BR39).
        expect(foLine?.endsWith(`,0.9,${PREFIX}UNIT,0.9,TRUE`)).toBe(true);
    });

    test("AC22: the print of the default columns has the BR15 keys in order, no description, and 5 rows", async () => {
        await seedTwoRecipes();

        const response = await postReport("print", reader, { scope: "ALL" });
        const data = await printData(response);

        expect(response.status).toBe(200);
        expect(data.columns.map((column) => column.key)).toEqual(DEFAULT_KEYS);
        expect(data.columns.map((column) => column.label).join(",")).toBe(REPORT_HEADER);
        expect(data.rows).toHaveLength(5);
        expect(data.total).toBe(5);
        for (const row of data.rows) expect(Object.keys(row)).toEqual(DEFAULT_KEYS);
    });

    test("AC22, BR13, BR5: the print rows equal the list rows of the screen, in the same order, and a NEW_LAUNCHING item is in neither", async () => {
        await seedTwoRecipes();
        const launching = await seedFg(`${PREFIX}NEW-01`);
        const fo = await seedRm(`${PREFIX}SHL-700`);
        await seedRecipe(launching.id, [{ component_item_id: fo.id, quantity: 3 }]);
        await prisma.item.update({ where: { id: launching.id }, data: { status: "NEW_LAUNCHING" } });

        const list = await app.request(`${RECIPE_URL}?take=100`, { headers: bearer(reader) });
        const screen = ((await list.json()) as { data: { items: Array<{ sku: string; lines: Array<{ component_sku: string; quantity: number; use_size_calc: boolean }> }> } }).data.items
            .flatMap((item) => item.lines.map((line) => ({ fg_sku: item.sku, rm_sku: line.component_sku, quantity: line.quantity, use_size_calc: line.use_size_calc })));
        const printed = (await printData(await postReport("print", reader, { scope: "ALL" }))).rows
            .map((row) => ({ fg_sku: row.fg_sku, rm_sku: row.rm_sku, quantity: row.quantity, use_size_calc: row.use_size_calc }));

        expect(list.status).toBe(200);
        expect(printed).toEqual(screen);
        expect(printed.some((row) => row.fg_sku === `${PREFIX}NEW-01`)).toBe(false);
    });
});

describe("AC99, BR44, BR39: the report adds UNIT and QUANTITY RM UNIT after QUANTITY", () => {
    test("AC99: KTP-GOR with the line KA-0.6MM of 1 PCS KTP exports RM UNIT KG, QUANTITY 1, UNIT PCS KTP, QUANTITY RM UNIT 0.001437", async () => {
        const conversion = await seedUnitConversion();
        const gor = await seedFg(`${PREFIX}KTP-GOR`);
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        await seedRecipe(gor.id, [{ component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp }]);

        const csv = await csvLines(await postReport("csv", reader, { scope: "ALL" }));
        const printed = await printData(await postReport("print", reader, { scope: "ALL" }));

        expect(csv.lines[0]).toBe(REPORT_HEADER);
        expect(csv.lines[1]).toBe(
            `${PREFIX}KTP-GOR,${PREFIX}KTP-GOR uji,${PREFIX}UNIT,${PREFIX}KA-0.6MM,${PREFIX}KA-0.6MM uji,${PREFIX}KG,1,${PREFIX}PCS KTP,0.001437,FALSE`,
        );
        expect(printed.rows[0]).toMatchObject({ rm_unit: `${PREFIX}KG`, quantity: 1, unit: `${PREFIX}PCS KTP`, quantity_item_unit: "0.001437" });
    });

    test("BR39: a line of 562500 PCS KTP is the exact product in KG, and the conversion levels are read once for the batch (D09)", async () => {
        const conversion = await seedUnitConversion();
        const gor = await seedFg(`${PREFIX}KTP-GOR`);
        const lav = await seedFg(`${PREFIX}KTP-LAV`);
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        await seedRecipe(gor.id, [
            { component_item_id: ka.id, quantity: 562500, unit_id: conversion.ktp },
            { component_item_id: ka.id, quantity: 2, unit_id: conversion.pack },
        ]);
        await seedRecipe(lav.id, [{ component_item_id: ka.id, quantity: 0.5 }]);

        const queries: string[] = [];
        const report = await prisma.$transaction(async (tx) => {
            const spy = new Proxy(tx, {
                get(target, prop) {
                    const value = Reflect.get(target, prop, target) as unknown;
                    if (prop !== "$queryRaw") return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
                    return (strings: TemplateStringsArray | { sql: string }, ...rest: unknown[]) => {
                        queries.push(Array.isArray(strings) ? strings.join("?") : (strings as { sql: string }).sql);
                        return (value as (...args: unknown[]) => unknown).call(target, strings, ...rest);
                    };
                },
            });
            return readRecipeReport(spy as unknown as typeof tx, { scope: "ALL", query: { search: "KTP-", sortBy: "sku", sortOrder: "asc" } });
        });

        // 562500 × 5000/150/100/232 = 808.189655...; 2 PACK = 66.666667; an item-unit line keeps its quantity.
        expect(report.rows.map((row) => [row.unit, row.quantity_item_unit])).toEqual([
            [`${PREFIX}PCS KTP`, "808.189655"],
            [`${PREFIX}PACK`, "66.666667"],
            [`${PREFIX}KG`, "0.5"],
        ]);
        expect(queries.filter((text) => text.includes("unit_conversion_levels"))).toHaveLength(1);
    });

    test("BR38, flow F1: a stored line unit outside its conversion fails the CSV and the print with 500, and no file is sent", async () => {
        const conversion = await seedUnitConversion();
        const gor = await seedFg(`${PREFIX}KTP-GOR`);
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        await seedRecipe(gor.id, [{ component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp }]);
        // The data state that BR46 and BR47 forbid: a unit of no level of the conversion, written outside the guards.
        const stray = await unitByName("STRAY");
        await prisma.$executeRaw`UPDATE production_recipe_lines SET unit_id = ${stray} WHERE recipe_item_id = ${gor.id}`;

        for (const route of REPORT_ROUTES) {
            const response = await postReport(route, reader, { scope: "ALL" });
            expect(response.status).toBe(500);
            expect(response.headers.get("content-disposition")).toBeNull();
            expect(response.headers.get("content-type")).not.toContain("text/csv");
        }
    });

    test("AB23: a unit name that starts with = is written with the leading apostrophe in the CSV, and the print keeps the value", async () => {
        const conversion = await seedUnitConversion(`${FORMULA_UNIT_PREFIX}=SUM(A1)`);
        const gor = await seedFg(`${PREFIX}KTP-GOR`);
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        await seedRecipe(gor.id, [{ component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp }]);

        const csv = await csvLines(await postReport("csv", reader, { scope: "ALL" }));
        const printed = await printData(await postReport("print", reader, { scope: "ALL" }));

        expect(csv.lines[1]).toContain(`,'${conversion.ktp_name},0.001437,`);
        expect(printed.rows[0]?.unit).toBe(conversion.ktp_name);
    });
});

describe("AC23, AB7: a selection is checked against the filter, and the cap is 50,000 emitted rows", () => {
    test("AC23: a print of one selected recipe has the 2 rows of that recipe only", async () => {
        const { gor } = await seedTwoRecipes();

        const response = await postReport("print", reader, { scope: "SELECTED", selected_ids: [gor.id] });
        const data = await printData(response);

        expect(response.status).toBe(200);
        expect(data.rows.map((row) => row.fg_sku)).toEqual([`${PREFIX}GOR-30`, `${PREFIX}GOR-30`]);
    });

    test("AC23: a selected recipe deleted before the request answers 409 on the print and on the CSV", async () => {
        const { gor, lav } = await seedTwoRecipes();
        await deleteRecipe(writer, lav.id);

        const print = await postReport("print", reader, { scope: "SELECTED", selected_ids: [gor.id, lav.id] });
        const csv = await postReport("csv", reader, { scope: "SELECTED", selected_ids: [gor.id, lav.id] });

        expect(print.status).toBe(409);
        expect(await errorBody(print)).toMatchObject({ code: "CONFLICT", message: STALE_SELECTION });
        expect(csv.status).toBe(409);
        expect(await errorBody(csv)).toMatchObject({ code: "CONFLICT", message: STALE_SELECTION });
    });

    test("AB7: 50,000 emitted rows are the largest CSV that the report answers", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const foA = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, []);
        await seedLines(gor.id, foA.id, 50_000);

        const response = await postReport("csv", reader, { scope: "ALL" });
        const { lines } = await csvLines(response);

        expect(response.status).toBe(200);
        expect(lines).toHaveLength(50_001);
    });

    test.each(REPORT_ROUTES)("AB7: 50,001 emitted rows answer 400 on the %s report before any row is sent", async (route) => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const foA = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, []);
        await seedLines(gor.id, foA.id, 50_001);

        const response = await postReport(route, reader, { scope: "ALL" });

        expect(response.status).toBe(400);
        expect(await errorBody(response)).toMatchObject({ code: "BAD_REQUEST", message: REPORT_TOO_LARGE });
    });

    test("AB7, stale statistics: 50,000 live lines after 50,001 dead ones count within the statement timeout", async () => {
        const report = await reportAfterStaleStatistics(undefined);

        expect(report.total).toBe(50_000);
        expect(report.rows).toHaveLength(50_000);
    });

    test("AB7, stale statistics, search: 50,000 lines matched by a component name count within the statement timeout", async () => {
        // The search matches the component SKU only, so the component branch of the search EXISTS decides each item.
        const report = await reportAfterStaleStatistics({ search: "FO-AAA" });

        expect(report.total).toBe(50_000);
        expect(report.rows).toHaveLength(50_000);
    });
});

describe("AB2: a cell that starts with a formula character is escaped in the CSV", () => {
    test("AB2: a name that starts with = is written with the leading apostrophe, and the print keeps the value", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const foA = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, [{ component_item_id: foA.id, quantity: 1 }]);
        await prisma.item.update({ where: { id: gor.id }, data: { name: "=SUM(A1)" } });

        const csv = await csvLines(await postReport("csv", reader, { scope: "ALL" }));
        const printed = await printData(await postReport("print", reader, { scope: "ALL" }));

        expect(csv.lines.some((line) => line.includes(",'=SUM(A1),"))).toBe(true);
        expect(printed.rows[0]?.fg_name).toBe("=SUM(A1)");
    });
});

describe("AC39: one activity row per report", () => {
    test("AC39: a CSV and a print each write exactly one CREATE activity row", async () => {
        await seedTwoRecipes();
        const before = (await writerActivity("CREATE")).length;

        await postReport("csv", writer, { scope: "ALL" });
        const afterCsv = (await writerActivity("CREATE")).length;
        await postReport("print", writer, { scope: "ALL" });
        const afterPrint = (await writerActivity("CREATE")).length;

        expect(afterCsv - before).toBe(1);
        expect(afterPrint - afterCsv).toBe(1);
    });
});

describe("AB8, T02, S01: both report routes need production:recipe:read", () => {
    test.each(REPORT_ROUTES)("the %s report answers 401 without a token", async (route) => {
        const response = await postReport(route, null, { scope: "ALL" });

        expect(response.status).toBe(401);
    });

    test.each(REPORT_ROUTES)("the %s report answers 403 to a token with the write key only", async (route) => {
        const writeOnly = await mint(["production:recipe:write"]);

        const response = await postReport(route, writeOnly, { scope: "ALL" });

        expect(response.status).toBe(403);
        expect(await errorBody(response)).toMatchObject({ code: "FORBIDDEN" });
    });
});

describe("S06, T02: the request contract of the report", () => {
    test("the query refuses paging fields (422), and SELECTED without ids is refused (422)", async () => {
        const paging = await postReport("csv", reader, { scope: "ALL", query: { page: 1 } });
        const noIds = await postReport("print", reader, { scope: "SELECTED" });

        expect(paging.status).toBe(422);
        expect(noIds.status).toBe(422);
    });

    test("S06: a report body over 16 MiB answers 413 before validation", async () => {
        const oversized = JSON.stringify({ scope: "ALL", query: { search: "x".repeat(16 * 1024 * 1024) } });

        const response = await app.request(`${RECIPE_URL}/report/csv`, {
            method: "POST",
            headers: { ...bearer(reader), "Content-Type": "application/json" },
            body: oversized,
        });

        expect(response.status).toBe(413);
        expect(await errorBody(response)).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    });
});
