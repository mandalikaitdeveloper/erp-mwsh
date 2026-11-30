import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { parse } from "csv-parse/sync";
import type { ResponseProductionRecipeImportPreviewDTO } from "@erp/shared/production/recipe/import/import.schema";
import app from "../../../../app.js";
import { PREFIX, READ_PERMS, RECIPE_URL, WRITE_PERMS, bearer, cleanup, mint, seedFg, seedRecipe, seedRm } from "../recipe.fixture.js";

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
});

// Two recipes: GOR-30 with 2 lines, LAV-50 with 3 lines (the BR15 example of AC21).
async function seedTwoRecipes(): Promise<void> {
    const gor = await seedFg(`${PREFIX}GOR-30`);
    const lav = await seedFg(`${PREFIX}LAV-50`);
    const foA = await seedRm(`${PREFIX}FO-AAA`);
    const btl = await seedRm(`${PREFIX}BTL-100`);
    const foB = await seedRm(`${PREFIX}FO-BBB`);
    const cap = await seedRm(`${PREFIX}CAP-200`);
    const lbl = await seedRm(`${PREFIX}LBL-300`);
    await seedRecipe(gor.id, [
        { component_item_id: foA.id, quantity: 0.9, use_size_calc: true },
        { component_item_id: btl.id, quantity: 1 },
    ]);
    await seedRecipe(lav.id, [
        { component_item_id: foB.id, quantity: 2 },
        { component_item_id: cap.id, quantity: 1 },
        { component_item_id: lbl.id, quantity: 1, use_size_calc: true },
    ]);
}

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
