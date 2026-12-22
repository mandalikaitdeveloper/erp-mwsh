import type { CountIncomingInput } from "../../../modules/application/qc/incoming/incoming.count.service.js";

// The request body of a count and of the replacement in a count correction. Every test that only needs a counted lot
// builds it here, so a change of the count body stays in this file and in the count tests. A test about the boxes
// themselves writes its own entry with `boxEntry`.

type CountItem = CountIncomingInput["count_items"][0];
type BoxEntry = Omit<CountItem, "lot_slug" | "expected_lot_version">;
/** The quantity that the count must give. Without `actual_qty` it is Jumlah diterima of the lot. */
export type CountRow = { actual_qty?: number; outcome?: CountItem["outcome"]; over_receipt_reason?: string; confirm_over_tolerance?: boolean;
    /** The unit of the lot. The QC fixtures use KG, and only a KG lot has weights (BR16). A lot without KG sets `NO_WEIGHT`. */
    unit?: string };
/** The unit of a lot that is not weighed, for a PO of the Tracking fixtures. */
export const NO_WEIGHT = { unit: "" } as const;
type CountLot = { slug: string; version: number };

/** A count equal to Jumlah diterima of the lot. The name is from the time when a user could tick "Sesuai SJ". */
export const MATCHES_SJ: CountRow = {};

/**
 * A count with its own quantity and, when needed, the reason of a surplus above the PO remainder. `_note` only tells the
 * reader of the test why the quantity differs: the request has no typed reason of a difference (BR12).
 */
export const countedAs = (actual_qty: number, _note?: string, over_receipt_reason?: string): CountRow => ({
    actual_qty, ...(over_receipt_reason !== undefined && { over_receipt_reason }),
});

/** One opened box with the whole quantity, or no box at all for 0. A KG box has its net weight. */
const oneBox = (quantity: number, unit: string): BoxEntry => quantity === 0
    ? { box_lines: [{ box_content_qty: 1, box_count: 0, has_remainder_box: false }], opened_box_count: 0 }
    : {
        box_lines: [{ box_content_qty: quantity, box_count: 1, has_remainder_box: false }], opened_box_count: 1,
        ...(unit === "KG" && { weights: [{ line_position: 1, weight_qty: quantity, is_remainder_box: false }] }),
    };

/** A difference needs an outcome (final-decision BR4). A test that only needs a counted lot releases it. */
export const boxEntry = (lot: CountLot, entry: BoxEntry): CountItem => ({ lot_slug: lot.slug, expected_lot_version: lot.version, outcome: "RELEASED", ...entry });

/**
 * The boxes of the full-inspection lot: 1.000 in 40 boxes of 25. One box holds the whole difference, so `counted` is above 975. QC opens
 * 8 boxes in a check and all 40 in a full count. A count of 0 has no box.
 */
export const fortyBoxes = (counted: number, opened = 8): BoxEntry => counted === 0
    ? { box_lines: [{ box_content_qty: 25, box_count: 0, has_remainder_box: false }], opened_box_count: 0 }
    : {
        box_lines: [{ box_content_qty: 25, box_count: 40, has_remainder_box: false }], opened_box_count: opened,
        ...(counted !== 1000 && { findings: [{ line_position: 1, box_count: 1, content_qty: counted - 975 }] }),
    };

/** The first `opened` of `boxes` weighed boxes of 1 KG. The first box is 0,1 KG short, which is above its tolerance. */
export const weighedBoxes = (boxes: number, opened: number): BoxEntry => ({
    box_lines: [{ box_content_qty: 1, box_count: boxes, has_remainder_box: false }], opened_box_count: opened,
    weights: Array.from({ length: opened }, (_box, index) => ({ line_position: 1, weight_qty: index === 0 ? 0.9 : 1, is_remainder_box: false })),
});

/** `received_qty` is the number of a response or the decimal of a Prisma row. Only MATCHES_SJ needs it. */
export const countItem = (lot: CountLot & { received_qty?: number | { toNumber: () => number } }, { actual_qty, unit = "KG", ...rest }: CountRow): CountItem => {
    const quantity = actual_qty ?? (lot.received_qty === undefined ? undefined : Number(lot.received_qty));
    if (quantity === undefined) throw new Error("countItem: MATCHES_SJ needs received_qty of the lot");
    return boxEntry(lot, { ...oneBox(quantity, unit), ...rest });
};

/** A count body for the versions of the given Incoming, with a new idempotency key. A request counts exactly one lot. */
export const countBody = (incoming: { version: number; po: { version: number } }, count_items: [CountItem]): CountIncomingInput => ({
    expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(), count_items,
});
