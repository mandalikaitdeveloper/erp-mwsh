// Same first two tones as the Forecast group palette; PO groups are contiguous, so two alternate cleanly.
export const PURCHASE_ORDER_LINE_GROUP_TONES = ["bg-primary/5", "bg-info/10"] as const;

export type PurchaseOrderLineGroup = {
    isGroupStart: boolean;
    tone: (typeof PURCHASE_ORDER_LINE_GROUP_TONES)[number];
};

/** Keyed by line slug: whether the row opens its PO group on this page, and the group's tone. */
export function getPurchaseOrderLineGroups(
    rows: ReadonlyArray<{ po: { slug: string }; line: { slug: string } }>,
): ReadonlyMap<string, PurchaseOrderLineGroup> {
    const groups = new Map<string, PurchaseOrderLineGroup>();
    let groupIndex = -1;
    rows.forEach((row, index) => {
        const isGroupStart = rows[index - 1]?.po.slug !== row.po.slug;
        if (isGroupStart) groupIndex += 1;
        groups.set(row.line.slug, {
            isGroupStart,
            tone: PURCHASE_ORDER_LINE_GROUP_TONES[groupIndex % PURCHASE_ORDER_LINE_GROUP_TONES.length] ?? PURCHASE_ORDER_LINE_GROUP_TONES[0],
        });
    });
    return groups;
}
