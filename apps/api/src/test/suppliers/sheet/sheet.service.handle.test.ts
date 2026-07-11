import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../config/prisma.js";
import { GoogleSheetsClient } from "../../../lib/google-sheets.js";
import { handle } from "../../../modules/application/suppliers/sheet/sheet.service.js";
import { EXPECTED_HEADERS } from "../../../modules/application/suppliers/sheet/sheet.utils.js";

const readRangeSpy   = spyOn(GoogleSheetsClient.prototype, "readRange");
const writeRangeSpy  = spyOn(GoogleSheetsClient.prototype, "writeRange");
const appendRangeSpy = spyOn(GoogleSheetsClient.prototype, "appendRange");
const deleteRowSpy   = spyOn(GoogleSheetsClient.prototype, "deleteRow");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "SHS-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

// rows = A2:H; default: 1 row existing milik supplier lain
const OTHER_ROW = ["other-slug", "SHS-OTHER", "Other", "", "+62800000009", "IDR", "LOCAL", ""];

function mockSheet(dataRows: string[][], headers: string[] = EXPECTED_HEADERS) {
    readRangeSpy.mockImplementation(async (range: string) => {
        if (range === "A1:H1") return [headers];
        return dataRows;
    });
    writeRangeSpy.mockResolvedValue(undefined);
    appendRangeSpy.mockResolvedValue(undefined);
    deleteRowSpy.mockResolvedValue(undefined);
}

async function createSupplier(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: {
            code: "SHS-0001", name: "Sheet Handle Test", slug: "shs-handle-test",
            phone: "+628111111111", is_fragrance: false, ...over,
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

describe("handle upsert", () => {
    test("no match → append full row A:H", async () => {
        const s = await createSupplier();
        mockSheet([OTHER_ROW]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(appendRangeSpy).toHaveBeenCalledWith("A:H", [[
            "shs-handle-test", "SHS-0001", "Sheet Handle Test", "",
            "+628111111111", "IDR", "LOCAL", "",
        ]]);
        expect(writeRangeSpy).not.toHaveBeenCalled();
    });

    test("match by slug → writeRange full row", async () => {
        const s = await createSupplier();
        mockSheet([OTHER_ROW, ["shs-handle-test", "", "Old Name", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A3:H3", [[
            "shs-handle-test", "SHS-0001", "Sheet Handle Test", "",
            "+628111111111", "IDR", "LOCAL", "",
        ]]);
        expect(appendRangeSpy).not.toHaveBeenCalled();
    });

    test("match by CODE fallback (slug sheet kosong) → self-heal slug", async () => {
        const s = await createSupplier();
        mockSheet([["", "SHS-0001", "Old", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A2:H2", [[
            "shs-handle-test", "SHS-0001", "Sheet Handle Test", "",
            "+628111111111", "IDR", "LOCAL", "",
        ]]);
    });

    test("match by PHONE fallback (slug+code sheet kosong)", async () => {
        const s = await createSupplier();
        mockSheet([["", "", "Old", "", "+628111111111", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(writeRangeSpy).toHaveBeenCalledWith("A2:H2", [[
            "shs-handle-test", "SHS-0001", "Sheet Handle Test", "",
            "+628111111111", "IDR", "LOCAL", "",
        ]]);
    });

    test("supplier trashed → jalankan delete branch", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        mockSheet([["shs-handle-test", "SHS-0001", "X", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).toHaveBeenCalledWith(2);
        expect(appendRangeSpy).not.toHaveBeenCalled();
        expect(writeRangeSpy).not.toHaveBeenCalled();
    });

    test("supplier tidak ada di DB → throw", async () => {
        mockSheet([]);
        await expect(handle({ action: "upsert", supplierId: 999999, slug: "ghost" }))
            .rejects.toThrow("not found in DB");
    });

    test("supplier fragrance → throw out of scope", async () => {
        const s = await createSupplier({ is_fragrance: true });
        mockSheet([]);
        await expect(handle({ action: "upsert", supplierId: s.id, slug: s.slug }))
            .rejects.toThrow("out of sheet scope");
    });

    test("header mismatch → throw", async () => {
        const s = await createSupplier();
        mockSheet([], ["WRONG", "HEADER"]);
        await expect(handle({ action: "upsert", supplierId: s.id, slug: s.slug }))
            .rejects.toThrow("Sheet header mismatch");
    });

    test("sukses → resolve unresolved failures supplier itu", async () => {
        const s = await createSupplier();
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id: s.id, action: "upsert", error_message: "old",
                attempt_count: 3, last_attempted_at: new Date(),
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

describe("handle delete", () => {
    test("row ketemu (chain via DB row) → deleteRow", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        mockSheet([OTHER_ROW, ["", "SHS-0001", "X", "", "", "IDR", "LOCAL", ""]]);
        await handle({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).toHaveBeenCalledWith(3);
    });

    test("row tidak ketemu → no-op", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        mockSheet([OTHER_ROW]);
        await handle({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });

    test("supplier hilang dari DB (race cleanTrash) → lookup slug payload saja, no-op", async () => {
        mockSheet([OTHER_ROW]);
        await handle({ action: "delete", supplierId: 999999, slug: "ghost-slug" });
        expect(deleteRowSpy).not.toHaveBeenCalled();
    });
});
