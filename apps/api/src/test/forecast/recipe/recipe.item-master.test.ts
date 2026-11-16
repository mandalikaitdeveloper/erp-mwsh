import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ImportCacheService } from "../../../lib/utils/import.cache.js";
import * as recipeService from "../../../modules/application/forecast/recipe/recipe.service.js";
import * as recipeExportService from "../../../modules/application/forecast/recipe/recipe-export.service.js";
import * as importService from "../../../modules/application/forecast/recipe/import/import.service.js";
import { applyRecipeImportChunk } from "../../../modules/application/forecast/recipe/import/bulk/bulk.upsert.js";
import { getRecipeImportSnapshot } from "../../../modules/application/forecast/recipe/import/import-cache.shared.js";
import { cleanupRecipeFixtures, dualItem, fgItem, fixtureUnit, rmItem } from "./recipe-item.fixture.js";

// Plan T12 (IM4, IM14, IM1b, D14): the recipe on the item master.
const ACTOR = "recipe.item-master@test.local";
const P = "RIM-";

const importIds = new Set<string>();
const csv = (headers: string[], rows: string[][]): Buffer =>
    Buffer.from([headers, ...rows].map((row) => row.join(",")).join("\r\n"), "utf8");

async function cleanup() {
    for (const id of importIds) {
        await ImportCacheService.remove("recipe:import", id);
        await ImportCacheService.remove("recipe:import:result", id);
        await ImportCacheService.remove("recipe:import:groups", id);
    }
    importIds.clear();
    await cleanupRecipeFixtures(P);
    await prisma.unit.deleteMany({ where: { slug: "rim-unit" } });
}
beforeEach(cleanup);
afterEach(cleanup);

const recipeOf = async (fgId: string) =>
    (await prisma.fGRecipeItem.findMany({ where: { fg_id: fgId }, orderBy: { id: "asc" } })).map((row) => row.rm_id);

describe("recipe save refuses the item's own FG role as a component (IM14)", () => {
    test("rejects a dual-role item as a component of its own recipe and writes nothing", async () => {
        const own = await dualItem(`${P}OWN`);
        const other = await rmItem(`${P}OTHER`);

        await expect(recipeService.upsert(own.slug, { items: [{ rm_slug: own.slug, quantity: 1 }, { rm_slug: other.slug, quantity: 1 }] }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });

        expect(await prisma.fGRecipe.count({ where: { fg_id: own.id } })).toBe(0);
        expect(await recipeOf(own.id)).toEqual([]);
    });

    test("accepts a dual-role item as a component of another FG's recipe", async () => {
        const fg = await fgItem(`${P}FG`);
        const dual = await dualItem(`${P}DUAL`);

        const saved = await recipeService.upsert(fg.slug, { items: [{ rm_slug: dual.slug, quantity: 2 }] }, ACTOR);

        expect(saved.items.map((line) => ({ slug: line.rm_slug, sku: line.rm_barcode }))).toEqual([{ slug: dual.slug, sku: dual.sku }]);
        expect(await recipeOf(fg.id)).toEqual([dual.id]);
    });
});

