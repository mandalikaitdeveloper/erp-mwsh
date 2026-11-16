import type { ItemStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../../inventory/fg/fg-item.fixture.js";

/*
 * Plan T26 fixtures: general items (no role row, IM2, IM24) and the rows that restrict their clean Trash
 * (a PO line, a supplier price). Rows are written directly, so the tests reach no receipt or QC service (N9).
 * Every row carries the prefix, so the cleanup is scoped.
 */

export const GI_PREFIX = "GI26-";
export const GI_SLUG = "gi26-";
const ACTOR = "gi26@test.local";

let sequence = 0;
const next = (label: string) => `${label}${Date.now().toString(36)}${(sequence += 1).toString(36)}`.slice(0, 20);

export const seedGeneral = (key: string, extra: { status?: ItemStatus; deleted_at?: Date } = {}) =>
    seedItem({ sku: `${GI_PREFIX}${key}`, slug: `${GI_SLUG}${key.toLowerCase()}`, name: `${GI_PREFIX}${key}`, roles: [], ...extra });

export async function seedSupplier(isFragrance = false): Promise<{ id: number; slug: string }> {
    const code = next("GI").slice(0, 15);
    const slug = `${GI_SLUG}${code.toLowerCase()}`;
    const supplier = await prisma.supplier.create({ data: { code, slug, name: `${GI_PREFIX}Supplier ${code}`, is_fragrance: isFragrance } });
    return { id: supplier.id, slug };
}

export async function linkSupplier(itemId: string, supplierId: number, preferred = false): Promise<void> {
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplierId, raw_material_id: itemId, currency: "IDR", unit_price: 10, is_preferred: preferred },
    });
}

/** A PO with one line of the item (the Restrict reference of clean Trash, AC22). */
export async function seedPoLine(itemId: string): Promise<void> {
    const supplier = await seedSupplier();
    const slug = `${GI_SLUG}po-${next("")}`;
    const po = await prisma.purchaseOrder.create({
        data: {
            slug, supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1,
            po_date: new Date(Date.UTC(2026, 10, 1)), total_amount: 100, total_amount_idr: 100, subtotal_amount: 100,
            subtotal_amount_idr: 100, supplier_payable_amount: 100, supplier_payable_amount_idr: 100,
            created_by: ACTOR, updated_by: ACTOR,
        },
    });
    await prisma.purchaseOrderItem.create({
        data: { slug: `${slug}-l1`, po_id: po.id, rm_id: itemId, rm_name_snapshot: `${GI_PREFIX}line`, ordered_qty: 10, unit_price: 1 },
    });
}

/** Deletes every fixture row of the prefix, children first. */
export async function cleanupGeneralFixtures(): Promise<void> {
    const items = await prisma.item.findMany({ where: { sku: { startsWith: GI_PREFIX } }, select: { id: true } });
    await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: items.map((item) => item.id) } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${GI_SLUG}po-` } } });
    await deleteItems({ sku: { startsWith: GI_PREFIX } });
    await deleteItemLeftovers(GI_PREFIX);
    await prisma.supplierMaterial.deleteMany({ where: { supplier: { slug: { startsWith: GI_SLUG } } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: GI_SLUG } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: GI_SLUG } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: GI_SLUG } } });
    await prisma.loggingActivity.deleteMany({ where: { description: { contains: GI_PREFIX } } });
}
