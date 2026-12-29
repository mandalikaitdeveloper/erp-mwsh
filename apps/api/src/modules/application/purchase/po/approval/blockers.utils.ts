import type { PurchaseOrderStatus } from "@prisma/client";
import type { PurchaseOrderBlockerActionDTO, PurchaseOrderBlockerCauseDTO, PurchaseOrderBlockerOwnerDTO } from "@erp/shared/purchase/po/po.schema";

import type { RevisionUnit } from "./completeness.utils.js";

// Blocker derivation (README BR10, BR11; api.md → Blockers; plan N6). Pure: the caller passes the gate keys of
// `findMissingFields` and the PO status. The screen text of each code lives only in the web.

export type PurchaseOrderBlocker = {
    cause: PurchaseOrderBlockerCauseDTO;
    owners: PurchaseOrderBlockerOwnerDTO[];
    action: PurchaseOrderBlockerActionDTO;
    // The lines of a line cause; [] for a PO cause.
    item_slugs: string[];
    // PU3 (L676): the values that the cause text names; only RECOMMENDATION_IN_REVISION sets it.
    details?: { unit_label: string; work_order_ids: number[] };
};

type Rule = { cause: PurchaseOrderBlockerCauseDTO; action: PurchaseOrderBlockerActionDTO; owner: PurchaseOrderBlockerOwnerDTO };

const staff = (cause: PurchaseOrderBlockerCauseDTO, action: PurchaseOrderBlockerActionDTO): Rule => ({ cause, action, owner: "PURCHASE_STAFF" });

// One entry per gate key of api.md → Blockers. The array order is the fixed order of the answer.
const PO_KEY_RULES: ReadonlyArray<readonly [string, Rule]> = [
    ["supplier", staff("SUPPLIER_INACTIVE", "CHANGE_SUPPLIER")],
    ["items", staff("LINES_INCOMPLETE", "COMPLETE_LINES")],
];
const LINE_KEY_RULES: ReadonlyArray<readonly [string, Rule]> = [
    ["item", staff("ITEM_INACTIVE", "REPLACE_ITEM")],
    ["manual_reason", staff("WO_QTY_NOTE_MISSING", "FILL_WO_QTY_NOTE")],
];
const TAIL_KEY_RULES: ReadonlyArray<readonly [string, Rule]> = [
    ["exchange_rate", staff("EXCHANGE_RATE_INVALID", "UPDATE_RATE")],
    ["expected_delivery_date", staff("ETA_MISSING", "FILL_ETA")],
    ["payment_terms", staff("PAYMENT_TERMS_INVALID", "SET_PAYMENT_TERMS")],
];

const IN_APPROVAL: PurchaseOrderBlocker = { cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [] };
const LINE_KEY = /^items\[(.+)\]\.([a-z_]+)$/;

// The gate key of BR15 (`completeness.utils.ts`): it has no fixed rule, because its rows come per unit.
const REVISION_KEY = "recommendation_revision";

const revisionBlockerOf = (unit: RevisionUnit): PurchaseOrderBlocker => ({
    cause: "RECOMMENDATION_IN_REVISION",
    owners: ["PPIC"],
    action: "WAIT_PPIC_REVISION",
    item_slugs: [...unit.itemSlugs],
    details: { unit_label: unit.unitLabel, work_order_ids: [...unit.workOrderIds].sort((left, right) => left - right) },
});

const blockerOf = (rule: Rule, itemSlugs: string[]): PurchaseOrderBlocker => ({ cause: rule.cause, owners: [rule.owner], action: rule.action, item_slugs: itemSlugs });

/**
 * A `DRAFT` row has only submit causes, a `PENDING_APPROVAL` row has only `IN_APPROVAL`, every other status has none.
 * `charges`, `vat`, and `override_reason` match no rule, so they are never a cause (BR9).
 */
export function deriveBlockers(status: PurchaseOrderStatus, missing: readonly string[], revisionUnits: readonly RevisionUnit[] = []): PurchaseOrderBlocker[] {
    if (status === "PENDING_APPROVAL") return [{ ...IN_APPROVAL, owners: [...IN_APPROVAL.owners] }];
    if (status !== "DRAFT") return [];
    const lineSlugs = new Map<string, string[]>();
    for (const key of missing) {
        const match = LINE_KEY.exec(key);
        if (match) lineSlugs.set(match[2]!, [...(lineSlugs.get(match[2]!) ?? []), match[1]!]);
    }
    const poKeys = new Set(missing);
    return [
        ...PO_KEY_RULES.filter(([key]) => poKeys.has(key)).map(([, rule]) => blockerOf(rule, [])),
        ...LINE_KEY_RULES.filter(([key]) => lineSlugs.has(key)).map(([key, rule]) => blockerOf(rule, lineSlugs.get(key)!)),
        // BR15 (api.md → Blocker): one row per unit in revision, owner PPIC. Only when the gate reports the key, so a list count
        // (no units passed) never shows a row without its `details`.
        ...(lineSlugs.has(REVISION_KEY) ? revisionUnits.map((unit) => revisionBlockerOf(unit)) : []),
        ...TAIL_KEY_RULES.filter(([key]) => poKeys.has(key)).map(([, rule]) => blockerOf(rule, [])),
    ];
}