describe("recipe save locks every item in one sorted statement (D14, IM4)", () => {
    test("recipe A to B and recipe B to A finish without a deadlock", async () => {
        const a = await dualItem(`${P}LOCK-A`);
        const b = await dualItem(`${P}LOCK-B`);

        for (let round = 0; round < 8; round += 1) {
            const results = await Promise.allSettled([
                recipeService.upsert(a.slug, { items: [{ rm_slug: b.slug, quantity: round + 1 }] }, ACTOR),
                recipeService.upsert(b.slug, { items: [{ rm_slug: a.slug, quantity: round + 1 }] }, ACTOR),
            ]);
            expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        }

        expect(await recipeOf(a.id)).toEqual([b.id]);
        expect(await recipeOf(b.id)).toEqual([a.id]);
    });

    test("a component row held FOR SHARE blocks the save until it is released (the component is locked FOR UPDATE)", async () => {
        const fg = await fgItem(`${P}HELD-FG`);
        const rm = await rmItem(`${P}HELD-RM`);
        let settled = false;
        let pending: Promise<unknown> = Promise.resolve();

        await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR SHARE`;
            pending = recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR).finally(() => { settled = true; });
            await Bun.sleep(400);
            expect(settled).toBe(false);
        });
        await pending;

        expect(settled).toBe(true);
        expect(await recipeOf(fg.id)).toEqual([rm.id]);
    });
});

describe("recipe save reads the roles after the lock (IM2, IM4)", () => {
    test("refuses a component whose RM role was removed, one in Trash, and an Others item", async () => {
        const fg = await fgItem(`${P}ROLE-FG`);
        const removed = await dualItem(`${P}ROLE-REMOVED`);
        await prisma.rawMaterialDetail.update({ where: { item_id: removed.id }, data: { removed_at: new Date() } });
        const trashed = await rmItem(`${P}ROLE-TRASH`, { deleted_at: new Date() });
        const others = await rmItem(`${P}ROLE-OTHERS`, { is_others: true });
        const fgOnly = await fgItem(`${P}ROLE-FGONLY`);

        for (const component of [removed, trashed, others, fgOnly]) {
            await expect(recipeService.upsert(fg.slug, { items: [{ rm_slug: component.slug, quantity: 1 }] }, ACTOR))
                .rejects.toMatchObject({ statusCode: 400 });
        }

        expect(await prisma.fGRecipe.count({ where: { fg_id: fg.id } })).toBe(0);
    });

    test("answers 404 for an FG in Trash, one whose FG role was removed, and an RM-only item", async () => {
        const rm = await rmItem(`${P}404-RM`);
        const trashed = await fgItem(`${P}404-TRASH`, { deleted_at: new Date() });
        const removed = await dualItem(`${P}404-REMOVED`);
        await prisma.finishGoodDetail.update({ where: { item_id: removed.id }, data: { removed_at: new Date() } });
        const rmOnly = await rmItem(`${P}404-RMONLY`);

        for (const target of [trashed, removed, rmOnly]) {
            await expect(recipeService.upsert(target.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR))
                .rejects.toMatchObject({ statusCode: 404 });
            await expect(recipeService.destroy(target.slug)).rejects.toMatchObject({ statusCode: 404 });
        }
    });

    test("resolves a legacy FG slug and a legacy RM slug of the menu's own source (IM21)", async () => {
        const fg = await fgItem(`${P}LEG-FG`);
        const rm = await rmItem(`${P}LEG-RM`);
        await prisma.itemLegacyRef.createMany({ data: [
            { source_id: `${P}legacy-fg-id`, source: "FG", source_slug: `${P}legacy-fg-slug`, source_code: fg.sku, item_id: fg.id },
            { source_id: `${P}legacy-rm-id`, source: "RM", source_slug: `${P}legacy-rm-slug`, source_code: rm.sku, item_id: rm.id },
        ] });

        const saved = await recipeService.upsert(`${P}legacy-fg-slug`, { items: [{ rm_slug: `${P}legacy-rm-slug`, quantity: 3 }] }, ACTOR);

        expect(saved.fg_slug).toBe(fg.slug);
        expect((await recipeService.detail(`${P}legacy-fg-slug`)).items[0]?.rm_slug).toBe(rm.slug);
        await expect(recipeService.upsert(`${P}legacy-rm-slug`, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("recipe list and component lookup read the roles", () => {
    test("lists a dual-role item once and hides Trash and a removed FG role", async () => {
        const dual = await dualItem(`${P}LIST-DUAL`);
        const trashed = await fgItem(`${P}LIST-TRASH`, { deleted_at: new Date() });
        const removed = await dualItem(`${P}LIST-REMOVED`);
        await prisma.finishGoodDetail.update({ where: { item_id: removed.id }, data: { removed_at: new Date() } });
        const rmOnly = await rmItem(`${P}LIST-RMONLY`);

        const result = await recipeService.list({ search: `${P}LIST-` });

        expect(result.items.map((row) => row.fg_code)).toEqual([dual.sku]);
        expect(result.total).toBe(1);
        expect([trashed.sku, removed.sku, rmOnly.sku]).not.toContain(result.items[0]?.fg_code);
    });

    test("offers RM-role items as components with the SKU as barcode and no FG-only item", async () => {
        const rm = await rmItem(`${P}OPT-RM`);
        const dual = await dualItem(`${P}OPT-DUAL`);
        await fgItem(`${P}OPT-FG`);
        await rmItem(`${P}OPT-TRASH`, { deleted_at: new Date() });

        const options = await recipeService.materialOptions({ search: `${P}OPT-` });

        expect(options.items.map((row) => row.barcode).sort()).toEqual([dual.sku, rm.sku].sort());
        expect(options.total).toBe(2);
    });
});

describe("recipe CSV and print carry the SKU term (IM1b)", () => {
    test("the CSV header row says FG SKU and RM SKU and the cells hold the SKUs", async () => {
        const unit = await fixtureUnit("rim-unit", "RIM-Unit");
        const fg = await fgItem(`${P}CSV-FG`, { unit_id: unit });
        const rm = await rmItem(`${P}CSV-RM`, { unit_id: unit });
        await recipeService.upsert(fg.slug, { description: "d", items: [{ rm_slug: rm.slug, quantity: 2.5 }] }, ACTOR);

        const sheet = (await recipeService.reportCsv({ scope: "ALL", query: { search: `${P}CSV-FG`, recipe_state: "with_recipe" } })).toString("utf8").replace("﻿", "").split("\r\n");
        const legacy = (await recipeExportService.exportCsv({ search: `${P}CSV-FG`, recipe_state: "with_recipe", sortBy: "fg_code", sortOrder: "asc" })).toString("utf8").replace("﻿", "").split("\r\n");

        for (const lines of [sheet, legacy]) {
            expect(lines[0]).toBe("FG SKU,FG NAME,FG UNIT,DESCRIPTION,RM SKU,RM NAME,RM UNIT,QUANTITY,USE SIZE CALC");
            expect(lines[1]?.startsWith(`${fg.sku},`)).toBe(true);
            expect(lines[1]).toContain(`,${rm.sku},`);
        }
    });

    test("the print report labels the identity columns FG SKU and RM SKU", async () => {
        const fg = await fgItem(`${P}PRN-FG`);
        const rm = await rmItem(`${P}PRN-RM`);
        await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);

        const report = await recipeService.reportRows({ scope: "ALL", query: { search: `${P}PRN-FG` }, columns: ["fg_code", "rm_barcode", "quantity"] });

        expect(report.columns).toEqual([{ key: "fg_code", label: "FG SKU" }, { key: "rm_barcode", label: "RM SKU" }, { key: "quantity", label: "quantity" }]);
        expect(report.rows).toEqual([{ fg_code: fg.sku, rm_barcode: rm.sku, quantity: 1 }]);
    });
});

describe("recipe import (IM1b aliases, IM14)", () => {
    const upload = async (headers: string[], rows: string[][]) => {
        const preview = await importService.preview(csv(headers, rows), ACTOR);
        importIds.add(preview.import_id);
        return preview;
    };

    test("accepts the old headers FG CODE and RM BARCODE as aliases of the SKU headers", async () => {
        const fg = await fgItem(`${P}IMP-FG`);
        const rm = await rmItem(`${P}IMP-RM`);
        const headers = ["FG CODE", "DESCRIPTION", "RM BARCODE", "QUANTITY", "USE SIZE CALC"];

        const preview = await upload(headers, [[fg.sku, "d", rm.sku, "2", "FALSE"]]);

        expect(preview.valid_fg).toBe(1);
        expect(preview.groups[0]?.fg_code).toBe(fg.sku);
        expect(preview.groups[0]?.items[0]?.rm_barcode).toBe(rm.sku);
    });

    test("accepts the SKU headers and refuses a file with both an alias and its SKU header", async () => {
        const fg = await fgItem(`${P}IMP2-FG`);
        const rm = await rmItem(`${P}IMP2-RM`);

        const ok = await upload(["FG SKU", "DESCRIPTION", "RM SKU", "QUANTITY", "USE SIZE CALC"], [[fg.sku, "", rm.sku, "1", "TRUE"]]);
        expect(ok.valid_fg).toBe(1);

        await expect(importService.preview(csv(["FG SKU", "FG CODE", "DESCRIPTION", "RM SKU", "QUANTITY", "USE SIZE CALC"], [[fg.sku, fg.sku, "", rm.sku, "1", "TRUE"]]), ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });
    });

    test("marks a group whose component is its own FG item and keeps the group out of the bulk write", async () => {
        const own = await dualItem(`${P}IMP3-OWN`);
        const rm = await rmItem(`${P}IMP3-RM`);
        const headers = ["FG SKU", "DESCRIPTION", "RM SKU", "QUANTITY", "USE SIZE CALC"];

        const preview = await upload(headers, [[own.sku, "", own.sku, "1", "FALSE"], [own.sku, "", rm.sku, "1", "FALSE"]]);
        expect(preview.valid_fg).toBe(0);
        expect(preview.rows[0]?.errors.map((issue) => issue.message).join(" ")).toContain("FG sendiri");

        const snapshot = await getRecipeImportSnapshot(preview.import_id, ACTOR);
        if (!snapshot) throw new Error("snapshot missing");
        // A snapshot written by another path: the own item sits in the group and no error is recorded.
        const forced = snapshot.groups.map((group) => ({
            ...group,
            errors: [],
            items: [{ rm_id: own.id, rm_barcode: own.sku, quantity: 1, use_size_calc: false, row_number: 2 }],
        }));
        const results = await applyRecipeImportChunk(preview.import_id, forced, "replace", ACTOR);

        expect(results.map((row) => row.outcome)).toEqual(["skipped"]);
        expect(await prisma.fGRecipe.count({ where: { fg_id: own.id } })).toBe(0);
    });

    test("the bulk write re-reads the roles after the lock and skips a group whose RM role was removed meanwhile", async () => {
        const fg = await fgItem(`${P}IMP4-FG`);
        const rm = await dualItem(`${P}IMP4-RM`);
        const preview = await upload(["FG SKU", "DESCRIPTION", "RM SKU", "QUANTITY", "USE SIZE CALC"], [[fg.sku, "", rm.sku, "1", "FALSE"]]);
        const snapshot = await getRecipeImportSnapshot(preview.import_id, ACTOR);
        if (!snapshot) throw new Error("snapshot missing");
        await prisma.rawMaterialDetail.update({ where: { item_id: rm.id }, data: { removed_at: new Date() } });

        const results = await applyRecipeImportChunk(preview.import_id, snapshot.groups, "replace", ACTOR);

        expect(results.map((row) => row.outcome)).toEqual(["skipped"]);
        expect(await recipeOf(fg.id)).toEqual([]);
    });

    test("applies a valid group under the item lock and writes the recipe of an item", async () => {
        const fg = await fgItem(`${P}IMP5-FG`);
        const rm = await dualItem(`${P}IMP5-RM`);
        const preview = await upload(["FG SKU", "DESCRIPTION", "RM SKU", "QUANTITY", "USE SIZE CALC"], [[fg.sku, "d", rm.sku, "4", "TRUE"]]);
        const snapshot = await getRecipeImportSnapshot(preview.import_id, ACTOR);
        if (!snapshot) throw new Error("snapshot missing");

        const results = await applyRecipeImportChunk(preview.import_id, snapshot.groups, "replace", ACTOR);

        expect(results.map((row) => row.outcome)).toEqual(["created"]);
        expect(await recipeOf(fg.id)).toEqual([rm.id]);
    });
});
