import type { ItemType, QCDestinationKind } from "@prisma/client";
import { destinationMismatch } from "../../internal/qc.shared.js";

// The destination select of the arrival dialogs is read by PO Tracking through the E4 edge (S1, ADR 0030):
// tracking opens the arrival incoming and its destination options through `qc/incoming/internal/` only.
export { listDestinationWarehouseOptions } from "../../internal/destination-warehouse.shared.js";

/**
 * The destination rule of #995 on the item type (BR13, design → Revision R2). The stock kind of the destination follows the item: an FG item
 * goes to an FG destination and an RM item to an RM destination. A Kertas Tester lot is its own FG item, never an RM with a paired FG.
 */
export const destinationKindOfItem = (itemType: ItemType): QCDestinationKind => (itemType === "FG" ? "FG" : "RM");

/** 400 QC_DESTINATION_MISMATCH when the destination kind is not the one of the item type, or the destination has no kind. */
export function assertDestinationFitsItem(itemType: ItemType, destinationKind: QCDestinationKind | null): void {
    const expected = destinationKindOfItem(itemType);
    if (destinationKind === expected) return;
    throw destinationMismatch(`Gudang tujuan harus gudang ${expected} untuk item ${itemType}`);
}
