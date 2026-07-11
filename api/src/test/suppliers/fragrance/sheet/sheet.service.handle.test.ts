import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { handle } from "../../../../modules/application/suppliers/fragrance/sheet/sheet.service.js";
import { EXPECTED_HEADERS } from "../../../../modules/application/suppliers/sheet/sheet.utils.js";

const readRangeSpy   = spyOn(GoogleSheetsClient.prototype, "readRange");
const writeRangeSpy  = spyOn(GoogleSheetsClient.prototype, "writeRange");
const appendRangeSpy = spyOn(GoogleSheetsClient.prototype, "appendRange");
const deleteRowSpy   = spyOn(GoogleSheetsClient.prototype, "deleteRow");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "FSH-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

const OTHER_ROW = ["other-frag-slug", "FSH-OTHER", "Other Frag", "", "+62800000019", "IDR", "LOCAL", ""];

function mockSheet(dataRows: string[][], headers: string[] = EXPECTED_HEADERS) {
    readRangeSpy.mockImplementation(async (range: string) => {
        if (range === "A1:H1") return [headers];
        return dataRows;
    });
    writeRangeSpy.mockResolvedValue(undefined);
    appendRangeSpy.mockResolvedValue(undefined);
    deleteRowSpy.mockResolvedValue(undefined);
}

async function createFragrance(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: {
            code: "FSH-0001", name: "Frag Handle Test", slug: "fsh-handle-test",
            phone: "+628122222222", is_fragrance: true, ...over,
        },
    });
}

beforeEach(async () => {
    await cleanup();
    readRangeSpy.mockClear(); writeRangeSpy.mockClear();
    appendRangeSpy.mockClear(); deleteRowSpy.mockClear();
});

afterAll(async () => {
    await cleanup();
    readRangeSpy.mockRestore(); writeRangeSpy.mockRestore();
    appendRangeSpy.mockRestore(); deleteRowSpy.mockRestore();
});

describe("fragrance handle upsert", () => {
    test("no match → append full row A:H", async () => {
        const s = await createFragrance();
        mockSheet([OTHER_ROW]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(appendRangeSpy).toHaveBeenCalledWith("A:H", [[
            "fsh-handle-test", "FSH-0001", "Frag Handle Test", "",
            "+628122222222", "IDR", "LOCAL", "",
        ]]);
    });

    test("match by slug → writeRange full row", async () => {
        const s = await createFragrance();
        mockSheet([OTHER_ROW, ["fsh-handle-test", "", "Old", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A3:H3", [[
            "fsh-handle-test", "FSH-0001", "Frag Handle Test", "",
            "+628122222222", "IDR", "LOCAL", "",
        ]]);
    });

    test("match by CODE fallback → self-heal slug", async () => {
        const s = await createFragrance();
        mockSheet([["", "FSH-0001", "Old", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A2:H2", [[
            "fsh-handle-test", "FSH-0001", "Frag Handle Test", "",
            "+628122222222", "IDR", "LOCAL", "",
        ]]);
    });

    test("supplier trashed → delete branch", async () => {
        const s = await createFragrance({ deleted_at: new Date() });
        mockSheet([["fsh-handle-test", "FSH-0001", "X", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).toHaveBeenCalledWith(2);
        expect(appendRangeSpy).not.toHaveBeenCalled();
    });

    test("supplier tidak ada di DB → throw", async () => {
        mockSheet([]);
        await expect(handle({ action: "upsert", supplierId: 999999, slug: "ghost" }))
            .rejects.toThrow("not found in DB");
    });

    test("POLARITY: supplier non-fragrance → throw out of fragrance scope", async () => {
        const s = await createFragrance({ is_fragrance: false });
        mockSheet([]);
        await expect(handle({ action: "upsert", supplierId: s.id, slug: s.slug }))
            .rejects.toThrow("out of fragrance sheet scope");
    });

    test("header mismatch → throw", async () => {
        const s = await createFragrance();
        mockSheet([], ["WRONG", "HEADER"]);
        await expect(handle({ action: "upsert", supplierId: s.id, slug: s.slug }))
            .rejects.toThrow("Sheet header mismatch");
    });

    test("sukses → resolve unresolved failures supplier itu", async () => {
        const s = await createFragrance();
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id: s.id, is_fragrance: true, action: "upsert",
                error_message: "old", attempt_count: 3, last_attempted_at: new Date(),
            },
        });
        mockSheet([OTHER_ROW]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        const unresolved = await prisma.supplierSheetSyncFailure.count({
            where: { supplier_id: s.id, resolved_at: null },
        });
        expect(unresolved).toBe(0);
    });
});

describe("fragrance handle delete", () => {
    test("row ketemu via CODE fallback → deleteRow", async () => {
        const s = await createFragrance({ deleted_at: new Date() });
        mockSheet([OTHER_ROW, ["", "FSH-0001", "X", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).toHaveBeenCalledWith(3);
    });

    test("row tidak ketemu → no-op", async () => {
        const s = await createFragrance({ deleted_at: new Date() });
        mockSheet([OTHER_ROW]);
        await handle({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });

    test("supplier hilang dari DB → lookup slug payload saja, no-op", async () => {
        mockSheet([OTHER_ROW]);
        await handle({ action: "delete", supplierId: 999999, slug: "ghost-frag-slug" });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });
});
