import { z } from "zod";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "../incoming.schema.js";

/**
 * A first result that was stored before the count by boxes or the quality decision has not all fields. A replay over the release fills them as the
 * detail shows such a count (lot-inspection BR43): no lines, and the typed reason as the note. A stored field always wins,
 * so the replay stays the first result (S11).
 */
const StoredCountSchema = z.looseObject({ reason: z.string().nullable() }).transform((count) => ({
    opened_box_count: null,
    minimum_opened_box_count: null,
    opened_box_reason: null,
    over_receipt_reason: null,
    note: count.reason,
    box_lines: [],
    // A count from before final-decision is a Release.
    outcome: "RELEASED",
    ba_number: null,
    ba_files: [],
    ...count,
}));

// A decision from before the quality release is DECIDED: that release added the HOLD, the cacat, and the samples.
const StoredDecisionSchema = z.looseObject({}).transform((decision) => ({
    result: "DECIDED",
    defects: [],
    sample_defect_qty: null,
    recommendation: null,
    deviation_reason: null,
    sample_decision_slug: null,
    ba_number: null,
    held_qty: null,
    ba_files: [],
    samples: [],
    ...decision,
}));

// 0 asks for the reason of every surplus (BR24). The next read of the detail gives the real remainder, status, and boxes.
const StoredLotSchema = z.looseObject({ counts: z.array(StoredCountSchema), decisions: z.array(StoredDecisionSchema) }).transform((lot) => ({
    surplus_remainder_qty: 0,
    quality_status: null,
    available_qty: 0,
    handed_over_qty: 0,
    total_box_count: null,
    packing_lines: [],
    ...lot,
}));

const StoredIncomingSchema = z
    .looseObject({ items: z.array(z.looseObject({ lots: z.array(StoredLotSchema) })).optional() })
    .transform((incoming) => {
        // The stock of an old lot, as in the migration 20261216094251_qc_lot_quality.
        const stock_place = incoming.coverage_rule === "DIRECT" ? "DESTINATION" : "QC_WAREHOUSE";
        const items = incoming.items?.map((item) => ({ ...item, lots: item.lots.map((lot) => ({ stock_place, ...lot })) }));
        return ResponseQCIncomingSchema.parse({ ...incoming, items });
    });

/** The stored first result of an Incoming command, also one from before the count by boxes or the quality decision. */
export const parseStoredIncoming = (result: unknown): ResponseQCIncomingDTO => StoredIncomingSchema.parse(result);
