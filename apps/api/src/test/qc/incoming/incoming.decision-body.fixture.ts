import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";

// The request body of a quality decision. Every test that only needs a decided lot builds it here, so a change of the
// decision body stays in this file and in the decision tests.

type DecisionItem = DecideIncomingInput["decision_items"][number];
export type DecisionRow = { good: number; reject: number } & Omit<DecisionItem, "lot_slug" | "expected_lot_version" | "good_qty" | "reject_qty">;

export const decisionItem = (lot: { slug: string; version: number }, { good, reject, ...rest }: DecisionRow): DecisionItem => ({
    lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: good, reject_qty: reject, ...rest,
});

/** A decision body for the version of the given Incoming, with a new idempotency key. */
export const decisionBody = (incoming: { version: number }, decision_items: DecisionItem[]): DecideIncomingInput => ({
    expected_version: incoming.version, idempotency_key: crypto.randomUUID(), decision_items,
});
