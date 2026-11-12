import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { FG_SHEET_HEADERS } from "@erp/shared/inventory/fg/import/import.schema";
import { RM_IMPORT_HEADERS } from "@erp/shared/inventory/rm/import/import.schema";
import prisma from "../../config/prisma.js";
import * as csv from "../../lib/csv.js";
import { ImportCacheService } from "../../lib/utils/import.cache.js";
import { preview as previewFG } from "../../modules/application/inventory/fg/import/import.service.js";
import { preview as previewRM } from "../../modules/application/inventory/rm/import/import.service.js";
import { bulkUpsertFG, type BulkFGRow } from "../../modules/application/inventory/fg/import/bulk/bulk.upsert.js";
import { bulkUpsertRawMaterials } from "../../modules/application/inventory/rm/import/bulk/bulk.upsert.js";
import type { RMImportPreviewRow } from "../../modules/application/inventory/rm/import/import.schema.js";
import {
    PAIR_UNIT_LOCKED_OTHERS_MESSAGE,
    PAIR_UNIT_LOCKED_UNIT_MESSAGE,
} from "../../modules/application/inventory/shared/pair-invariant.shared.js";
import { pairTestUnitId } from "../fixtures/pair-unit.js";

// FG README P12, AC15, AB17: both imports refuse a row that would break a pair; the other rows continue.
const ACTOR = "pinvi.actor@test.local";
const PAIR_UNIT = "Test Pair Unit";
const OTHER_UNIT = "PINVI Other";

async function cleanup(): Promise<void> {
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { barcode: { startsWith: "PINVI-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "PINVI-" } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "PINVI-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "PINVI-" } } });
    await prisma.unit.deleteMany({ where: { slug: "pinvi-other" } });
}

beforeEach(async () => {
    await cleanup();
    spyOn(ImportCacheService, "save").mockResolvedValue();
});
afterEach(async () => {
    spyOn(csv, "ParseCSV").mockRestore();
    spyOn(ImportCacheService, "save").mockRestore();
    await cleanup();
});

async function createPair(code: string) {
    const unit_id = await pairTestUnitId();
    const size = await prisma.finishGoodSize.upsert({ where: { size: 30 }, update: {}, create: { size: 30 } });
    const fg = await prisma.finishGood.create({
        data: { code, slug: code.toLowerCase(), name: `FG ${code}`, unit_id, size_id: size.id },
        select: { id: true, slug: true, code: true },
    });
    const rm = await prisma.rawMaterial.create({
        data: { slug: `rm-${code.toLowerCase()}`, barcode: code, name: `RM ${code}`, unit_id, paired_fg_id: fg.id },
        select: { id: true, slug: true },
    });
    return { fg, rm, unit_id, size_id: size.id };
}

const fgCsvRow = (values: Partial<Record<(typeof FG_SHEET_HEADERS)[number], string>>) =>
    FG_SHEET_HEADERS.map((header) => values[header] ?? "");

describe("FG import preview (P12, AC15)", () => {
    test("adds the unit error to a row that changes the unit of a paired FG, and keeps the other rows valid", async () => {
        const pair = await createPair("PINVI-F1");
        const common = { NAME: "FG PINVI", GENDER: "UNISEX", SIZE: "30", DISTRIBUTION: "100", SAFETY: "100" };
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            [...FG_SHEET_HEADERS],
            fgCsvRow({ ...common, SLUG: pair.fg.slug, CODE: pair.fg.code, UOM: OTHER_UNIT }),
            fgCsvRow({ ...common, CODE: "PINVI-F2", UOM: OTHER_UNIT }),
            fgCsvRow({ ...common, SLUG: pair.fg.slug, CODE: pair.fg.code, UOM: PAIR_UNIT }),
        ]);

        const result = await previewFG(Buffer.from("csv"), ACTOR);

        expect(result.rows[0]!.errors).toContain(PAIR_UNIT_LOCKED_UNIT_MESSAGE);
        expect(result.rows[1]!.errors).toEqual([]);
        expect(result.rows[2]!.errors).not.toContain(PAIR_UNIT_LOCKED_UNIT_MESSAGE);
    });
});

