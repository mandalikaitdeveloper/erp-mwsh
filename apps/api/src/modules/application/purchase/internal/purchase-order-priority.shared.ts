import type { RMWorkOrderPriority } from "@prisma/client";
import type { PurchaseOrderPrioritySummaryDTO } from "@erp/shared/purchase/po/po.schema";

// Line Priority (README BR4, BR19; data.md → Line Priority). A read, never a stored fact of a WO line. Pure.

export type LinePriorityInput = {
    // Null on a manual line without a Priority; the manual lines of today stay null.
    manual_priority: RMWorkOrderPriority | null;
    // The allocation snapshots of the line; null on a legacy allocation without a snapshot.
    allocations: ReadonlyArray<{ work_order_priority: RMWorkOrderPriority | null }>;
};

/**
 * 1. A line with an allocation reads the allocation snapshot: PRIORITY when one allocation is PRIORITY, else NON_PRIORITY
 *    (a legacy allocation without a snapshot counts NON_PRIORITY). `manual_priority` is never read on such a line.
 * 2. A line without an allocation reads `manual_priority`, or NON_PRIORITY when it is null.
 */
export function linePriority(line: LinePriorityInput): RMWorkOrderPriority {
    if (line.allocations.length > 0) {
        return line.allocations.some((allocation) => allocation.work_order_priority === "PRIORITY") ? "PRIORITY" : "NON_PRIORITY";
    }
    return line.manual_priority ?? "NON_PRIORITY";
}

/** `PRIORITY` or `NON_PRIORITY` when every line agrees, `MIXED` when both occur, `null` with 0 lines (BR4). */
export function prioritySummary(priorities: readonly RMWorkOrderPriority[]): PurchaseOrderPrioritySummaryDTO | null {
    if (priorities.length === 0) return null;
    const hasPriority = priorities.includes("PRIORITY");
    const hasNon = priorities.includes("NON_PRIORITY");
    if (hasPriority && hasNon) return "MIXED";
    return hasPriority ? "PRIORITY" : "NON_PRIORITY";
}
