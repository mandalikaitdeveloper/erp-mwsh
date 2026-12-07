import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { parse } from "csv-parse/sync";
import type { ResponseProductionRecipeImportPreviewDTO } from "@erp/shared/production/recipe/import/import.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { execute, preview } from "../../../../modules/application/production/recipe/import/import.service.js";
import { productionRecipeImportQueue } from "../../../../modules/application/production/recipe/import/queue/recipe-import.queue.js";
import { processProductionRecipeImportJob } from "../../../../modules/application/production/recipe/import/queue/recipe-import.worker.js";
import {
    PREFIX,
    READ_PERMS,
    RECIPE_URL,
    WRITE_PERMS,
    bearer,
    cleanup,
    mint,
    seedConvertedRm,
    seedFg,
    seedRecipe,
    seedTwoRecipes,
    seedUnitConversion,
    storedLines,
} from "../recipe.fixture.js";

// AC21 (docs/modules/production/recipe/README.md): the CSV export of two recipes, uploaded as its exact body
// to the import preview. The preview has no header error, both groups are valid, and the quantities and
// the USE SIZE CALC flags match the exported recipe (BR15, BR16, BR21).

const IMPORT_PREVIEW_URL = `${RECIPE_URL}/import/preview`;

type ExportedRow = { "FG SKU": string; "RM SKU": string; QUANTITY: string; "USE SIZE CALC": string };

let reader: string;
let writer: string;

beforeAll(async () => {
    reader = await mint(READ_PERMS);
    writer = await mint(WRITE_PERMS);
});

beforeEach(async () => {
    await cleanup();
    await productionRecipeImportQueue.drain(true);
});

afterEach(async () => {
    await productionRecipeImportQueue.drain(true);
    await cleanup();
});

describe("AC21: the exported CSV previews as 2 valid groups with the same quantities and flags", () => {
    test("AC21: the export of the default columns, uploaded as its exact body, has no header error and 2 valid groups", async () => {
        await seedTwoRecipes();

        const exported = await app.request(`${RECIPE_URL}/report/csv`, {
            method: "POST",
            headers: { ...bearer(reader), "Content-Type": "application/json" },
            body: JSON.stringify({ scope: "ALL" }),
        });
        const csvBytes = Buffer.from(await exported.arrayBuffer());

        expect(exported.status).toBe(200);

        const form = new FormData();
        form.append("file", new File([new Uint8Array(csvBytes)], "recipes.csv", { type: "text/csv" }));
        const response = await app.request(IMPORT_PREVIEW_URL, { method: "POST", headers: bearer(writer), body: form });

        // A header error would answer 400 before any group is built.
        expect(response.status).toBe(201);
        const preview = ((await response.json()) as { data: ResponseProductionRecipeImportPreviewDTO }).data;

        expect(preview.orphan_errors).toEqual([]);
        expect(preview.total_fg).toBe(2);
        expect(preview.valid_fg).toBe(2);
        expect(preview.invalid_fg).toBe(0);
        expect(preview.total_rows).toBe(5);
        expect(preview.groups.flatMap((group) => group.errors)).toEqual([]);
        expect(preview.rows.every((row) => row.status === "valid")).toBe(true);
    });

    test("AC21: every exported line has the same quantity and USE SIZE CALC flag in the preview", async () => {
        await seedTwoRecipes();

        const exported = await app.request(`${RECIPE_URL}/report/csv`, {
            method: "POST",
            headers: { ...bearer(reader), "Content-Type": "application/json" },
            body: JSON.stringify({ scope: "ALL" }),
        });
        const csvBytes = Buffer.from(await exported.arrayBuffer());
        const form = new FormData();
        form.append("file", new File([new Uint8Array(csvBytes)], "recipes.csv", { type: "text/csv" }));
        const response = await app.request(IMPORT_PREVIEW_URL, { method: "POST", headers: bearer(writer), body: form });
        const preview = ((await response.json()) as { data: ResponseProductionRecipeImportPreviewDTO }).data;

        const exportedRows = parse(csvBytes, { bom: true, columns: true, skip_empty_lines: true }) as ExportedRow[];
        const previewedLines = preview.groups.flatMap((group) =>
            group.items.map((line) => ({
                fg_sku: group.fg_sku,
                rm_sku: line.rm_sku,
                quantity: line.quantity,
                use_size_calc: line.use_size_calc,
            })),
        );

        expect(exportedRows).toHaveLength(5);
        expect(previewedLines).toHaveLength(5);
        for (const row of exportedRows) {
            expect(previewedLines).toContainEqual({
                fg_sku: row["FG SKU"],
                rm_sku: row["RM SKU"],
                quantity: Number(row.QUANTITY),
                use_size_calc: row["USE SIZE CALC"] === "TRUE",
            });
        }
        expect(previewedLines).toContainEqual({
            fg_sku: `${PREFIX}GOR-30`,
            rm_sku: `${PREFIX}FO-AAA`,
            quantity: 0.9,
            use_size_calc: true,
        });
    });
});

describe("AC99: the export with a unit imports again in Replace mode and keeps the unit", () => {
    const ACTOR = "prd-import-roundtrip@test.local";

    test("AC99: the row holds RM UNIT, QUANTITY, UNIT, and QUANTITY RM UNIT; the Replace import restores the same line", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const ktpGor = await seedFg(`${PREFIX}KTP-GOR`);
        await seedRecipe(ktpGor.id, [{ component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp }]);

        const exported = await app.request(`${RECIPE_URL}/report/csv`, {
            method: "POST",
            headers: { ...bearer(reader), "Content-Type": "application/json" },
            body: JSON.stringify({ scope: "ALL" }),
        });
        const csvBytes = Buffer.from(await exported.arrayBuffer());
        const rows = parse(csvBytes, { bom: true, columns: true, skip_empty_lines: true }) as Array<Record<string, string>>;

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            "RM UNIT": `${PREFIX}KG`,
            QUANTITY: "1",
            UNIT: `${PREFIX}PCS KTP`,
            "QUANTITY RM UNIT": "0.001437",
        });

        // Change the stored line, so only the import can bring the unit back.
        await prisma.productionRecipeLine.updateMany({ where: { recipe_item_id: ktpGor.id }, data: { unit_id: null, quantity: 9 } });
        const saved = await preview(csvBytes, ACTOR);
        expect(saved.valid_fg).toBe(1);
        await execute(saved.import_id, ACTOR, "replace");
        const job = await productionRecipeImportQueue.getJob(saved.import_id);
        if (!job) throw new Error("job is missing");
        const result = await processProductionRecipeImportJob({ data: job.data, updateProgress: async () => undefined });

        expect(result.replaced).toBe(1);
        expect((await storedLines(ktpGor.id)).map((line) => [line.component_item_id, Number(line.quantity), line.unit_id])).toEqual([
            [ka.id, 1, conversion.ktp],
        ]);
    });
});
