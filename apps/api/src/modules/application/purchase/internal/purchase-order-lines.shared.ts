import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { RatioText } from "@erp/shared/lib/unit-ratio";
import { ConflictError } from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { lineSnapshot, makeSlug, type PurchasableItem } from "./purchase-order.shared.js";

// The batched line insert of a draft PO (create and replace). It lives in `internal/` as a helper that takes the caller
// transaction: the caller wraps the PO write, the lines, and the allocations in one `prisma.$transaction` (R003).

/** The validated draft line that the insert reads. The service builds it in `validateDraftItems`. */
export type ValidatedDraftLine = {
    item: PurchasableItem;
    unit: { id: number; name: string };
    ratio: RatioText;
    orderedQty: Prisma.Decimal;
    manualQty: Prisma.Decimal;
    manualReason: string | null;
    unitPrice: Prisma.Decimal;
    overrideReason: string | null;
    expectedDeliveryDate: Date | null;
    notes: string | null;
    allocations: Array<{ work_order_id: number; allocated_qty: Prisma.Decimal }>;
};

/**
 * Batched item + allocation insert for draft create/replace (Global
 * Constraint: no Prisma await inside item/allocation loops). Item/allocation
 * ids are generated client-side so both tables can be persisted with exactly
 * one `createMany` each, regardless of item count.
 */
export async function createItemsAndAllocationsBatch(
    tx: Prisma.TransactionClient,
    poId: string,
    validated: readonly ValidatedDraftLine[],
    actorEmail: string,
    exchangeRate: Prisma.Decimal,
    previousSlugs: ReadonlyMap<string, string> = new Map(),
): Promise<void> {
    if (validated.length === 0) return;

    const preparedItems = validated.map((item) => ({
        id: randomUUID(),
        slug: previousSlugs.get(`${item.item.id}:${item.unit.id}`) ?? makeSlug("poi"),
        ...item,
    }));

    // BR7: the body check refuses a duplicate item and unit before this insert with 422; a P2002 of the unique key
    // `(po_id, item_id, unit_id)` comes from a concurrent save and maps to 409 (AC9, the key stays the last guard).
    await tx.purchaseOrderItem.createMany({
        data: preparedItems.map((item) => ({
            id: item.id,
            slug: item.slug,
            po_id: poId,
            item_id: item.item.id,
            item_type: item.item.type,
            // BR6, BR8: the line unit and its exact ratio n/d, frozen at insert.
            unit_id: item.unit.id,
            item_unit_ratio_n: new Prisma.Decimal(item.ratio.n),
            item_unit_ratio_d: new Prisma.Decimal(item.ratio.d),
            // The column names stay (data.md): the SKU, the item name, and the line unit name (AC24).
            rm_code_snapshot: item.item.sku,
            rm_name_snapshot: item.item.name,
            rm_uom_snapshot: item.unit.name,
            ordered_qty: item.orderedQty,
            cancelled_qty: new Prisma.Decimal(0),
            manual_qty: item.manualQty,
            manual_reason: item.manualReason,
            unit_price: item.unitPrice,
            ...lineSnapshot(item.orderedQty, item.unitPrice, exchangeRate),
            expected_delivery_date: item.expectedDeliveryDate,
            notes: item.notes,
            override_reason: item.overrideReason,
        })),
    }).catch((error: unknown) => {
        // AC9: the body check already refused a duplicate in the payload, so a hit here is a line that a concurrent save wrote.
        if (isPrismaUniqueError(error)) {
            throw new ConflictError("PO berubah oleh penyimpanan lain; muat ulang lalu coba lagi", "STALE_PURCHASE_ORDER_VERSION");
        }
        throw error;
    });

    const allocationRows = preparedItems.flatMap((item) =>
        item.allocations.map((allocation) => ({
            id: makeSlug("poa"),
            work_order_id: allocation.work_order_id,
            po_item_id: item.id,
            allocated_qty: allocation.allocated_qty,
            created_by: actorEmail,
        })),
    );
    if (allocationRows.length > 0) {
        await tx.pOWorkOrderAllocation.createMany({ data: allocationRows });
    }
}