describe("RM import preview (P12, AC15)", () => {
    test("adds the unit or Others error to a row of a paired RM, and keeps an unpaired row valid", async () => {
        const pair = await createPair("PINVI-R1");
        const header = [RM_IMPORT_HEADERS.slug, RM_IMPORT_HEADERS.barcode, RM_IMPORT_HEADERS.name, RM_IMPORT_HEADERS.category, RM_IMPORT_HEADERS.unit, RM_IMPORT_HEADERS.others];
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            header,
            [pair.rm.slug, "PINVI-R1", "RM PINVI-R1", "Kertas", OTHER_UNIT, ""],
            ["", "PINVI-R1", "RM PINVI-R1", "Kertas", PAIR_UNIT, "TRUE"],
            ["", "PINVI-R2", "RM PINVI-R2", "Kertas", OTHER_UNIT, "TRUE"],
        ]);

        const result = await previewRM(Buffer.from("csv"), ACTOR);

        expect(result.rows[0]!.errors).toContain(PAIR_UNIT_LOCKED_UNIT_MESSAGE);
        expect(result.rows[1]!.errors).toContain(PAIR_UNIT_LOCKED_OTHERS_MESSAGE);
        expect(result.rows[2]!.errors).toEqual([]);
    });
});

describe("import execute (P12, P13, AB17)", () => {
    test("FG bulk upsert skips a row whose paired RM has another unit, also after a change since the preview", async () => {
        const pair = await createPair("PINVI-E1");
        const other = (await prisma.unit.create({ data: { slug: "pinvi-other", name: OTHER_UNIT } })).id;
        const row = (code: string, slug: string | null, unit_id: number): BulkFGRow => ({
            slug, code, name: `FG ${code}`, gender: "UNISEX", category_id: null, size_id: pair.size_id, unit_id,
            safety_percentage: 100, distribution_percentage: 100, is_others: undefined, z_value: null, lead_time: null, updated_by: ACTOR,
        });

        const result = await prisma.$transaction((tx) => bulkUpsertFG(tx, [row(pair.fg.code, pair.fg.slug, other), row("PINVI-E2", null, other)], "update"));

        expect(result.skipped).toEqual([{ code: pair.fg.code, reason: PAIR_UNIT_LOCKED_UNIT_MESSAGE }]);
        expect(result.saved.map((saved) => saved.code)).toEqual(["PINVI-E2"]);
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: pair.fg.id } })).unit_id).toBe(pair.unit_id);
    });

    test("RM bulk upsert skips a row that changes the unit or sets Others on a paired RM, and writes the others", async () => {
        const pair = await createPair("PINVI-E3");
        const other = (await prisma.unit.create({ data: { slug: "pinvi-other", name: OTHER_UNIT } })).id;
        const unitMap = { [PAIR_UNIT]: pair.unit_id, [OTHER_UNIT]: other };
        const row = (barcode: string, unit: string, isOthers: boolean | undefined): RMImportPreviewRow => ({
            slug: null, barcode, name: `RM ${barcode}`, category: "", unit, min_buy: 0, min_stock: 0, lead_time: 0,
            supplier: null, price: 0, is_others: isOthers, z_value: undefined, errors: [], warnings: [],
        });

        const unitChange = await prisma.$transaction((tx) => bulkUpsertRawMaterials(tx, [row("PINVI-E3", OTHER_UNIT, undefined), row("PINVI-E4", OTHER_UNIT, undefined)], "update", {}, unitMap, ACTOR));
        const othersChange = await prisma.$transaction((tx) => bulkUpsertRawMaterials(tx, [row("PINVI-E3", PAIR_UNIT, true)], "update", {}, unitMap, ACTOR));

        expect(unitChange.skipped).toBe(1);
        expect(unitChange.chunkWarnings).toContain(`Baris BARCODE PINVI-E3 dilewati: ${PAIR_UNIT_LOCKED_UNIT_MESSAGE}`);
        expect(unitChange.upserted.map((upserted) => upserted.barcode)).toEqual(["PINVI-E4"]);
        expect(othersChange.skipped).toBe(1);
        expect(othersChange.chunkWarnings).toContain(`Baris BARCODE PINVI-E3 dilewati: ${PAIR_UNIT_LOCKED_OTHERS_MESSAGE}`);
        expect(await prisma.rawMaterial.findUniqueOrThrow({ where: { id: pair.rm.id } })).toMatchObject({ unit_id: pair.unit_id, is_others: false });
    });
});
