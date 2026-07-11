import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as fragranceService from "../../../../modules/application/suppliers/fragrance/fragrance.service.js";
import * as fragSheetQueue from "../../../../modules/application/suppliers/fragrance/sheet/sheet.queue.js";
import * as supplierSheetQueue from "../../../../modules/application/suppliers/sheet/sheet.queue.js";

const fragEnqueueSpy    = spyOn(fragSheetQueue, "enqueueSupplierFragranceSheetSync");
const nonFragEnqueueSpy = spyOn(supplierSheetQueue, "enqueueSupplierSheetSync");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "FSHK-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

beforeEach(async () => {
    await cleanup();
    fragEnqueueSpy.mockClear();
    fragEnqueueSpy.mockImplementation(async () => {});
    nonFragEnqueueSpy.mockClear();
    nonFragEnqueueSpy.mockImplementation(async () => {});
});

afterAll(async () => {
    await cleanup();
    fragEnqueueSpy.mockRestore();
    nonFragEnqueueSpy.mockRestore();
});

const BODY = { code: "FSHK-0001", name: "Frag Hook Test Supplier" };

async function getRow() {
    return prisma.supplier.findFirstOrThrow({ where: { code: "FSHK-0001" } });
}

describe("fragrance.service sheet hooks", () => {
    test("create → emit upsert ke queue FRAGRANCE saja", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        const row = await getRow();
        expect(fragEnqueueSpy).toHaveBeenCalledTimes(1);
        expect(fragEnqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
        expect(nonFragEnqueueSpy).not.toHaveBeenCalled();
    });

    test("update → emit upsert", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        fragEnqueueSpy.mockClear();
        await fragranceService.update(dto.slug, { name: "Frag Hook Renamed" }, "test@test.local");
        const row = await getRow();
        expect(fragEnqueueSpy).toHaveBeenCalledTimes(1);
        expect(fragEnqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("softDelete → emit delete", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        fragEnqueueSpy.mockClear();
        await fragranceService.softDelete(dto.slug, "test@test.local");
        const row = await getRow();
        expect(fragEnqueueSpy).toHaveBeenCalledTimes(1);
        expect(fragEnqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: row.id, slug: dto.slug });
    });

    test("restore → emit upsert", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        await fragranceService.softDelete(dto.slug, "test@test.local");
        fragEnqueueSpy.mockClear();
        await fragranceService.restore(dto.slug, "test@test.local");
        const row = await getRow();
        expect(fragEnqueueSpy).toHaveBeenCalledTimes(1);
        expect(fragEnqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("cleanTrash → TIDAK emit", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        await fragranceService.softDelete(dto.slug, "test@test.local");
        fragEnqueueSpy.mockClear();
        await fragranceService.cleanTrash("test@test.local");
        expect(fragEnqueueSpy).not.toHaveBeenCalled();
    });

    test("create gagal (duplicate code) → TIDAK emit", async () => {
        await fragranceService.create(BODY, "test@test.local");
        fragEnqueueSpy.mockClear();
        await expect(
            fragranceService.create({ code: "FSHK-0001", name: "Different Frag Name" }, "test@test.local"),
        ).rejects.toThrow();
        expect(fragEnqueueSpy).not.toHaveBeenCalled();
    });

    test("CROSS-CONTAMINATION: seluruh mutasi fragrance tidak pernah panggil enqueue non-fragrance", async () => {
        const dto = await fragranceService.create(BODY, "test@test.local");
        await fragranceService.update(dto.slug, { name: "Renamed Again X" }, "test@test.local");
        await fragranceService.softDelete(dto.slug, "test@test.local");
        await fragranceService.restore(dto.slug, "test@test.local");
        expect(nonFragEnqueueSpy).not.toHaveBeenCalled();
    });
});
