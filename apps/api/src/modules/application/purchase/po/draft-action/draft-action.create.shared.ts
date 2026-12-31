import { Prisma } from "@prisma/client";
import { makeSlug } from "../../internal/purchase-order.shared.js";

// The new drafts of a split and of a move with the current supplier (draft-flexibility README BR10; draft-move-panel flow.md → New
// destination draft). The caller holds the locks, moves the lines, and recomputes each draft.

const ZERO = new Prisma.Decimal(0);

export type NewDraft = { id: string; slug: string };

/** BR10, D11: a new draft copies the origin header, with its charges and the percents and due dates of its terms. Amounts follow in `recomputeDraft`. */
export const createDraftCopies = async (tx: Prisma.TransactionClient, origin: { id: string; source: "MANUAL" | "FORECAST_WORK_ORDER" | "MIXED" }, drafts: readonly NewDraft[], actorEmail: string): Promise<void> => {
    if (drafts.length === 0) return;
    const header = await tx.purchaseOrder.findUniqueOrThrow({
        where: { id: origin.id },
        select: {
            supplier_id: true, destination_warehouse_id: true, currency: true, exchange_rate: true, exchange_rate_date: true, po_date: true, expected_delivery_date: true,
            notes: true, no_additional_charges: true, vat_exempt: true,
            charges: { orderBy: { sort_order: "asc" } }, payment_terms: { orderBy: { sort_order: "asc" } },
        },
    });
    await tx.purchaseOrder.createMany({
        data: drafts.map((draft) => ({
            id: draft.id, slug: draft.slug, supplier_id: header.supplier_id, destination_warehouse_id: header.destination_warehouse_id, source: origin.source, status: "DRAFT" as const,
            currency: header.currency, exchange_rate: header.exchange_rate, exchange_rate_date: header.exchange_rate_date, version: 1, po_date: header.po_date,
            expected_delivery_date: header.expected_delivery_date, notes: header.notes, no_additional_charges: header.no_additional_charges, vat_exempt: header.vat_exempt,
            total_amount: ZERO, total_amount_idr: ZERO, supplier_payable_amount: ZERO, supplier_payable_amount_idr: ZERO, created_by: actorEmail, updated_by: actorEmail,
        })),
    });
    if (header.charges.length > 0) {
        await tx.purchaseOrderCharge.createMany({
            data: drafts.flatMap((draft) => header.charges.map((charge) => ({
                slug: makeSlug("poc"), po_id: draft.id, label: charge.label, charge_type: charge.charge_type, percent_value: charge.percent_value, amount: charge.amount,
                amount_idr: charge.amount_idr, sort_order: charge.sort_order, category_id: charge.category_id, treatment: charge.treatment, billed_by: charge.billed_by,
            }))),
        });
    }
    if (header.payment_terms.length > 0) {
        await tx.purchaseOrderPaymentTerm.createMany({
            data: drafts.flatMap((draft) => header.payment_terms.map((term) => ({
                slug: makeSlug("pot"), po_id: draft.id, percent_of_total: term.percent_of_total, due_date: term.due_date, amount: ZERO, amount_idr: ZERO, sort_order: term.sort_order,
            }))),
        });
    }
};
