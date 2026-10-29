type ReasonInput = {
    orderedQty: string;
    allocations: readonly { allocated_qty: string }[];
    /** `item_extras[<item slug>].wo_open_qty` of the loaded PO; null for a new line or an old response. */
    woOpenQty: number | null | undefined;
};

/**
 * Which reason field a PO line shows (BR6). `wo`: a Work Order line whose quantity differs from the open WO quantity,
 * whether it takes more or less. `manual`: today's rule, a reason for quantity the Work Orders do not cover.
 * UX hint only: the completeness gate decides at submit and approve.
 */
export function lineReasonKind({ orderedQty, allocations, woOpenQty }: ReasonInput): "wo" | "manual" | null {
    const ordered = Number(orderedQty);
    if (orderedQty.trim() === "" || !Number.isFinite(ordered)) return null;
    if (allocations.length > 0 && woOpenQty != null) return ordered === woOpenQty ? null : "wo";
    const allocated = allocations.reduce((total, allocation) => total + Number(allocation.allocated_qty), 0);
    return ordered - allocated > 0 ? "manual" : null;
}
