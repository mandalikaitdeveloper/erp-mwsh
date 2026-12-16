import type { Prisma } from "@prisma/client";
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
