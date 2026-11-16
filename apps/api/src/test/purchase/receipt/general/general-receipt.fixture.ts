import { Prisma, type PurchaseOrderStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../../../inventory/fg/fg-item.fixture.js";

/*
 * Plan T27 fixtures: a PO of mixed lines (general, RM, FG-only) written directly, so the tests reach no QC or
 * receipt service (N9). Every row carries the prefix, so the cleanup is scoped.
 */

export const GR_PREFIX = "GR27-";
export const GR_SLUG = "gr27-";
export const GR_ACTOR = "gr27@test.local";

export type LineKind = "general" | "rm" | "fg";
export type GeneralPoFixture = {
    po_id: string;
    po_slug: string;
    version: number;
    lines: Array<{ id: string; slug: string; item_id: string; kind: LineKind }>;
};

let sequence = 0;
const next = () => `${Date.now().toString(36)}${(sequence += 1).toString(36)}`;

export async function seedGeneralPo(input: {
    lines: Array<{ kind: LineKind; qty: number }>;
    status?: PurchaseOrderStatus;
    fragrance?: boolean;
    source?: "LOCAL" | "IMPORT";
}): Promise<GeneralPoFixture> {
    const tag = next();
    const supplier = await prisma.supplier.create({
        data: {
            code: `GR${tag}`.slice(0, 15), slug: `${GR_SLUG}${tag}`, name: `${GR_PREFIX}Supplier ${tag}`,
            is_fragrance: input.fragrance ?? false, source: input.source ?? "LOCAL",
        },
    });
    const items: Array<{ id: string; kind: LineKind }> = [];
    for (const [index, line] of input.lines.entries()) {
        const key = `${tag}-${index}`;
        const item = await seedItem({
            sku: `${GR_PREFIX}${key}`, slug: `${GR_SLUG}${key}`.toLowerCase(), name: `${GR_PREFIX}${key}`,
            roles: line.kind === "general" ? [] : line.kind === "rm" ? ["RM"] : ["FG"],
        });
        items.push({ id: item.id, kind: line.kind });
    }
    const total = input.lines.reduce((sum, line) => sum + line.qty, 0);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${GR_SLUG}po-${tag}`, po_number: `PO-GR${tag}`.slice(0, 20), supplier_id: supplier.id, source: "MANUAL",
            status: input.status ?? "ORDERED", currency: "IDR", exchange_rate: 1, po_date: new Date(Date.UTC(2026, 10, 1)),
            total_amount: total, total_amount_idr: total, subtotal_amount: total, subtotal_amount_idr: total,
            supplier_payable_amount: total, supplier_payable_amount_idr: total, created_by: GR_ACTOR, updated_by: GR_ACTOR,
            items: {
                create: input.lines.map((line, index) => ({
                    slug: `${GR_SLUG}${tag}-line${index}`, rm_id: items[index]!.id, rm_code_snapshot: `${GR_PREFIX}${tag}-${index}`,
                    rm_name_snapshot: `${GR_PREFIX}line ${index}`, ordered_qty: new Prisma.Decimal(line.qty), unit_price: 1,
                })),
            },
        },
        include: { items: { orderBy: { slug: "asc" } } },
    });
    return {
        po_id: po.id, po_slug: po.slug, version: po.version,
        lines: po.items.map((row, index) => ({ id: row.id, slug: row.slug, item_id: row.rm_id, kind: items[index]!.kind })),
    };
}

/** Counts of every table a general receipt must leave untouched (IM25). */
export async function stockEffectCounts(itemIds: string[]) {
    const [movements, stocks, incomings, lots] = await Promise.all([
        prisma.stockMovement.count({ where: { item_id: { in: itemIds } } }),
        prisma.itemStock.count({ where: { item_id: { in: itemIds } } }),
        prisma.qCIncoming.count({ where: { po: { slug: { startsWith: `${GR_SLUG}po-` } } } }),
        prisma.qCLot.count({ where: { receipt_item: { receipt: { po: { slug: { startsWith: `${GR_SLUG}po-` } } } } } }),
    ]);
    return { movements, stocks, incomings, lots };
}

/** Deletes every fixture row of the prefix, children first (reversal items point at their originals). */
export async function cleanupGeneralReceiptFixtures(): Promise<void> {
    const poWhere = { slug: { startsWith: `${GR_SLUG}po-` } };
    await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: poWhere }, reversal_of_item_id: { not: null } } });
    await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: poWhere } } });
    await prisma.purchaseReceipt.deleteMany({ where: { po: poWhere } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: `${GR_SLUG}wh-` } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: poWhere } });
    await prisma.purchaseOrder.deleteMany({ where: poWhere });
    await deleteItems({ sku: { startsWith: GR_PREFIX } });
    await deleteItemLeftovers(GR_PREFIX);
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: GR_SLUG } } });
    await prisma.loggingActivity.deleteMany({ where: { email: GR_ACTOR } });
}
