import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import * as supplierService from "../../modules/application/suppliers/supplier.service.js";
import { bulkUpsertSuppliers, type BulkSupplierRow } from "../../modules/application/suppliers/import/bulk/bulk.upsert.js";
import { rmItems } from "../purchase/purchase-item.fixture.js";

const PREFIX = "SCD-";

async function cleanup() {
    await rmItems.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

async function idrSupplierWithIdrLink() {
    const supplier = await prisma.supplier.create({
        data: { code: "SCD-SUP", slug: "scd-sup", name: `${PREFIX}Supplier`, country: "ID", source: "LOCAL", currency: "IDR" },
    });
    const rm = await rmItems.create({ data: { slug: "scd-rm", name: `${PREFIX}RM` } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 185000, currency: "IDR" } });
    return supplier;
}

const linkOf = (supplierId: number) => prisma.supplierMaterial.findFirstOrThrow({ where: { supplier_id: supplierId } });

describe("BR4: a supplier currency change changes no link", () => {
    test("AC5, AB3: the supplier form sets USD and the IDR link keeps its currency and price", async () => {
        const supplier = await idrSupplierWithIdrLink();

        await supplierService.update(supplier.slug, { currency: "USD" }, "scd@test.local");

        const link = await linkOf(supplier.id);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).currency).toBe("USD");
        expect([link.currency, Number(link.unit_price)]).toEqual(["IDR", 185000]);
    });

    test("AC5, AB3: the supplier import sets USD and the IDR link keeps its currency and price", async () => {
        const supplier = await idrSupplierWithIdrLink();
        const row = {
            code: supplier.code, name: supplier.name, slug: supplier.slug, addresses: null, country: "ID",
            phone: null, source: "LOCAL", currency: "USD",
        } as unknown as BulkSupplierRow; // reason: import row fixture with only the fields the bulk write reads

        await bulkUpsertSuppliers(prisma, [row], "update", false);

        const link = await linkOf(supplier.id);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).currency).toBe("USD");
        expect([link.currency, Number(link.unit_price)]).toEqual(["IDR", 185000]);
    });
});
