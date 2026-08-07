import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { handle } from "../../../../modules/application/inventory/rm/sheet/sheet.service.js";

const EXPECTED_HEADERS = ["BARCODE", "CATEGORY", "MATERIAL NAME", "UOM", "SUPPLIER", "CURRENCY", "PRICE", "MOQ", "LEAD TIME", "MIN STOCK", "LOCAL/IMPORT", "OTHERS"];

const readRangeSpy   = spyOn(GoogleSheetsClient.prototype, "readRange" as any);
const writeRangeSpy  = spyOn(GoogleSheetsClient.prototype, "writeRange" as any);
const appendRangeSpy = spyOn(GoogleSheetsClient.prototype, "appendRange" as any);
const deleteRowSpy   = spyOn(GoogleSheetsClient.prototype, "deleteRow" as any);

async function cleanupSH() {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { name: { startsWith: "SH-RM-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { name: { startsWith: "SH-RM-" } } });
    await prisma.rawMaterialSheetSyncFailure.deleteMany();
}

beforeEach(async () => {
    await cleanupSH();
    readRangeSpy.mockClear();
    writeRangeSpy.mockClear();
    appendRangeSpy.mockClear();
    deleteRowSpy.mockClear();
    readRangeSpy.mockImplementation(async (range: string) => {
        if (range === "B1:M1") return [EXPECTED_HEADERS];
        return [];
    });
    writeRangeSpy.mockImplementation(async () => {});
    appendRangeSpy.mockImplementation(async () => {});
    deleteRowSpy.mockImplementation(async () => {});
});
afterEach(cleanupSH);

async function createTestRM() {
    const { create } = await import("../../../../modules/application/inventory/rm/rm.service.js");
    return create({ name: "SH-RM-001", unit: "KG" }, "test@test.local");
}

describe("handle — upsert (new row)", () => {
    test("appends row when slug not in sheet", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });

        await handle({ action: "upsert", rawMaterialId: dbRM!.id });

        expect(appendRangeSpy).toHaveBeenCalledTimes(1);
        const [range, values] = appendRangeSpy.mock.calls[0] as [string, string[][]];
        expect(range).toBe("A:M");
        expect(values[0]![0]).toBe(dbRM!.slug);   // col A = slug
        expect(values[0]!).toHaveLength(13);      // slug + 12 data cols
    });

    test("auto-resolves existing failures on successful upsert", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });
        await prisma.rawMaterialSheetSyncFailure.create({
            data: {
                raw_material_id: dbRM!.id, action: "upsert",
                error_message: "old error", attempt_count: 3, last_attempted_at: new Date(),
            },
        });

        await handle({ action: "upsert", rawMaterialId: dbRM!.id });

        const resolved = await prisma.rawMaterialSheetSyncFailure.findFirst({
            where: { raw_material_id: dbRM!.id },
        });
        expect(resolved?.resolved_at).not.toBeNull();
    });
});

describe("handle — upsert (existing row)", () => {
    test("writes B-M when slug found at row n", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "B1:M1") return [EXPECTED_HEADERS];
            if (range === "A2:A")  return [[dbRM!.slug]];
            return [];
        });

        await handle({ action: "upsert", rawMaterialId: dbRM!.id });

        expect(writeRangeSpy).toHaveBeenCalledTimes(1);
        const [range, values] = writeRangeSpy.mock.calls[0] as [string, string[][]];
        expect(range).toBe("B2:M2");
        expect(values[0]!).toHaveLength(12); // B-M only, no slug
        expect(appendRangeSpy).not.toHaveBeenCalled();
    });
});

describe("handle — delete", () => {
    test("deletes row when slug found", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "B1:M1") return [EXPECTED_HEADERS];
            if (range === "A2:A")  return [[dbRM!.slug]];
            return [];
        });

        await handle({ action: "delete", rawMaterialId: dbRM!.id, slug: dbRM!.slug });

        expect(deleteRowSpy).toHaveBeenCalledWith(2);
    });

    test("no-op when slug not found in sheet", async () => {
        await handle({ action: "delete", rawMaterialId: "00000000-0000-0000-0000-000000000001", slug: "ghost-slug" });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });

    test("deletes by payload slug even when RM hard-deleted from DB", async () => {
        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "B1:M1") return [EXPECTED_HEADERS];
            if (range === "A2:A")  return [["hard-deleted-slug"]];
            return [];
        });

        await handle({ action: "delete", rawMaterialId: "00000000-0000-0000-0000-000000000002", slug: "hard-deleted-slug" });

        expect(deleteRowSpy).toHaveBeenCalledWith(2);
    });
});

describe("handle — error cases", () => {
    test("throws ServiceUnavailableError on header mismatch", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });

        readRangeSpy.mockImplementation(async () => [["WRONG", "HEADERS"]]);

        await expect(handle({ action: "upsert", rawMaterialId: dbRM!.id }))
            .rejects.toThrow("Sheet header mismatch");
    });

    test("migrates legacy CAN FORECAST header to OTHERS before syncing", async () => {
        const rm = await createTestRM();
        const dbRM = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });
        const LEGACY_HEADERS = ["BARCODE", "CATEGORY", "MATERIAL NAME", "UOM", "SUPPLIER", "CURRENCY", "PRICE", "MOQ", "LEAD TIME", "MIN STOCK", "LOCAL/IMPORT", "CAN FORECAST"];

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "B1:M1") return [LEGACY_HEADERS];
            if (range === "A2:A")  return [[dbRM!.slug]];
            return [];
        });

        await handle({ action: "upsert", rawMaterialId: dbRM!.id });

        const [range, values] = writeRangeSpy.mock.calls[0] as [string, string[][]];
        expect(range).toBe("B1:M1");
        expect(values[0]).toEqual(EXPECTED_HEADERS);
    });

    test("throws NotFoundError when RM not in DB for upsert", async () => {
        await expect(handle({ action: "upsert", rawMaterialId: "00000000-0000-0000-0000-000000000099" }))
            .rejects.toThrow("not found in DB");
    });
});
