import type { Prisma } from "@prisma/client";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import { PURCHASE_ORDER_REVISION_MAX } from "@erp/shared/purchase/po/revision/revision.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { ValidationError } from "../../../../../lib/errors.js";
import { loadSupplierCoverageForItems } from "../../../../../lib/purchase-coverage/coverage.js";

// The full-PO snapshot of a PO Revision (transaction-control data.md → Snapshot shape; BR19) and the capacity check of a revision
// that applies. T31 (immediate amend), T32 (approve), and T34 (split) call these helpers.

const iso = (value: Date | null): string | null => value?.toISOString().slice(0, 10) ?? null;

/** One PO snapshot: JSON that fits `purchase_order_revisions.before_snapshot` and `after_snapshot`. Decimals are strings. */
export type PurchaseOrderSnapshot = Prisma.InputJsonObject & {
    header: Prisma.InputJsonObject;
    lines: Prisma.InputJsonObject[];
    charges: Prisma.InputJsonObject[];
    payment_terms: Prisma.InputJsonObject[];
};

/**
 * Reads the PO under the caller's lock (header, lines, charges, payment terms) with a fixed number of queries (D09). The
 * `received_qty` of a line is the supplier coverage of the line, the same number the PO detail shows.
 */
export const readPurchaseOrderSnapshot = async (tx: Prisma.TransactionClient, poId: string): Promise<PurchaseOrderSnapshot> => {
    const po = await tx.purchaseOrder.findUniqueOrThrow({
        where: { id: poId },
        include: {
            supplier: { select: { id: true, name: true } },
            items: { orderBy: { id: "asc" } },
            charges: { orderBy: { sort_order: "asc" } },
            payment_terms: { orderBy: { sort_order: "asc" } },
        },
    });
    const coverage = new Map((await loadSupplierCoverageForItems(tx, po.items.map((line) => line.id))).map((row) => [row.po_item_id, row]));
    return {
        header: {
            po_number: po.po_number,
            po_date: iso(po.po_date),
            expected_delivery_date: iso(po.expected_delivery_date),
            currency: po.currency,
            exchange_rate: po.exchange_rate.toFixed(),
            vat_exempt: po.vat_exempt,
            no_additional_charges: po.no_additional_charges,
            subtotal_amount: po.subtotal_amount.toFixed(2),
            total_amount: po.total_amount.toFixed(2),
            total_amount_idr: po.total_amount_idr.toFixed(2),
            supplier_payable_amount: po.supplier_payable_amount.toFixed(2),
            supplier_payable_amount_idr: po.supplier_payable_amount_idr.toFixed(2),
            notes: po.notes,
            supplier: { id: po.supplier.id, name: po.supplier.name },
        },
        lines: po.items.map((line) => ({
            id: line.id,
            item_name: line.rm_name_snapshot,
            unit: line.rm_uom_snapshot,
            ordered_qty: line.ordered_qty.toFixed(2),
            unit_price: line.unit_price.toFixed(UNIT_PRICE_DECIMALS),
            cancelled_qty: line.cancelled_qty.toFixed(2),
            received_qty: (coverage.get(line.id)?.supplier_received_qty ?? 0).toString(),
        })),
        charges: po.charges.map((charge) => ({
            id: charge.id,
            label: charge.label,
            charge_type: charge.charge_type,
            // The category snapshot of the row: the totals of a state computed from this snapshot read the treatment (D07).
            category_id: charge.category_id,
            treatment: charge.treatment,
            billed_by: charge.billed_by,
            percent_value: charge.percent_value?.toFixed(2) ?? null,
            amount: charge.amount.toFixed(2),
            amount_idr: charge.amount_idr.toFixed(2),
        })),
        payment_terms: po.payment_terms.map((term) => ({
            id: term.id,
            percent_of_total: term.percent_of_total.toFixed(2),
            due_date: iso(term.due_date),
            amount: term.amount.toFixed(2),
            status: term.status,
        })),
    };
};

/**
 * The room check of a revision that applies at once (flow.md → Request, step 4): a PO holds at most 100 revisions, so the 101st
 * answers 422 `PO_REVISION_LIMIT`. `writePendingRevision` runs the same check for a revision that waits. Call it under the PO lock.
 */
export const assertRevisionCapacity = async (tx: Prisma.TransactionClient, poId: string): Promise<void> => {
    const count = await tx.purchaseOrderRevision.count({ where: { po_id: poId } });
    if (count >= PURCHASE_ORDER_REVISION_MAX) {
        throw new ValidationError("Batas revisi PO tercapai", undefined, 422, PURCHASE_ORDER_ERROR_CODE.PO_REVISION_LIMIT);
    }
};
