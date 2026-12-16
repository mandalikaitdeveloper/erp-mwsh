import { isAboveTolerance, toleranceLimit } from "@erp/shared/qc/incoming/count-calculation";
import type { QCIncomingItemInputDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QC_ATTACHMENT_MAX_BYTES, QC_ATTACHMENT_MIME_TYPES } from "@erp/shared/qc/attachment/attachment.schema";
import { QC_ARRIVAL_MAX_FILES, QC_ARRIVAL_MAX_PACKING_LIST_FILES, QC_ARRIVAL_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { keepRows, optionalText, round2 } from "../qc-form";
import { qty } from "../components/qc-ui";

// Form rows of Terima Fisik (an arrival is created from Tracking, not here). Number inputs give null when blank.
// The forms after the receipt: incoming-count-forms.ts and incoming-decision-forms.ts.
export type ReceiveRow = { po_item_slug: string; received_qty: number | null; supplier_batch: string; over_receipt_reason: string };

const filled = (value: number | null): value is number => value !== null && value !== 0;

export const SJ_FILE_REQUIRED_MESSAGE = "File Surat Jalan wajib diunggah";
export const MAX_FILES_MESSAGE = "Maksimal 5 file per simpan. Tambah file lain di halaman dokumen QC.";
const TOTAL_TOO_LARGE_MESSAGE = "Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman dokumen QC.";
const SUPPORTED_MIME: readonly string[] = QC_ATTACHMENT_MIME_TYPES;

// The kind of a file in the arrival document area (the API document types).
export const ARRIVAL_DOCUMENT_KINDS = ["SURAT_JALAN", "PACKING_LIST"] as const;
export type ArrivalDocumentKind = (typeof ARRIVAL_DOCUMENT_KINDS)[number];
export type ArrivalDocument = { selection: QCFileSelection; kind: ArrivalDocumentKind };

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
  if (count >= QC_ARRIVAL_MAX_FILES) return MAX_FILES_MESSAGE;
  if (area === "packing_list" && chosen.packing_list.length >= QC_ARRIVAL_MAX_PACKING_LIST_FILES) return MAX_FILES_MESSAGE;
  const bytes = [...chosen.sj, ...chosen.packing_list].reduce((sum, item) => sum + item.size, 0);
  if (bytes + file.size > QC_ARRIVAL_MAX_TOTAL_BYTES) return TOTAL_TOO_LARGE_MESSAGE;
  return null;
}

/**
 * What the received quantity of each item compares with: the quantity of its own shipment (BR26). An Incoming without a
 * shipment compares with its allocation, as the server does.
 */
export const receiveReferences = (incoming: Pick<ResponseQCIncomingDTO, "items" | "shipment">): ReadonlyMap<string, number> =>
  new Map((incoming.items ?? []).map((item) => [item.po_item_slug, incoming.shipment ? item.sj_qty : item.allocated_qty]));

const receivedTotal = (rows: readonly ReceiveRow[], poItemSlug: string): number =>
  round2(rows.filter((row) => row.po_item_slug === poItemSlug).reduce((sum, row) => sum + (row.received_qty ?? 0), 0));

/** True when the item needs "Alasan kelebihan terima". */
export const isOverReceived = (rows: readonly ReceiveRow[], poItemSlug: string, references: ReadonlyMap<string, number>): boolean =>
  receivedTotal(rows, poItemSlug) > (references.get(poItemSlug) ?? 0);

export type ReceiveProblem = { row: number; field: "received_qty" | "over_receipt_reason"; message: string };

/** UX check of BR26 before the request (FF05). The server checks the same limit again. */
export function receiveProblems(rows: readonly ReceiveRow[], references: ReadonlyMap<string, number>, units: ReadonlyMap<string, string | null>): ReceiveProblem[] {
  return [...references].flatMap(([poItemSlug, reference]): ReceiveProblem[] => {
    if (!isOverReceived(rows, poItemSlug, references)) return [];
    const filledRows = rows.flatMap((row, index) => (row.po_item_slug === poItemSlug && filled(row.received_qty) ? [index] : []));
    // The limit counts every batch of the item. The last batch shows it.
    if (isAboveTolerance(receivedTotal(rows, poItemSlug), reference)) {
      return filledRows.slice(-1).map((row) => ({ row, field: "received_qty", message: `Paling banyak ${qty(toleranceLimit(reference), units.get(poItemSlug))} (110% dari jumlah kiriman)` }));
    }
    return filledRows.filter((row) => !optionalText(rows[row]?.over_receipt_reason))
      .map((row) => ({ row, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }));
  });
}

// Receive: an item that did not arrive is not posted as an empty receipt (contract §7). The over-receipt
// reason field shows only when the item total is above its reference; a hidden value is not sent.
export const buildReceiveItems = (rows: readonly ReceiveRow[], references: ReadonlyMap<string, number>) =>
  keepRows(rows, (row) => filled(row.received_qty), (row) => {
    const item: Pick<QCIncomingItemInputDTO, "po_item_slug" | "over_receipt_reason" | "supplier_batch">
      & Required<Pick<QCIncomingItemInputDTO, "received_qty">> = { po_item_slug: row.po_item_slug, received_qty: row.received_qty ?? 0 };
    const batch = optionalText(row.supplier_batch);
    const reason = optionalText(row.over_receipt_reason);
    if (batch) item.supplier_batch = batch;
    if (reason && isOverReceived(rows, row.po_item_slug, references)) item.over_receipt_reason = reason;
    return item;
  });
