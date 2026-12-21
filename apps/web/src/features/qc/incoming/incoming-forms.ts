import { boxLinesQuantity, isAboveTolerance } from "@erp/shared/qc/incoming/count-calculation";
import { QC_COUNT_MAX_BOX_LINES, QC_COUNT_MAX_BOXES_PER_LINE, QCPackingLineSchema, type QCIncomingItemInputDTO, type QCPackingLineDTO, type QCReceiveConfirmationDetailsDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QC_ATTACHMENT_MAX_BYTES, QC_ATTACHMENT_MIME_TYPES } from "@erp/shared/qc/attachment/attachment.schema";
import { QC_ARRIVAL_MAX_FILES, QC_ARRIVAL_MAX_PACKING_LIST_FILES, QC_ARRIVAL_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { keepRows, optionalText, round2 } from "../qc-form";
import { qty } from "../qc-format";

// Form rows of Terima Fisik (an arrival is created from Tracking, not here). Number inputs give null when blank.
// The forms after the receipt: incoming-count-forms.ts and incoming-decision-forms.ts.
/** `suggested`: the form filled the count ("COUNT") or the whole line ("REST"), so it may fill it again (final-decision BR29). */
export type ReceiveBox = { box_count: number | null; box_content_qty: number | null; suggested?: "COUNT" | "REST" | undefined };
/** One batch of an item with its boxes on the Packing List. The received quantity is their total (final-decision BR22). */
export type ReceiveRow = { po_item_slug: string; boxes: ReceiveBox[]; supplier_batch: string; over_receipt_reason: string };
/** The items that QC marked as not arrived, by PO item slug. */
export type AbsentItems = Readonly<Record<string, boolean>>;

export const blankReceiveBox = (): ReceiveBox => ({ box_count: null, box_content_qty: null });
export const blankReceiveRow = (po_item_slug: string): ReceiveRow => ({ po_item_slug, boxes: [blankReceiveBox()], supplier_batch: "", over_receipt_reason: "" });

/** The rows of the current items. Another user can add or remove an item while the dialog is open; a new item gets an empty row. */
export function syncReceiveRows(rows: readonly ReceiveRow[], poItemSlugs: readonly string[]): ReceiveRow[] {
  const kept = rows.filter((row) => poItemSlugs.includes(row.po_item_slug));
  return [...kept, ...poItemSlugs.filter((slug) => !kept.some((row) => row.po_item_slug === slug)).map(blankReceiveRow)];
}

/** The lines that can be read. A line that is not complete counts as nothing until receiveProblems names its field. */
const readBoxes = (row: ReceiveRow): QCPackingLineDTO[] => row.boxes.flatMap(({ box_count, box_content_qty }) => QCPackingLineSchema.safeParse({ box_count, box_content_qty }).data ?? []);
export const receivedQuantity = (row: ReceiveRow): number => boxLinesQuantity(readBoxes(row));

/**
 * The boxes that fit the sent quantity after an edit of one line (final-decision BR29): the full boxes of that line, and
 * the contents of one more box for the rest. A count that QC typed stays. `openQty`: the sent quantity without the other batches.
 */
export function suggestBoxes(
  boxes: readonly ReceiveBox[], line: number, edited: BoxFieldName, openQty: number,
): Pick<ReceiveBox, "box_count" | "suggested"> & { rest: number | null } {
  const box = boxes[line]!;
  const others = boxes.filter((other, index) => index !== line && other.suggested !== "REST");
  const open = Math.round(openQty * 100) - Math.round(receivedQuantity({ ...blankReceiveRow(""), boxes: others }) * 100);
  const content = Math.round((box.box_content_qty ?? 0) * 100);
  const fills = edited === "box_content_qty" && (box.box_count === null || box.suggested !== undefined);
  const full = content > 0 ? Math.floor(open / content) : 0;
  const count = fills ? (full >= 1 && full <= QC_COUNT_MAX_BOXES_PER_LINE ? full : null) : box.box_count;
  const rest = count === null ? 0 : open - count * content;
  const hasRest = rest > 0 && rest < content && others.length + 1 < QC_COUNT_MAX_BOX_LINES;
  return { box_count: count, suggested: fills ? "COUNT" : undefined, rest: hasRest ? rest / 100 : null };
}

export const PACKING_LIST_REQUIRED_MESSAGE = "File Packing List wajib diunggah";

type ReceiveDocumentProblem = { field: "sj_number" | "sj_date" | "sj_files" | "packing_list_files"; message: string };
type ReceiveDocumentValues = { packing_list_files: readonly unknown[]; sj_number: string; sj_date: string; sj_files: readonly unknown[] };

// final-decision BR24: a Packing List file and the SJ number, date, and file are required. A stored file counts.
export const receiveDocumentProblems = (values: ReceiveDocumentValues, incoming: Pick<ResponseQCIncomingDTO, "sj_number">, stored: { packingList: boolean; sj: boolean }): ReceiveDocumentProblem[] => {
  const problems: ReceiveDocumentProblem[] = [];
  if (!stored.packingList && values.packing_list_files.length === 0) problems.push({ field: "packing_list_files", message: PACKING_LIST_REQUIRED_MESSAGE });
  if (values.sj_number.trim() === "") {
    problems.push({ field: "sj_number", message: incoming.sj_number ? `Nomor SJ sudah tersimpan (${incoming.sj_number}) dan tidak bisa dikosongkan` : "Nomor SJ wajib diisi" });
  }
  if (!values.sj_date) problems.push({ field: "sj_date", message: "Tanggal SJ wajib diisi" });
  if (!stored.sj && values.sj_files.length === 0) problems.push({ field: "sj_files", message: "File Surat Jalan wajib diunggah" });
  return problems;
};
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

/** The received quantity of an item over its batches. */
export const receivedTotal = (rows: readonly ReceiveRow[], poItemSlug: string): number =>
  round2(rows.filter((row) => row.po_item_slug === poItemSlug).reduce((sum, row) => sum + receivedQuantity(row), 0));

/** True when the item needs "Alasan kelebihan terima". */
export const isOverReceived = (rows: readonly ReceiveRow[], poItemSlug: string, references: ReadonlyMap<string, number>): boolean =>
  receivedTotal(rows, poItemSlug) > (references.get(poItemSlug) ?? 0);

type BoxFieldName = "box_count" | "box_content_qty";
type BoxField = `boxes.${number}.${BoxFieldName}`;
export type ReceiveProblem = { row: number; field: BoxField | "over_receipt_reason"; message: string };

const BOX_REQUIRED: Record<BoxFieldName, string> = { box_count: "Jumlah box wajib diisi", box_content_qty: "Isi per box wajib diisi" };

/** The fields of the box lines that cannot be read. */
const boxProblems = (row: ReceiveRow, index: number): ReceiveProblem[] => row.boxes.flatMap((box, line) =>
  (["box_count", "box_content_qty"] as const).flatMap((name): ReceiveProblem[] => {
    const message = box[name] === null ? BOX_REQUIRED[name] : QCPackingLineSchema.shape[name].safeParse(box[name]).error?.issues[0]?.message;
    return message ? [{ row: index, field: `boxes.${line}.${name}`, message }] : [];
  }));

/** An item above 110% of its reference: the dialog asks the confirmation before the request (receive-quantity-difference BR3). */
export type ReceiveAboveTolerance = QCReceiveConfirmationDetailsDTO["items"][number];

/** The items whose total over all batches is above 110% of the reference, in reference order. An absent item is not listed. */
export const itemsAboveTolerance = (rows: readonly ReceiveRow[], references: ReadonlyMap<string, number>, absent: AbsentItems): ReceiveAboveTolerance[] =>
  [...references].flatMap(([po_item_slug, reference_qty]) => {
    const received_qty = receivedTotal(rows, po_item_slug);
    return !absent[po_item_slug] && isAboveTolerance(received_qty, reference_qty) ? [{ po_item_slug, reference_qty, received_qty }] : [];
  });

/**
 * UX check before the request (FF05). Every item has its boxes or the mark that it did not arrive (final-decision BR22), and
 * an item above its reference has its reason on each batch. Above 110% the dialog asks a confirmation instead of an error
 * (receive-quantity-difference BR3, `itemsAboveTolerance`).
 */
export function receiveProblems(
  rows: readonly ReceiveRow[], references: ReadonlyMap<string, number>, absent: AbsentItems,
): ReceiveProblem[] {
  const present = rows.flatMap((row, index) => (absent[row.po_item_slug] ? [] : [{ row, index }]));
  const overs = [...references].flatMap(([poItemSlug]): ReceiveProblem[] => {
    if (absent[poItemSlug] || !isOverReceived(rows, poItemSlug, references)) return [];
    return present.filter(({ row }) => row.po_item_slug === poItemSlug && !optionalText(row.over_receipt_reason))
      .map(({ index }) => ({ row: index, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }));
  });
  return [...present.flatMap(({ row, index }) => boxProblems(row, index)), ...overs];
}

/** What the reference of `receiveReferences` is called: the shipment quantity, or the allocation without a shipment (BR1). */
export type ReferenceBasis = "dikirim" | "dialokasikan";

/** "Kurang 100 Pcs dari jumlah dikirim". Null when the boxes add up to the reference. */
export function sjDifferenceText(receivedQty: number, referenceQty: number, unit: string | null, basis: ReferenceBasis = "dikirim"): string | null {
  const difference = round2(receivedQty - referenceQty);
  return difference === 0 ? null : `${difference < 0 ? "Kurang" : "Lebih"} ${qty(Math.abs(difference), unit)} dari jumlah ${basis}`;
}

// Receive: an item that did not arrive is not posted as an empty receipt (contract §7). The over-receipt
// reason field shows only when the item total is above its reference; a hidden value is not sent. `confirmed` holds the
// items that the user confirmed above 110%; every batch row of such an item carries the flag (receive-quantity-difference BR3).
export const buildReceiveItems = (
  rows: readonly ReceiveRow[], references: ReadonlyMap<string, number>, absent: AbsentItems, confirmed: ReadonlySet<string> = new Set(),
) =>
  keepRows(rows, (row) => !absent[row.po_item_slug], (row) => {
    const item: Pick<QCIncomingItemInputDTO, "po_item_slug" | "over_receipt_reason" | "supplier_batch" | "confirm_over_tolerance">
      & Required<Pick<QCIncomingItemInputDTO, "received_qty" | "packing_lines">> = { po_item_slug: row.po_item_slug, received_qty: receivedQuantity(row), packing_lines: readBoxes(row) };
    const batch = optionalText(row.supplier_batch);
    const reason = optionalText(row.over_receipt_reason);
    if (batch) item.supplier_batch = batch;
    if (reason && isOverReceived(rows, row.po_item_slug, references)) item.over_receipt_reason = reason;
    if (confirmed.has(row.po_item_slug)) item.confirm_over_tolerance = true;
    return item;
  });
