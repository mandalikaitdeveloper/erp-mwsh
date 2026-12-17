import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import type { BaHold } from "../incoming/incoming-decision-forms";

/** A row in the detail of its Incoming. */
export function findLot(incoming: ResponseQCIncomingDTO, lotSlug: string) {
  return (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({ item, lot }))).find(({ lot }) => lot.slug === lotSlug);
}

/** The HOLD of a row in the detail of its Incoming. */
export function findHold(incoming: ResponseQCIncomingDTO, lotSlug: string, decisionSlug: string) {
  const found = findLot(incoming, lotSlug);
  const hold = found?.lot.decisions.find(({ slug }) => slug === decisionSlug);
  return found && hold ? { ...found, hold } : undefined;
}

/** What "Unggah BA" needs. The version of the lot is the owner version of its BA files. */
export const baHoldOfRow = (row: ResponseQCPenyerahanLotDTO): BaHold | null => row.hold && {
  owner: "DECISION", slug: row.hold.decision_slug, ba_number: row.hold.ba_number, held_qty: row.hold.held_qty, uom: row.rm.uom, item_name: row.rm.name,
  lot_code: row.lot_code, lot_version: row.version, file_count: row.hold.ba_file_count,
};
