import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import type { BaHold } from "../incoming/incoming-decision-forms";

export type RowHold = ResponseQCPenyerahanLotDTO["holds"][number];
/** The check that holds the lot, as the screen names it. */
export const HOLD_CHECK = { COUNT: "Kuantitas", DECISION: "Kualitas" } as const satisfies Record<RowHold["owner"], string>;

/** A row in the detail of its Incoming. */
export function findLot(incoming: ResponseQCIncomingDTO, lotSlug: string) {
  return (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({ item, lot }))).find(({ lot }) => lot.slug === lotSlug);
}

/** What "Unggah BA" needs. The version of the lot is the owner version of its BA files. */
export const baHoldOfRow = (row: ResponseQCPenyerahanLotDTO, hold: RowHold): BaHold => ({
  owner: hold.owner, slug: hold.slug, ba_number: hold.ba_number, held_qty: hold.held_qty, uom: row.unit.name, item_name: row.item.name,
  lot_code: row.lot_code, lot_version: row.version, file_count: hold.ba_file_count,
});
