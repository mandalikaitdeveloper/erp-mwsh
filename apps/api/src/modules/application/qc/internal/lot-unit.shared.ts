// The effective unit of a lot (docs/modules/qc/sampling-standard/flow.md → Main flow — plan of a lot): the unit snapshot
// of its Incoming item, else the current unit name of its RM. The Incoming detail and the decision write use this one
// rule, so the plan that a reader sees and the plan that a decision checks read the same unit (BR7, BR12).

/** The unit sources of one Incoming item: its snapshot and the unit of its RM. */
export type LotUnitSource = { uom_snapshot: string | null; po_item: { rm: { unit: { name: string } | null } } };

/** The unit text of the lots of the item, or null when neither source has one (the plan reads it as not `PCS`, BR7). */
export const effectiveLotUnit = (item: LotUnitSource): string | null => item.uom_snapshot ?? item.po_item.rm.unit?.name ?? null;
