import type { Prisma } from "@prisma/client";
import { surplusRemainder } from "@erp/shared/qc/incoming/count-calculation";
import type { SupplierCoverageRow } from "../../../purchase/internal/purchase.coverage.shared.js";
import { dateOnly, toQty } from "../../internal/qc.shared.js";
import type { ResponseQCIncomingDTO } from "../incoming.schema.js";

// The count part of an Incoming lot: what the detail loads for it and how it answers it. The decision part is in
// incoming-decision-view.shared.ts. incoming-read.shared.ts joins the two parts, so a change to one part stays in its file.

export const countLotInclude = {
    counts: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { corrections: { select: { id: true } } } },
} satisfies Prisma.QCLotInclude;

type CountLotRow = Prisma.QCLotGetPayload<{ include: typeof countLotInclude }>;
type CountPart = Pick<NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number], "counts">;
/** One lot and the supplier coverage of its PO item, which holds the PO remainder of the item. */
type CountPartSource = { lot: CountLotRow; coverage: SupplierCoverageRow | undefined };

/**
 * PO remainder that a surplus of the lot can use without a typed reason (lot-inspection BR23, BR24). The count and the
 * detail use this one rule. The difference of the lot's present count is already in the coverage, so it comes out again.
 */
export const lotSurplusRemainder = (
    coverage: SupplierCoverageRow | undefined,
    lot: { accepted_qty: Prisma.Decimal; received_qty: Prisma.Decimal },
): number => !coverage ? 0 : surplusRemainder({
    net_ordered_qty: toQty(coverage.effective_ordered_qty),
    received_qty: toQty(coverage.supplier_received_qty),
    settled_missing_qty: toQty(coverage.legacy_missing_qty),
    waiting_incoming_qty: toQty(coverage.active_incoming_qty),
    uncounted_received_qty: toQty(coverage.uncounted_received_qty),
    own_difference_qty: toQty(lot.accepted_qty.minus(lot.received_qty)),
});

/** The count fields of one lot in the detail. */
export function mapCountPart({ lot }: CountPartSource): CountPart {
    return {
        counts: lot.counts.map((count) => ({
            slug: count.slug,
            matches_sj: count.matches_sj,
            expected_qty: toQty(count.expected_qty),
            previous_qty: toQty(count.previous_qty),
            actual_qty: toQty(count.actual_qty),
            delta_qty: toQty(count.delta_qty),
            reason: count.reason,
            occurred_on: dateOnly(count.occurred_on),
            created_by: count.created_by,
            created_at: count.created_at,
            reversed: count.corrections.length > 0,
        })),
    };
}
