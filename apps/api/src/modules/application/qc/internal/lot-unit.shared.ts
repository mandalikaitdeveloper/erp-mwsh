import type { QCClient } from "./qc.shared.js";

// The effective unit of a lot (docs/modules/qc/sampling-standard/flow.md → Main flow — plan of a lot): the unit snapshot
// of its Incoming item, else the current unit name of its RM. The Incoming detail and the decision write use this one
// rule, so the plan that a reader sees and the plan that a decision checks read the same unit (BR7, BR12).

/** The unit sources of one Incoming item: its snapshot and the unit of its RM. */
export type LotUnitSource = { uom_snapshot: string | null; po_item_rm: { rm: { unit: { name: string } | null } | null } | null };

/** The unit text of the lots of the item, or null when neither source has one (the plan reads it as not `PCS`, BR7). */
export const effectiveLotUnit = (item: LotUnitSource): string | null => item.uom_snapshot ?? item.po_item_rm?.rm?.unit?.name ?? null;

type LotUnitRow = { lot_id: string; uom_snapshot: string | null; unit_name: string | null };

/**
 * The effective unit of each given lot, by lot id: one statement for all lots (D09). The decision write reads it after
 * the lot locks, in its transaction, so a unit change that commits while the decision waits is seen (plan T15.11).
 * The RM of the item equals the RM of its PO item, the source of the detail (foreign key qc_incoming_items_po_item_fkey).
 */
export async function readLotUnits(client: QCClient, lotIds: readonly string[]): Promise<Map<string, string | null>> {
    if (lotIds.length === 0) return new Map();
    const rows = await client.$queryRaw<LotUnitRow[]>`
        SELECT l.id::text AS lot_id, i.uom_snapshot, u.name AS unit_name
        FROM qc_lots l
        JOIN qc_incoming_items i ON i.id = l.incoming_item_id
        JOIN raw_materials r ON r.id = i.rm_id
        LEFT JOIN units u ON u.id = r.unit_id
        WHERE l.id = ANY(${[...lotIds]}::uuid[])
    `;
    return new Map(rows.map((row) => [
        row.lot_id,
        effectiveLotUnit({ uom_snapshot: row.uom_snapshot, po_item_rm: { rm: { unit: row.unit_name === null ? null : { name: row.unit_name } } } }),
    ]));
}
