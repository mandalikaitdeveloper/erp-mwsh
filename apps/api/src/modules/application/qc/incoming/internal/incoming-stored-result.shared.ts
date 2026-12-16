import { z } from "zod";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "../incoming.schema.js";

/**
 * A first result that was stored before the count by boxes has no box fields. A replay over the release fills them as the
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
    ...count,
}));

// 0 asks for the reason of every surplus (BR24). The next read of the detail gives the real remainder.
const StoredLotSchema = z.looseObject({ counts: z.array(StoredCountSchema) }).transform((lot) => ({ surplus_remainder_qty: 0, ...lot }));

const StoredIncomingSchema = z
    .looseObject({ items: z.array(z.looseObject({ lots: z.array(StoredLotSchema) })).optional() })
    .transform((incoming) => ResponseQCIncomingSchema.parse(incoming));

/** The stored first result of an Incoming command, also one from before the count by boxes. */
export const parseStoredIncoming = (result: unknown): ResponseQCIncomingDTO => StoredIncomingSchema.parse(result);
