import type { PurchaseOrderQCSummaryDTO } from "@erp/shared/purchase/po/po.schema";
import type {
  QCIncomingCountItemInputDTO,
  QCIncomingDecisionItemInputDTO,
  QCIncomingItemInputDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { QC_ATTACHMENT_MAX_BYTES, QC_ATTACHMENT_MIME_TYPES } from "@erp/shared/qc/attachment/attachment.schema";
import { QC_INCOMING_CREATE_MAX_FILES, QC_INCOMING_CREATE_MAX_PACKING_LIST_FILES, QC_INCOMING_CREATE_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import { keepRows, optionalText } from "../qc-form";

// Form rows of the Incoming dialogs. Number inputs give null when blank.
export type ArrivalRow = { po_item_slug: string; sj_qty: number | null };
export type ReceiveRow = { po_item_slug: string; received_qty: number | null; supplier_batch: string; over_receipt_reason: string };
export type CountRow = {
  lot_slug: string;
  expected_lot_version: number;
  include: boolean;
  matches_sj: boolean;
  actual_qty: number | null;
  reason: string;
  over_receipt_reason: string;
};
export type DecisionRow = {
  lot_slug: string;
  expected_lot_version: number;
  good_qty: number | null;
  reject_qty: number | null;
  reason: string;
  notes: string;
};

const filled = (value: number | null): value is number => value !== null && value !== 0;
const round2 = (value: number): number => Math.round(value * 100) / 100;

// A file chosen in the Catat Kedatangan dialog. The id is random per choice (N5): useQCMutation tells
// files apart by name, size, type, and date only, so the id makes a file chosen again a new payload.
export type ArrivalFile = { id: string; file: File };
export const selectArrivalFile = (file: File): ArrivalFile => ({ id: crypto.randomUUID(), file });

export const SJ_FILE_REQUIRED_MESSAGE = "File Surat Jalan wajib diunggah";
const MAX_FILES_MESSAGE = "Maksimal 5 file per simpan. Tambah file lain di halaman kedatangan.";
const TOTAL_TOO_LARGE_MESSAGE = "Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman kedatangan.";
const SUPPORTED_MIME: readonly string[] = QC_ATTACHMENT_MIME_TYPES;

export type ArrivalFileArea = "sj" | "packing_list";

// UX check when a file is chosen, before the request (FF05). The server checks the same limits again.
// The two areas hold 5 files together; Packing List holds 4 at most, so one place stays for the Surat Jalan.
export function validateArrivalFile(
  file: File,
  chosen: { sj: readonly File[]; packing_list: readonly File[] },
  area: ArrivalFileArea,
): string | null {
  if (!SUPPORTED_MIME.includes(file.type)) return "Tipe file harus PDF, JPG, PNG, atau WebP";
  if (file.size > QC_ATTACHMENT_MAX_BYTES) return "Ukuran file maksimal 50 MB";
  if (file.size === 0) return "File kosong";
  const count = chosen.sj.length + chosen.packing_list.length;
  if (count >= QC_INCOMING_CREATE_MAX_FILES) return MAX_FILES_MESSAGE;
  if (area === "packing_list" && chosen.packing_list.length >= QC_INCOMING_CREATE_MAX_PACKING_LIST_FILES) return MAX_FILES_MESSAGE;
  const bytes = [...chosen.sj, ...chosen.packing_list].reduce((sum, item) => sum + item.size, 0);
  if (bytes + file.size > QC_INCOMING_CREATE_MAX_TOTAL_BYTES) return TOTAL_TOO_LARGE_MESSAGE;
  return null;
}

// Qty SJ starts at the arrival room (AC7); the user can change or clear it.
export const initialArrivalRow = (item: { slug: string; open_qty: number; qc?: Pick<PurchaseOrderQCSummaryDTO, "supplier_open_qty" | "active_incoming_qty"> }): ArrivalRow => ({
  po_item_slug: item.slug,
  sj_qty: arrivalRoom(item),
});

// Create: PO items that are on the SJ. A PO item without an SJ quantity stays open on the PO.
export const buildArrivalItems = (rows: readonly ArrivalRow[]) =>
  keepRows(rows, (row) => filled(row.sj_qty), (row): Required<Pick<QCIncomingItemInputDTO, "po_item_slug" | "sj_qty">> => ({
    po_item_slug: row.po_item_slug,
    sj_qty: row.sj_qty ?? 0,
  }));

// Receive: an item that did not arrive is not posted as an empty receipt (contract §7). The over-receipt
// reason field shows only when the item total is above its allocation; a hidden value is not sent.
export const buildReceiveItems = (rows: readonly ReceiveRow[], allocated: ReadonlyMap<string, number>) => {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.po_item_slug, (totals.get(row.po_item_slug) ?? 0) + (row.received_qty ?? 0));
  const over = (slug: string) => (totals.get(slug) ?? 0) > (allocated.get(slug) ?? 0);
  return keepRows(rows, (row) => filled(row.received_qty), (row) => {
    const item: Pick<QCIncomingItemInputDTO, "po_item_slug" | "over_receipt_reason" | "supplier_batch">
      & Required<Pick<QCIncomingItemInputDTO, "received_qty">> = { po_item_slug: row.po_item_slug, received_qty: row.received_qty ?? 0 };
    const batch = optionalText(row.supplier_batch);
    const reason = optionalText(row.over_receipt_reason);
    if (batch) item.supplier_batch = batch;
    if (reason && over(row.po_item_slug)) item.over_receipt_reason = reason;
    return item;
  });
};

// "Sesuai SJ" uses the SJ quantity of the Incoming item. The SJ gives no split per lot, so the API
// accepts matches_sj only for an item with one lot; several lots need an actual quantity per lot.
export const canMatchSJ = (item: { lots: readonly unknown[] }): boolean => item.lots.length === 1;

// Count: "sesuai SJ" records actual = SJ, so the request carries no actual quantity or reason. The
// over-receipt reason shows only when the actual quantity is above the accepted quantity of the lot.
export const buildCountItems = (rows: readonly CountRow[], accepted: ReadonlyMap<string, number>) =>
  keepRows(rows, (row) => row.include, (row): QCIncomingCountItemInputDTO => {
    const item: QCIncomingCountItemInputDTO = { lot_slug: row.lot_slug, expected_lot_version: row.expected_lot_version, matches_sj: row.matches_sj };
    if (row.matches_sj) return item;
    if (row.actual_qty !== null) item.actual_qty = row.actual_qty;
    const reason = optionalText(row.reason);
    const overReason = optionalText(row.over_receipt_reason);
    if (reason) item.reason = reason;
    if (overReason && (row.actual_qty ?? 0) > (accepted.get(row.lot_slug) ?? 0)) item.over_receipt_reason = overReason;
    return item;
  });

// Decision: GOOD and REJECT from the HOLD balance; the rest stays HOLD.
export const buildDecisionItems = (rows: readonly DecisionRow[]) =>
  keepRows(rows, (row) => filled(row.good_qty) || filled(row.reject_qty), (row): QCIncomingDecisionItemInputDTO => {
    const item: QCIncomingDecisionItemInputDTO = {
      lot_slug: row.lot_slug,
      expected_lot_version: row.expected_lot_version,
      good_qty: row.good_qty ?? 0,
      reject_qty: row.reject_qty ?? 0,
    };
    const reason = optionalText(row.reason);
    const notes = optionalText(row.notes);
    // The reject reason field shows only with a REJECT quantity.
    if (reason && item.reject_qty > 0) item.reason = reason;
    if (notes) item.notes = notes;
    return item;
  });

export const holdAfterDecision = (hold: number, good: number | null, reject: number | null): number =>
  round2(hold - (good ?? 0) - (reject ?? 0));

// Supplier remainder that a new arrival can still take: open supplier quantity minus active arrivals.
// The API rechecks the same rule under lock; this value only guides the form.
export const arrivalRoom = (item: { open_qty: number; qc?: Pick<PurchaseOrderQCSummaryDTO, "supplier_open_qty" | "active_incoming_qty"> }): number =>
  Math.max(round2((item.qc?.supplier_open_qty ?? item.open_qty) - (item.qc?.active_incoming_qty ?? 0)), 0);
