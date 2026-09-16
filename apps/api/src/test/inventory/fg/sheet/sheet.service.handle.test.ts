import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { handle } from "../../../../modules/application/inventory/fg/sheet/sheet.service.js";

const EXPECTED_HEADERS = ["SLUG", "CODE", "SAFETY", "NAME", "CATEGORY", "GENDER", "SIZE", "UOM", "DISTRIBUTION", "OTHERS"];

const readRangeSpy   = spyOn(GoogleSheetsClient.prototype, "readRange" as any);
const writeRangeSpy  = spyOn(GoogleSheetsClient.prototype, "writeRange" as any);
const appendRangeSpy = spyOn(GoogleSheetsClient.prototype, "appendRange" as any);
const deleteRowSpy   = spyOn(GoogleSheetsClient.prototype, "deleteRow" as any);

const BASE_FG = {
    code:     "SH-FG-001",
    name:     "Sheet Test FG",
    size:     77701,
    category: "SH-Category",
    unit:     "PCS",
};

async function cleanupSH() {
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "SH-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SH-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { name: { startsWith: "SH-" } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: [77701] } } });
    await prisma.fGSheetSyncFailure.deleteMany();
}

beforeEach(async () => {
    await cleanupSH();
    readRangeSpy.mockClear();
    writeRangeSpy.mockClear();
    appendRangeSpy.mockClear();
    deleteRowSpy.mockClear();
    readRangeSpy.mockImplementation(async (range: string) => {
        if (range === "A1:J1") return [EXPECTED_HEADERS];
        return [];
    });
    writeRangeSpy.mockImplementation(async () => {});
    appendRangeSpy.mockImplementation(async () => {});
    deleteRowSpy.mockImplementation(async () => {});
});

afterEach(cleanupSH);

async function createTestFG(overrides = {}) {
    const { create } = await import("../../../../modules/application/inventory/fg/fg.service.js");
    return create({ ...BASE_FG, ...overrides } as any, "test@test.local");
}

describe("handle — upsert (new row)", () => {
    test("appends row when slug not in sheet", async () => {
        await createTestFG();
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "SH-FG-001" } });
        expect(dbFG).not.toBeNull();

        await handle({ action: "upsert", fgId: dbFG!.id });

        expect(appendRangeSpy).toHaveBeenCalledTimes(1);
        const [range, values] = appendRangeSpy.mock.calls[0] as [string, string[][]];
        expect(range).toBe("A:J");
        expect(values[0]![0]).toBe(dbFG!.slug);    // slug in col A
        expect(values[0]![1]).toBe("SH-FG-001"); // CODE in col B
    });

    test("auto-resolves existing failures on successful upsert", async () => {
        await createTestFG();
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "SH-FG-001" } });
        await prisma.fGSheetSyncFailure.create({
            data: {
                fg_id: dbFG!.id, action: "upsert", error_message: "old error",
                attempt_count: 3, last_attempted_at: new Date(),
            },
        });

        await handle({ action: "upsert", fgId: dbFG!.id });

        const resolved = await prisma.fGSheetSyncFailure.findFirst({ where: { fg_id: dbFG!.id } });
        expect(resolved?.resolved_at).not.toBeNull();
    });
});

describe("handle — upsert (existing row)", () => {
    test("updates B-J when slug found in sheet at row n", async () => {
        await createTestFG();
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "SH-FG-001" } });

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "A1:J1") return [EXPECTED_HEADERS];
            if (range === "A2:A")  return [[dbFG!.slug]];
            return [];
        });

        await handle({ action: "upsert", fgId: dbFG!.id });

        expect(writeRangeSpy).toHaveBeenCalledTimes(1);
        const [range, values] = writeRangeSpy.mock.calls[0] as [string, string[][]];
        expect(range).toBe("B2:J2");
        expect(values[0]!).toHaveLength(9); // B-J only, no slug
        expect(appendRangeSpy).not.toHaveBeenCalled();
    });
});

describe("handle — delete", () => {
    test("deletes row when slug found", async () => {
        await createTestFG();
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "SH-FG-001" } });

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "A1:J1") return [EXPECTED_HEADERS];
            if (range === "A2:A")  return [[dbFG!.slug]];
            return [];
        });

        await handle({ action: "delete", fgId: dbFG!.id });

        expect(deleteRowSpy).toHaveBeenCalledWith(2); // index 0 → row 2
    });

    test("no-op when slug not found", async () => {
        await handle({ action: "delete", fgId: "00000000-0000-0000-0000-000000000001" });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });

    test("throws on header mismatch before deleting anything", async () => {
        await createTestFG();
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "SH-FG-001" } });

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "A1:J1") return [["WRONG", "HEADERS"]];
            if (range === "A2:A")  return [[dbFG!.slug]];
            return [];
        });

        await expect(handle({ action: "delete", fgId: dbFG!.id }))
            .rejects.toThrow("Sheet header mismatch");
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });
});

describe("handle — error cases", () => {
    test("throws on header mismatch", async () => {
        await createTestFG();
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "SH-FG-001" } });

        readRangeSpy.mockImplementation(async (range: string) => {
            if (range === "A1:J1") return [["WRONG", "HEADERS"]];
            return [];
        });

        await expect(handle({ action: "upsert", fgId: dbFG!.id }))
            .rejects.toThrow("Sheet header mismatch");
    });

    test("ignores an obsolete upsert when FG was deleted before the worker ran", async () => {
        await expect(handle({ action: "upsert", fgId: "00000000-0000-0000-0000-000000000001" }))
            .resolves.toBeUndefined();
        expect(appendRangeSpy).not.toHaveBeenCalled();
        expect(writeRangeSpy).not.toHaveBeenCalled();
    });
});
