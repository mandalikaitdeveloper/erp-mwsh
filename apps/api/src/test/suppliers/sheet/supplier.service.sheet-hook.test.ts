import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as supplierService from "../../../modules/application/suppliers/supplier.service.js";
import * as sheetQueue from "../../../modules/application/suppliers/sheet/sheet.queue.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueSupplierSheetSync");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "SHK-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

beforeEach(async () => {
    await cleanup();
    enqueueSpy.mockClear();
    enqueueSpy.mockImplementation(async () => {});
});

afterAll(async () => {
    await cleanup();
    enqueueSpy.mockRestore();
});

const BODY = { code: "SHK-0001", name: "Hook Test Supplier" };

async function getRow() {
    return prisma.supplier.findFirstOrThrow({ where: { code: "SHK-0001" } });
}

describe("supplier.service sheet hooks", () => {
    test("create → emit upsert", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        const row = await getRow();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("update → emit upsert", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        enqueueSpy.mockClear();
        await supplierService.update(dto.slug, { name: "Hook Test Supplier Renamed" }, "test@test.local");
        const row = await getRow();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("softDelete → emit delete", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        enqueueSpy.mockClear();
        await supplierService.softDelete(dto.slug, "test@test.local");
        const row = await getRow();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: row.id, slug: dto.slug });
    });

    test("restore → emit upsert", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        await supplierService.softDelete(dto.slug, "test@test.local");
        enqueueSpy.mockClear();
        await supplierService.restore(dto.slug, "test@test.local");
        const row = await getRow();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: row.id, slug: dto.slug });
    });

    test("cleanTrash → TIDAK emit", async () => {
        const dto = await supplierService.create(BODY, "test@test.local");
        await supplierService.softDelete(dto.slug, "test@test.local");
        enqueueSpy.mockClear();
        await supplierService.cleanTrash("test@test.local");
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("create gagal (duplicate code) → TIDAK emit", async () => {
        await supplierService.create(BODY, "test@test.local");
        enqueueSpy.mockClear();
        await expect(
            supplierService.create({ code: "SHK-0001", name: "Different Name X" }, "test@test.local"),
        ).rejects.toThrow();
        expect(enqueueSpy).not.toHaveBeenCalled();
    });
});
