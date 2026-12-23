import type { Prisma } from "@prisma/client";
import { summarizeCountBoxes, surplusRemainder } from "@erp/shared/qc/incoming/count-calculation";
import type { SupplierCoverageRow } from "../../../../../lib/purchase-coverage/coverage.js";
import { dateOnly, toQcAttachment, toQty } from "../../internal/qc.shared.js";
import type { ResponseQCIncomingDTO } from "../incoming.schema.js";
import type { CurrentHoldActions } from "./incoming-hold-action.shared.js";

// The count part of an Incoming lot: what the detail loads for it and how it answers it. The decision part is in
// incoming-decision-view.shared.ts. incoming-read.shared.ts joins the two parts, so a change to one part stays in its file.

/** The baris isi of a count with their findings: what the automatic note needs. */
export const countBoxInclude = {
    orderBy: { position: "asc" },
    include: { findings: { orderBy: { position: "asc" } } },
} satisfies Prisma.QCCount$box_linesArgs;

export const countLotInclude = {
    counts: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            corrections: { select: { id: true } },
            receipt_correction: { select: { over_receipt_reason: true } },
            // The order of "Hitung 100%" (full-inspection BR5, BR13): one statement for all counts (D09).
            full_inspection: { select: { at_check: true, reason: true, created_by: true, created_at: true } },
            box_lines: countBoxInclude,
            attachments: { where: { deleted_at: null }, orderBy: [{ created_at: "asc" }, { id: "asc" }] },
        },
    },
} satisfies Prisma.QCLotInclude;

type CountLotRow = Prisma.QCLotGetPayload<{ include: typeof countLotInclude }>;
type CountRow = CountLotRow["counts"][number];
type LotResponse = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
type CountPart = Pick<LotResponse, "counts" | "surplus_remainder_qty">;
/**
 * One lot, the supplier coverage of its PO item, which holds the PO remainder of the item, and the current texts of the HOLDs. Only the
 * detail read has the texts.
 */
type CountPartSource = { lot: CountLotRow; coverage: SupplierCoverageRow | undefined; holdActions: CurrentHoldActions | undefined };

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

/**
 * The stored boxes of a count with what count-calculation.ts derives from them (BR12, BR18-BR21). Nothing derived is stored,
 * so the detail and the save always agree. A count from before the boxes has no lines, and its note is its typed reason (BR43).
 */
export function mapCountBoxes(count: Pick<CountRow, "reason" | "expected_qty" | "box_lines">): Pick<LotResponse["counts"][number], "note" | "box_lines"> {
    if (count.box_lines.length === 0) return { note: count.reason, box_lines: [] };
    const { note, lines } = summarizeCountBoxes(count.box_lines.map((line) => ({
        position: line.position,
        box_content_qty: toQty(line.box_content_qty),
        box_count: line.box_count,
        remainder_qty: line.remainder_qty && toQty(line.remainder_qty),
        findings: line.findings.map((finding) => ({
            position: finding.position,
            box_count: finding.box_count,
            content_qty: toQty(finding.content_qty),
            // T has 4 decimals, so toQty would change it.
            tolerance_qty: finding.tolerance_qty?.toNumber() ?? null,
            is_remainder_box: finding.is_remainder_box,
        })),
    })), toQty(count.expected_qty));
    return {
        note,
        box_lines: lines.map(({ findings, ...line }) => ({
            ...line,
            findings: findings.map(({ counted_content_qty: _counted, ...finding }) => finding),
        })),
    };
}

/** The count fields of one lot in the detail. */
export function mapCountPart({ lot, coverage, holdActions }: CountPartSource): CountPart {
    return {
        surplus_remainder_qty: lotSurplusRemainder(coverage, lot),
        counts: lot.counts.map((count) => ({
            slug: count.slug,
            matches_delivery_note: count.matches_delivery_note,
            expected_qty: toQty(count.expected_qty),
            previous_qty: toQty(count.previous_qty),
            actual_qty: toQty(count.actual_qty),
            delta_qty: toQty(count.delta_qty),
            reason: count.reason,
            occurred_on: dateOnly(count.occurred_on),
            created_by: count.created_by,
            created_at: count.created_at,
            reversed: count.corrections.length > 0,
            opened_box_count: count.opened_box_count,
            minimum_opened_box_count: count.minimum_opened_box_count,
            opened_box_reason: count.opened_box_reason,
            over_receipt_reason: count.receipt_correction?.over_receipt_reason ?? null,
            ...mapCountBoxes(count),
            outcome: count.outcome,
            ba_number: count.ba_number,
            ba_files: count.attachments.map((file) => toQcAttachment(file)),
            full_inspection: count.full_inspection,
            full_count: count.full_count,
            ...(holdActions && { hold_action: holdActions.get(count.id) ?? null }),
        })),
    };
}
