import type { CountIncomingInput } from "../../../modules/application/qc/incoming/incoming.count.service.js";

// The request body of a count and of the replacement in a count correction. Every test that only needs a counted lot
// builds it here, so a change of the count body stays in this file and in the count tests.

type CountItem = CountIncomingInput["count_items"][number];
export type CountRow = Omit<CountItem, "lot_slug" | "expected_lot_version">;

/** A count equal to the SJ quantity of the lot. */
export const MATCHES_SJ: CountRow = { matches_sj: true };

/** A count with its own quantity, the reason of a difference, and the reason of a surplus above the PO remainder. */
export const countedAs = (actual_qty: number, reason?: string, over_receipt_reason?: string): CountRow => ({
    matches_sj: false, actual_qty, ...(reason !== undefined && { reason }), ...(over_receipt_reason !== undefined && { over_receipt_reason }),
});

export const countItem = (lot: { slug: string; version: number }, row: CountRow): CountItem => ({ lot_slug: lot.slug, expected_lot_version: lot.version, ...row });

/** A count body for the versions of the given Incoming, with a new idempotency key. */
export const countBody = (incoming: { version: number; po: { version: number } }, count_items: CountItem[]): CountIncomingInput => ({
    expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(), count_items,
});
