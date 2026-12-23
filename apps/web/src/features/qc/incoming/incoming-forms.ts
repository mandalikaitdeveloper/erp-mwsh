import { boxLinesQuantity, isAboveTolerance } from "@erp/shared/qc/incoming/count-calculation";
import { QC_COUNT_MAX_BOX_LINES, QC_COUNT_MAX_BOXES_PER_LINE, QCPackingLineSchema, type QCIncomingItemInputDTO, type QCPackingLineDTO, type QCReceiveConfirmationDetailsDTO, type RequestQCIncomingDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QC_ATTACHMENT_MAX_BYTES, QC_ATTACHMENT_MIME_TYPES } from "@erp/shared/qc/attachment/attachment.schema";
import { QC_ARRIVAL_MAX_FILES, QC_ARRIVAL_MAX_PACKING_LIST_FILES, QC_ARRIVAL_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { optionalText, round2, syncRows } from "../qc-form";
import { qty } from "../qc-format";

// Form lines of Terima Fisik (an arrival is created from Tracking, not here). Number inputs give null when blank.
// The forms after the receipt: incoming-count-forms.ts and incoming-decision-forms.ts.
/** `suggested`: the form filled the count ("COUNT") or the whole line ("REST"), so it may fill it again (final-decision BR29). */
export type ReceiveBox = { box_count: number | null; box_content_qty: number | null; suggested?: "COUNT" | "REST" | undefined };
/** The items that QC marked as not arrived, by PO item slug. */
export type AbsentItems = Readonly<Record<string, boolean>>;

/** The lines that can be read. A line that is not complete counts as nothing until receiveProblems names its field. */
const readBoxes = (boxes: readonly ReceiveBox[]): QCPackingLineDTO[] =>
  boxes.flatMap(({ box_count, box_content_qty }) => QCPackingLineSchema.safeParse({ box_count, box_content_qty }).data ?? []);
/** The quantity of box lines as the Packing List states them: "10 box @ 200" (final-decision BR22). */
export const receivedQuantity = (boxes: readonly ReceiveBox[]): number => boxLinesQuantity(readBoxes(boxes));

/**
 * The boxes that fit the sent quantity after an edit of one line (final-decision BR29): the full boxes of that line, and
 * the contents of one more box for the rest. A count that QC typed stays. `openQty`: the sent quantity of the item.
 */
export function suggestBoxes(
  boxes: readonly ReceiveBox[], line: number, edited: BoxFieldName, openQty: number,
): Pick<ReceiveBox, "box_count" | "suggested"> & { rest: number | null } {
  const box = boxes[line]!;
  const others = boxes.filter((other, index) => index !== line && other.suggested !== "REST");
  const open = Math.round(openQty * 100) - Math.round(receivedQuantity(others) * 100);
  const content = Math.round((box.box_content_qty ?? 0) * 100);
  const fills = edited === "box_content_qty" && (box.box_count === null || box.suggested !== undefined);
  const full = content > 0 ? Math.floor(open / content) : 0;
  const count = fills ? (full >= 1 && full <= QC_COUNT_MAX_BOXES_PER_LINE ? full : null) : box.box_count;
  const rest = count === null ? 0 : open - count * content;
  const hasRest = rest > 0 && rest < content && others.length + 1 < QC_COUNT_MAX_BOX_LINES;
  return { box_count: count, suggested: fills ? "COUNT" : undefined, rest: hasRest ? rest / 100 : null };
}

export const PACKING_LIST_REQUIRED_MESSAGE = "File Packing List wajib diunggah";

type ReceiveDocumentProblem = { field: "delivery_note_number" | "delivery_note_date" | "sj_files" | "packing_list_files"; message: string };
type ReceiveDocumentValues = { packing_list_files: readonly unknown[]; delivery_note_number: string; delivery_note_date: string; sj_files: readonly unknown[]; delivery_note_number_absent?: boolean };

/**
 * final-decision BR24: a Packing List file and the SJ number, date, and file are required. A stored file counts. With "Tidak ada
 * nomor SJ" only the Packing List stays required: the number is the internal one, and the server sets the date (BR64–BR66).
 */
export const receiveDocumentProblems = (values: ReceiveDocumentValues, incoming: Pick<ResponseQCIncomingDTO, "delivery_note_number">, stored: { packingList: boolean; sj: boolean }): ReceiveDocumentProblem[] => {
  const problems: ReceiveDocumentProblem[] = [];
  if (!stored.packingList && values.packing_list_files.length === 0) problems.push({ field: "packing_list_files", message: PACKING_LIST_REQUIRED_MESSAGE });
  if (values.delivery_note_number_absent === true) return problems;
  if (values.delivery_note_number.trim() === "") {
    problems.push({ field: "delivery_note_number", message: incoming.delivery_note_number ? `Nomor SJ sudah tersimpan (${incoming.delivery_note_number}) dan tidak bisa dikosongkan` : "Nomor SJ wajib diisi" });
  }
  if (!values.delivery_note_date) problems.push({ field: "delivery_note_date", message: "Tanggal SJ wajib diisi" });
  if (!stored.sj && values.sj_files.length === 0) problems.push({ field: "sj_files", message: "File Surat Jalan wajib diunggah" });
  return problems;
};
export const MAX_FILES_MESSAGE = "Maksimal 5 file per simpan. Tambah file lain di halaman dokumen QC.";
const TOTAL_TOO_LARGE_MESSAGE = "Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman dokumen QC.";
const SUPPORTED_MIME: readonly string[] = QC_ATTACHMENT_MIME_TYPES;

// The kind of a file in the arrival document area (the API document types).
export const ARRIVAL_DOCUMENT_KINDS = ["DELIVERY_NOTE", "PACKING_LIST"] as const;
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
  new Map((incoming.items ?? []).map((item) => [item.po_item_slug, incoming.shipment ? item.delivery_note_qty : item.allocated_qty]));

type BoxFieldName = "box_count" | "box_content_qty";
type LineField = `lines.${number}.${BoxFieldName}`;
/** `item`: the index of the item in the form. */
export type ReceiveProblem = { item: number; field: LineField | "over_receipt_reason"; message: string };

const BOX_REQUIRED: Record<BoxFieldName, string> = { box_count: "Jumlah box wajib diisi", box_content_qty: "Isi per box wajib diisi" };

/** The fields of the box lines that cannot be read. */
const boxProblems = (item: ReceiveItemLines, index: number): ReceiveProblem[] => item.lines.flatMap((box, line) =>
  (["box_count", "box_content_qty"] as const).flatMap((name): ReceiveProblem[] => {
    const message = box[name] === null ? BOX_REQUIRED[name] : QCPackingLineSchema.shape[name].safeParse(box[name]).error?.issues[0]?.message;
    return message ? [{ item: index, field: `lines.${line}.${name}`, message }] : [];
  }));

/** An item above 110% of its reference: the dialog asks the confirmation before the request (receive-quantity-difference BR3). */
export type ReceiveAboveTolerance = QCReceiveConfirmationDetailsDTO["items"][number];

/**
 * The items whose total over all box lines and batches is above 110% of the reference, in reference order. An absent item is
 * not listed.
 */
export const itemsAboveTolerance = (items: readonly ReceiveItemLines[], references: ReadonlyMap<string, number>, absent: AbsentItems): ReceiveAboveTolerance[] =>
  [...references].flatMap(([po_item_slug, reference_qty]) => {
    const item = items.find((entry) => entry.po_item_slug === po_item_slug);
    if (!item || absent[po_item_slug]) return [];
    const received_qty = receivedTotal(item);
    return isAboveTolerance(received_qty, reference_qty) ? [{ po_item_slug, reference_qty, received_qty }] : [];
  });

/**
 * UX check before the request (FF05). Every item has its boxes or the mark that it did not arrive (final-decision BR22), and
 * an item above its reference has its reason, which goes on each lot row of the item. Above 110% the dialog asks a
 * confirmation instead of an error (receive-quantity-difference BR3, `itemsAboveTolerance`).
 */
export function receiveProblems(
  items: readonly ReceiveItemLines[], references: ReadonlyMap<string, number>, absent: AbsentItems,
): ReceiveProblem[] {
  const present = items.flatMap((item, index) => (absent[item.po_item_slug] ? [] : [{ item, index }]));
  const overs = present.flatMap(({ item, index }): ReceiveProblem[] => {
    if (!references.has(item.po_item_slug) || !isOverReceived(item, references)) return [];
    return optionalText(item.over_receipt_reason) ? [] : [{ item: index, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }];
  });
  return [...present.flatMap(({ item, index }) => boxProblems(item, index)), ...overs];
}

/** What the reference of `receiveReferences` is called: the shipment quantity, or the allocation without a shipment (BR1). */
export type ReferenceBasis = "dikirim" | "dialokasikan";

/** "Kurang 100 Pcs dari jumlah dikirim". Null when the boxes add up to the reference. */
export function sjDifferenceText(receivedQty: number, referenceQty: number, unit: string | null, basis: ReferenceBasis = "dikirim"): string | null {
  const difference = round2(receivedQty - referenceQty);
  return difference === 0 ? null : `${difference < 0 ? "Kurang" : "Lebih"} ${qty(Math.abs(difference), unit)} dari jumlah ${basis}`;
}

// ─── Batch per box line (final-decision BR54–BR57, change 2026-12-21) ───────

/** One box line with its own batch (BR54) or the mark "Tidak ada batch" (BR56). Field names of the request (FF03). */
export type ReceiveLine = ReceiveBox & { supplier_batch: string; supplier_batch_absent: boolean };
/** The box lines of one item. Its over-receipt reason goes on each lot row of the item (ui.md → Alasan kelebihan terima). */
export type ReceiveItemLines = { po_item_slug: string; lines: ReceiveLine[]; over_receipt_reason: string };

export const blankReceiveLine = (): ReceiveLine => ({ box_count: null, box_content_qty: null, supplier_batch: "", supplier_batch_absent: false });
export const blankReceiveItem = (po_item_slug: string): ReceiveItemLines => ({ po_item_slug, lines: [blankReceiveLine()], over_receipt_reason: "" });

/** The lines of the current items, in their order. Another user can add or remove an item while the dialog is open; a new item gets an empty line. */
export const syncReceiveItems = (items: readonly ReceiveItemLines[], poItemSlugs: readonly string[]): readonly ReceiveItemLines[] =>
  syncRows(items, poItemSlugs, (item) => item.po_item_slug, blankReceiveItem);

/** The received quantity of an item over its lines. */
export const receivedTotal = (item: ReceiveItemLines): number => round2(receivedQuantity(item.lines));

/** True when the item needs "Alasan kelebihan terima". */
export const isOverReceived = (item: ReceiveItemLines, references: ReadonlyMap<string, number>): boolean =>
  receivedTotal(item) > (references.get(item.po_item_slug) ?? 0);

/** True while a line of an item that arrived has "Tidak ada batch" (BR57). */
export const hasAbsentBatch = (items: readonly ReceiveItemLines[], absent: AbsentItems): boolean =>
  items.some((item) => !absent[item.po_item_slug] && item.lines.some((line) => line.supplier_batch_absent));

/** True while "Tidak ada nomor SJ" or a "Tidak ada batch" line is checked: the one field "Nomor internal" shows (BR64). */
export const needsInternalNumber = (items: readonly ReceiveItemLines[], absent: AbsentItems, sjNumberAbsent: boolean): boolean =>
  sjNumberAbsent || hasAbsentBatch(items, absent);

// The changes of Terima Fisik that can start or end "Nomor internal": the date, "Tidak ada nomor SJ", an item that did not come,
// and the lines with their mark.
export const RECEIVE_SUGGESTION_FIELDS = /^(received_on|delivery_note_number_absent|absent\..+|items(\.\d+\.lines(\.\d+(\.supplier_batch_absent)?)?)?)$/;

/** The Tanggal terima of the suggestion while "Nomor internal" shows, or null: nothing to read. */
export const receiveSuggestionDate = ({ items, absent, received_on, delivery_note_number_absent = false }: {
  items: readonly ReceiveItemLines[]; absent: AbsentItems; received_on: string; delivery_note_number_absent?: boolean;
}) => (needsInternalNumber(items, absent, delivery_note_number_absent) ? { receivedOn: received_on } : null);

/**
 * The SJ fields of the receive request. "Tidak ada nomor SJ" sends only its mark: the server takes the internal number and
 * the date (BR64, BR65, AB32). Without it, the trimmed number and the date go; an empty field is not sent (BR24).
 */
export const receiveSjFields = ({ delivery_note_number, delivery_note_date, delivery_note_number_absent = false }: { delivery_note_number: string; delivery_note_date: string; delivery_note_number_absent?: boolean }):
  Pick<RequestQCIncomingDTO, "delivery_note_number" | "delivery_note_date" | "delivery_note_number_absent"> => {
  if (delivery_note_number_absent) return { delivery_note_number_absent: true };
  const number = optionalText(delivery_note_number);
  return { ...(number !== undefined && { delivery_note_number: number }), ...(delivery_note_date !== "" && { delivery_note_date }) };
};

/** The SJ date that a receipt with "Tidak ada nomor SJ" gets: a stored SJ date stays, else Tanggal terima (BR65, AC94). */
export const receiveAbsentSjDate = (storedSjDate: string | null, receivedOn: string): string => storedSjDate ?? receivedOn;

/**
 * The lines of a request from before the display state (an attempt that kept only its rows): each row gives its box lines with
 * its batch or mark. An item that the request did not name gets an empty line.
 */
export function receiveItemsOfRequest(rows: readonly Pick<QCIncomingItemInputDTO, "po_item_slug" | "supplier_batch" | "supplier_batch_absent" | "over_receipt_reason" | "packing_lines">[], poItemSlugs: readonly string[]): ReceiveItemLines[] {
  return poItemSlugs.map((slug) => {
    const own = rows.filter((row) => row.po_item_slug === slug);
    if (own.length === 0) return blankReceiveItem(slug);
    const lines = own.flatMap((row) => (row.packing_lines ?? []).map((box) =>
      ({ ...box, supplier_batch: row.supplier_batch ?? "", supplier_batch_absent: row.supplier_batch_absent === true })));
    return { po_item_slug: slug, lines, over_receipt_reason: own.find((row) => row.over_receipt_reason)?.over_receipt_reason ?? "" };
  });
}

/** The visible lines of one request row: `item` is the index of the item in the form, `lines[p]` the line of packing index p. */
export type ReceiveRowLines = { item: number; lines: number[] };
/** The stored Surat Jalan data that Terima Fisik follows ("" when none is stored, D12, AB28). */
export type StoredSj = { delivery_note_number: string; delivery_note_date: string };
/**
 * What an uncertain receive keeps beside its request, for display only (ui.md → Terima ke Gudang QC): the visible lines,
 * the absent items, the number, the map of the rows, and the stored SJ data that the form followed at the send. The request
 * never sends it.
 */
export type ReceiveAttemptDisplay = { items: ReceiveItemLines[]; absent: AbsentItems; internal_batch_number: string; rows: ReceiveRowLines[]; stored_sj?: StoredSj };

type ReceiveRequestRow = Pick<QCIncomingItemInputDTO, "po_item_slug" | "over_receipt_reason" | "supplier_batch" | "supplier_batch_absent" | "confirm_over_tolerance">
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

/** The line of the rest (BR29). It copies the batch and the mark of the line that made it. */
export const receiveRestLine = (source: ReceiveLine, rest: number): ReceiveLine =>
  ({ box_count: 1, box_content_qty: rest, suggested: "REST", supplier_batch: source.supplier_batch, supplier_batch_absent: source.supplier_batch_absent });

/**
 * The receive request: one row per item and lot, in the order of the first line of each lot (BR54). A line that cannot be
 * read sends no packing line until receiveProblems names its field. `internal_batch_number` goes only with a marked row or with
 * "Tidak ada nomor SJ" (`sjNumberAbsent`, BR57, BR64).
 * An item that did not arrive is not posted as an empty receipt (contract §7); a hidden over-receipt reason is not sent.
 * `confirmed` holds the items that the user confirmed above 110%; every lot row of such an item carries the flag
 * (receive-quantity-difference BR3).
 */
export function buildReceiveRequest(
  items: readonly ReceiveItemLines[], references: ReadonlyMap<string, number>, absent: AbsentItems, internalBatchNumber: string,
  confirmed: ReadonlySet<string> = new Set(), sjNumberAbsent = false,
): { items: ReceiveRequestRow[]; internal_batch_number?: string; rows: ReceiveRowLines[] } {
  const rows: ReceiveRowLines[] = [];
  const requestItems = items.flatMap((item, itemIndex): ReceiveRequestRow[] => {
    if (absent[item.po_item_slug]) return [];
    const reason = optionalText(item.over_receipt_reason);
    const over = reason !== undefined && isOverReceived(item, references);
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
      if (confirmed.has(item.po_item_slug)) row.confirm_over_tolerance = true;
      return row;
    });
  });
  const number = optionalText(internalBatchNumber);
  const marked = sjNumberAbsent || requestItems.some((row) => row.supplier_batch_absent);
  return { items: requestItems, ...(marked && number ? { internal_batch_number: number } : {}), rows };
}
