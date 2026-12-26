import type { Prisma } from "@prisma/client";
import type { RecommendationApproveGroupingDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import type { RM_WORK_ORDER_PRIORITY } from "@erp/shared/enums";

type RMWorkOrderPriorityDTO = (typeof RM_WORK_ORDER_PRIORITY)[number];

/**
 * The grouping plan of the approve and its preview (docs/modules/forecast/recommendation-approval/flow.md → Approve
 * algorithm, steps 4 and 5; BR9, BR10, BR11). It is a pure function of the lines: no database, no unit, no group.
 * The preview counts the Draft POs with it, and the approve (T36) builds its Draft PO slots with the same code.
 */
export const MAX_LINES_PER_DRAFT_PO = 100;

/** One Draft PO line: the remainder of one WO (step 4), with the preferred supplier link of its item. */
export type PlanLine = {
    workOrderId: number;
    itemId: string;
    sku: string;
    name: string;
    supplierId: number;
    /** The currency of the `item_suppliers` link of the item and the supplier. One Draft PO has one currency. */
    currency: string;
    priority: RMWorkOrderPriorityDTO;
    /** The line quantity in the item unit: WO quantity − Σ(allocated − cancelled). Always above 0. */
    quantity: Prisma.Decimal;
    minBuy: Prisma.Decimal | null;
    /** The month and year of the WO. The Draft PO date rule (T36) reads them; the grouping ignores them (BR9). */
    month: number;
    year: number;
};

/** One Draft PO to create. `priority` is set only for Separate (BR9). */
export type DraftPoSlot = {
    supplierId: number;
    currency: string;
    priority: RMWorkOrderPriorityDTO | null;
    lines: PlanLine[];
};

const keyOf = (line: PlanLine, grouping: RecommendationApproveGroupingDTO): string =>
    `${line.supplierId}|${line.currency}${grouping === "SEPARATE" ? `|${line.priority}` : ""}`;

/** Item order, then WO id order: the order that decides which WO takes the first slot (BR11). */
const compareLines = (left: PlanLine, right: PlanLine): number =>
    left.sku.localeCompare(right.sku) || left.itemId.localeCompare(right.itemId) || left.workOrderId - right.workOrderId;

/**
 * The Draft PO slots of the lines. The key is the supplier and the currency; Separate adds the Priority of the WO. Inside a
 * key a slot holds one item once and at most 100 lines (BR9, BR11). A line takes the first slot of its key that has no
 * line of its item and has room; when none fits, it opens the next slot. The second WO of one item therefore goes to
 * another Draft PO of the same key. The slots come back in the order of the first line of their key, then in slot order.
 */
export const planDraftPos = (lines: readonly PlanLine[], grouping: RecommendationApproveGroupingDTO): DraftPoSlot[] => {
    const byKey = new Map<string, { slots: DraftPoSlot[]; items: Array<Set<string>> }>();
    for (const line of [...lines].sort(compareLines)) {
        const key = keyOf(line, grouping);
        const group = byKey.get(key) ?? { slots: [], items: [] };
        byKey.set(key, group);
        let index = group.slots.findIndex((slot, position) => slot.lines.length < MAX_LINES_PER_DRAFT_PO && !group.items[position]!.has(line.itemId));
        if (index < 0) {
            group.slots.push({ supplierId: line.supplierId, currency: line.currency, priority: grouping === "SEPARATE" ? line.priority : null, lines: [] });
            group.items.push(new Set());
            index = group.slots.length - 1;
        }
        group.slots[index]!.lines.push(line);
        group.items[index]!.add(line.itemId);
    }
    return [...byKey.values()].flatMap((group) => group.slots);
};

/** The Draft PO count of both groupings: the preview shows both, and the screen asks only when they differ (BR9). */
export const countDraftPos = (lines: readonly PlanLine[]): { merge: number; separate: number } => ({
    merge: planDraftPos(lines, "MERGE").length,
    separate: planDraftPos(lines, "SEPARATE").length,
});

export type MinBuyNote = { item_id: string; sku: string; name: string; quantity: number; min_buy: number };

/** Information only (BR10): a line whose quantity is under the `min_buy` of its link. The approve never changes the quantity. */
export const minBuyNotesOf = (lines: readonly PlanLine[]): MinBuyNote[] =>
    [...lines].sort(compareLines).flatMap((line) => (line.minBuy !== null && line.quantity.lt(line.minBuy)
        ? [{ item_id: line.itemId, sku: line.sku, name: line.name, quantity: line.quantity.toNumber(), min_buy: line.minBuy.toNumber() }]
        : []));
