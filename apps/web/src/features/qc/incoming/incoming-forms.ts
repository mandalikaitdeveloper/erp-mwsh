import { boxLinesQuantity, isAboveTolerance, toleranceLimit } from "@erp/shared/qc/incoming/count-calculation";
import { QC_COUNT_MAX_BOX_LINES, QC_COUNT_MAX_BOXES_PER_LINE, QCPackingLineSchema, type QCIncomingItemInputDTO, type QCPackingLineDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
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

/**
 * UX check before the request (FF05). Every item has its boxes or the mark that it did not arrive (final-decision BR22), and
 * its total stays in the limit of its shipment (BR26). The server checks the limit again.
 */
export function receiveProblems(
  rows: readonly ReceiveRow[], references: ReadonlyMap<string, number>, units: ReadonlyMap<string, string | null>, absent: AbsentItems,
): ReceiveProblem[] {
  const present = rows.flatMap((row, index) => (absent[row.po_item_slug] ? [] : [{ row, index }]));
  const overs = [...references].flatMap(([poItemSlug, reference]): ReceiveProblem[] => {
    if (absent[poItemSlug] || !isOverReceived(rows, poItemSlug, references)) return [];
    const batches = present.filter(({ row }) => row.po_item_slug === poItemSlug);
    // The limit counts every batch of the item. The last box line shows it.
    if (isAboveTolerance(receivedTotal(rows, poItemSlug), reference)) {
      return batches.slice(-1).map(({ row, index }) => ({
        row: index, field: `boxes.${row.boxes.length - 1}.box_count`, message: `Paling banyak ${qty(toleranceLimit(reference), units.get(poItemSlug))} (110% dari jumlah kiriman)`,
      }));
    }
    return batches.filter(({ row }) => !optionalText(row.over_receipt_reason))
      .map(({ index }) => ({ row: index, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }));
  });
  return [...present.flatMap(({ row, index }) => boxProblems(row, index)), ...overs];
}

/** "Kurang 100 Pcs dari jumlah dikirim". Null when the boxes add up to the quantity of the shipment. */
export function sjDifferenceText(receivedQty: number, sjQty: number, unit: string | null): string | null {
  const difference = round2(receivedQty - sjQty);
  return difference === 0 ? null : `${difference < 0 ? "Kurang" : "Lebih"} ${qty(Math.abs(difference), unit)} dari jumlah dikirim`;
}

// ─── Batch per box line (final-decision BR54–BR57, change 2026-12-21) ───────
// The ReceiveRow helpers above stay until the Terima Fisik dialog moves to these lines (plan N7).

/** One box line with its own batch (BR54) or the mark "Tidak ada batch" (BR56). Field names of the request (FF03). */
export type ReceiveLine = ReceiveBox & { supplier_batch: string; supplier_batch_absent: boolean };
/** The box lines of one item. Its over-receipt reason goes on each lot row of the item (ui.md → Alasan kelebihan terima). */
export type ReceiveItemLines = { po_item_slug: string; lines: ReceiveLine[]; over_receipt_reason: string };
/** The visible lines of one request row: `item` is the index of the item in the form, `lines[p]` the line of packing index p. */
export type ReceiveRowLines = { item: number; lines: number[] };
/**
 * What an uncertain receive keeps beside its request, for display only (ui.md → Terima ke Gudang QC): the visible lines,
 * the absent items, the number, and the map of the rows. The request never sends it.
 */
export type ReceiveAttemptDisplay = { items: ReceiveItemLines[]; absent: AbsentItems; internal_batch_number: string; rows: ReceiveRowLines[] };

type ReceiveRequestRow = Pick<QCIncomingItemInputDTO, "po_item_slug" | "over_receipt_reason" | "supplier_batch" | "supplier_batch_absent">
  & Required<Pick<QCIncomingItemInputDTO, "received_qty" | "packing_lines">>;

// A receipt has at most 100 lots: the request takes at most 100 rows (`RequestQCIncomingSchema` → items, AC88).
const RECEIVE_MAX_LOTS = 100;
export const RECEIVE_MAX_LOTS_MESSAGE = "Maksimal 100 lot per Terima Fisik";

/** The lot of a line: its trimmed batch, no batch, or the internal batch number. The shared request uses the same kinds. */
const lotKeyOf = (line: ReceiveLine): string => {
  if (line.supplier_batch_absent) return "INTERNAL";
  const batch = optionalText(line.supplier_batch);
  return batch === undefined ? "NONE" : `BATCH:${batch}`;
};

/** The lines of each lot of an item, by line index, in the order of the first line of each lot. */
const lotsOf = (item: ReceiveItemLines): number[][] => {
  const lots = new Map<string, number[]>();
  item.lines.forEach((line, index) => {
    const key = lotKeyOf(line);
    lots.set(key, [...(lots.get(key) ?? []), index]);
  });
  return [...lots.values()];
};

/** The number of lots of an item: one per batch, one for the lines without a batch, one for the internal number. */
export const receiveItemLotCount = (item: ReceiveItemLines): number => lotsOf(item).length;

/** "Maksimal 100 lot per Terima Fisik" when the items that arrived have more lots than one request takes (AC88). */
export const receiveLotLimitMessage = (items: readonly ReceiveItemLines[], absent: AbsentItems): string | null =>
  items.filter((item) => !absent[item.po_item_slug]).reduce((sum, item) => sum + receiveItemLotCount(item), 0) > RECEIVE_MAX_LOTS ? RECEIVE_MAX_LOTS_MESSAGE : null;

const itemReceivedQuantity = (item: ReceiveItemLines): number => receivedQuantity({ ...blankReceiveRow(item.po_item_slug), boxes: item.lines });

/** The line of the rest (BR29). It copies the batch and the mark of the line that made it. */
export const receiveRestLine = (source: ReceiveLine, rest: number): ReceiveLine =>
  ({ box_count: 1, box_content_qty: rest, suggested: "REST", supplier_batch: source.supplier_batch, supplier_batch_absent: source.supplier_batch_absent });

/**
 * The receive request: one row per item and lot, in the order of the first line of each lot (BR54). A line that cannot be
 * read sends no packing line until receiveProblems names its field. `internal_batch_number` goes only with a marked row (BR57).
 */
export function buildReceiveRequest(
  items: readonly ReceiveItemLines[], references: ReadonlyMap<string, number>, absent: AbsentItems, internalBatchNumber: string,
): { items: ReceiveRequestRow[]; internal_batch_number?: string; rows: ReceiveRowLines[] } {
  const rows: ReceiveRowLines[] = [];
  const requestItems = items.flatMap((item, itemIndex): ReceiveRequestRow[] => {
    if (absent[item.po_item_slug]) return [];
    const reason = optionalText(item.over_receipt_reason);
    const over = reason !== undefined && itemReceivedQuantity(item) > (references.get(item.po_item_slug) ?? 0);
    return lotsOf(item).map((lineIndexes) => {
      const packed = lineIndexes.flatMap((index) => {
        const { box_count, box_content_qty } = item.lines[index]!;
        const parsed = QCPackingLineSchema.safeParse({ box_count, box_content_qty }).data;
        return parsed ? [{ index, parsed }] : [];
      });
      const packing_lines = packed.map(({ parsed }) => parsed);
      rows.push({ item: itemIndex, lines: packed.map(({ index }) => index) });
      const row: ReceiveRequestRow = { po_item_slug: item.po_item_slug, received_qty: boxLinesQuantity(packing_lines), packing_lines };
      // Every line of a lot has the same mark and trimmed batch.
      const first = item.lines[lineIndexes[0]!]!;
      const batch = optionalText(first.supplier_batch);
      if (first.supplier_batch_absent) row.supplier_batch_absent = true;
      else if (batch) row.supplier_batch = batch;
      if (over) row.over_receipt_reason = reason;
      return row;
    });
  });
  const number = optionalText(internalBatchNumber);
  const marked = requestItems.some((row) => row.supplier_batch_absent);
  return { items: requestItems, ...(marked && number ? { internal_batch_number: number } : {}), rows };
}

// Receive: an item that did not arrive is not posted as an empty receipt (contract §7). The over-receipt
// reason field shows only when the item total is above its reference; a hidden value is not sent.
export const buildReceiveItems = (rows: readonly ReceiveRow[], references: ReadonlyMap<string, number>, absent: AbsentItems) =>
  keepRows(rows, (row) => !absent[row.po_item_slug], (row) => {
    const item: Pick<QCIncomingItemInputDTO, "po_item_slug" | "over_receipt_reason" | "supplier_batch">
      & Required<Pick<QCIncomingItemInputDTO, "received_qty" | "packing_lines">> = { po_item_slug: row.po_item_slug, received_qty: receivedQuantity(row), packing_lines: readBoxes(row) };
    const batch = optionalText(row.supplier_batch);
    const reason = optionalText(row.over_receipt_reason);
    if (batch) item.supplier_batch = batch;
    if (reason && isOverReceived(rows, row.po_item_slug, references)) item.over_receipt_reason = reason;
    return item;
  });
