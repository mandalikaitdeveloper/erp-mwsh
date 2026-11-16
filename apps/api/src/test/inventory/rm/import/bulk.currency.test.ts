import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { bulkUpsertSupplierMaterials } from "../../../../modules/application/inventory/rm/import/bulk/bulk.upsert.js";
import type { RMImportPreviewRow } from "../../../../modules/application/inventory/rm/import/import.schema.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../../fg/fg-item.fixture.js";

const PREFIX = "CURIMP-";

async function cleanup() {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

class Rollback extends Error {
    constructor(readonly links: Array<{ raw_material_id: string; currency: string; unit_price: number }>) {
        super("rollback");
    }
}

const row = (sku: string, supplier: string, price: number) => ({
    slug: null, sku, name: sku, category: "", unit: "", min_buy: null, min_stock: null,
    lead_time: null, supplier, price, errors: [], warnings: [], is_others: undefined,
}) as unknown as RMImportPreviewRow; // reason: preview row fixture with only the fields the bulk write reads

describe("bulkUpsertSupplierMaterials — link currency (BR5)", () => {
    test("AC4, AC6: a new link takes the supplier currency and an existing USD link stays USD, without the insert trigger", async () => {
        const usdSupplier = await prisma.supplier.create({ data: { code: `${PREFIX}USD`, slug: "curimp-usd", name: "Curimp Usd", currency: "USD" } });
        const idrSupplier = await prisma.supplier.create({ data: { code: `${PREFIX}IDR`, slug: "curimp-idr", name: "Curimp Idr", currency: "IDR" } });
        // Item master (T6): the link references the item (IM26).
        const newRm = await seedItem({ sku: `${PREFIX}NEW`, slug: "curimp-new", name: "Curimp New", roles: ["RM"] });
        const oldRm = await seedItem({ sku: `${PREFIX}OLD`, slug: "curimp-old", name: "Curimp Old", roles: ["RM"] });
        await prisma.supplierMaterial.create({ data: { supplier_id: idrSupplier.id, raw_material_id: oldRm.id, unit_price: 12, currency: "USD" } });

        // The database rejects missing currency after rollout; the import supplies it explicitly.
        const result = await prisma.$transaction(async (tx) => {
            await bulkUpsertSupplierMaterials(
                tx,
                [{ id: newRm.id, sku: newRm.sku, op: "update" }, { id: oldRm.id, sku: oldRm.sku, op: "update" }],
                [row(newRm.sku, usdSupplier.code, 5), row(oldRm.sku, idrSupplier.code, 99)],
                { [usdSupplier.code]: usdSupplier.id, [idrSupplier.code]: idrSupplier.id },
            );
            const links = await tx.supplierMaterial.findMany({ where: { raw_material_id: { in: [newRm.id, oldRm.id] } } });
            throw new Rollback(links.map((link) => ({ raw_material_id: link.raw_material_id, currency: link.currency, unit_price: Number(link.unit_price) })));
        }).catch((error: unknown) => {
            if (error instanceof Rollback) return error.links;
            throw error;
        });

        const byRm = Object.fromEntries(result.map((link) => [link.raw_material_id, [link.currency, link.unit_price]]));
        expect(byRm).toEqual({ [newRm.id]: ["USD", 5], [oldRm.id]: ["USD", 99] });
    });
});
