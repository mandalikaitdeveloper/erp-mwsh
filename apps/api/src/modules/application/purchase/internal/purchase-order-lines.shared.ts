import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { RatioText } from "@erp/shared/lib/unit-ratio";
import type { RM_WORK_ORDER_PRIORITY } from "@erp/shared/enums";
import { ConflictError } from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { chunk } from "../../../../lib/utils/chunk.js";
import { lineSnapshot, makeSlug, type PurchasableItem } from "./purchase-order.shared.js";

// The batched line insert of a draft PO (create and replace). It lives in `internal/` as a helper that takes the caller
// transaction: the caller wraps the PO write, the lines, and the allocations in one `prisma.$transaction` (R003).

/** One allocation of a validated line. The two Recommendation columns are both set or both left out (data.md → Data rules). */
export type ValidatedDraftAllocation = {
    work_order_id: number;
    allocated_qty: Prisma.Decimal;
    /** The APPROVER row of the approve that created the allocation (BR12). Left out for a manual draft. */
    recommendation_sign_off_id?: string;
    /** The Priority of the WO at the approve (BR11). Set together with `recommendation_sign_off_id`. */
    work_order_priority?: (typeof RM_WORK_ORDER_PRIORITY)[number];
};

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
    allocations: ValidatedDraftAllocation[];
};

/** One PO of a batched insert: its id, its validated lines, and the exchange rate of the line snapshots. */
export type DraftLinesInput = {
    poId: string;
    validated: readonly ValidatedDraftLine[];
    exchangeRate: Prisma.Decimal;
    /** The `created_by` of the allocations. */
    createdBy: string;
    previousSlugs?: ReadonlyMap<string, string>;
};

/** Rows per statement. One row binds at most 20 parameters, so a chunk stays far under the PostgreSQL limit of 65535 (R18). */
const INSERT_CHUNK = 1000;

/**
 * Batched item + allocation insert for the lines of many POs at once (the approve inserts all its Draft POs here). Item and
 * allocation ids are generated client-side, so each table takes one `createMany` per chunk of 1000 rows, whatever the number
 * of POs. The number of statements depends on the row count only (D09, R18).
 */
export async function createItemsAndAllocationsForPos(
    tx: Prisma.TransactionClient,
    inputs: readonly DraftLinesInput[],
): Promise<void> {
    const preparedItems = inputs.flatMap((input) => input.validated.map((item) => ({
        id: randomUUID(),
        slug: input.previousSlugs?.get(`${item.item.id}:${item.unit.id}`) ?? makeSlug("poi"),
        poId: input.poId,
        exchangeRate: input.exchangeRate,
        createdBy: input.createdBy,
        ...item,
    })));
    if (preparedItems.length === 0) return;

    // BR7: the body check refuses a duplicate item and unit before this insert with 422; a P2002 of the unique key
    // `(po_id, item_id, unit_id)` comes from a concurrent save and maps to 409 (AC9, the key stays the last guard).
    for (const part of chunk(preparedItems, INSERT_CHUNK)) {
        await tx.purchaseOrderItem.createMany({
            data: part.map((item) => ({
                id: item.id,
                slug: item.slug,
                po_id: item.poId,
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
                ...lineSnapshot(item.orderedQty, item.unitPrice, item.exchangeRate),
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
    }

    const allocationRows = preparedItems.flatMap((item) =>
        item.allocations.map((allocation) => ({
            id: makeSlug("poa"),
            work_order_id: allocation.work_order_id,
            po_item_id: item.id,
            allocated_qty: allocation.allocated_qty,
            created_by: item.createdBy,
            ...(allocation.recommendation_sign_off_id !== undefined && allocation.work_order_priority !== undefined
                ? { recommendation_sign_off_id: allocation.recommendation_sign_off_id, work_order_priority: allocation.work_order_priority }
                : {}),
        })),
    );
    for (const part of chunk(allocationRows, INSERT_CHUNK)) {
        await tx.pOWorkOrderAllocation.createMany({ data: part });
    }
}

/**
 * Batched item + allocation insert for draft create/replace (Global
 * Constraint: no Prisma await inside item/allocation loops). It is the one-PO form of `createItemsAndAllocationsForPos`.
 */
export async function createItemsAndAllocationsBatch(
    tx: Prisma.TransactionClient,
    poId: string,
    validated: readonly ValidatedDraftLine[],
    actorEmail: string,
    exchangeRate: Prisma.Decimal,
    previousSlugs: ReadonlyMap<string, string> = new Map(),
): Promise<void> {
    await createItemsAndAllocationsForPos(tx, [{ poId, validated, exchangeRate, createdBy: actorEmail, previousSlugs }]);
}
