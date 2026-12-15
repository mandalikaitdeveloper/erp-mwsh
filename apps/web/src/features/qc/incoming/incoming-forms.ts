import type {
  QCIncomingCountItemInputDTO,
  QCIncomingDecisionItemInputDTO,
  QCIncomingItemInputDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import type { FieldPath } from "react-hook-form";
import { QC_ATTACHMENT_MAX_BYTES, QC_ATTACHMENT_MIME_TYPES } from "@erp/shared/qc/attachment/attachment.schema";
import { QC_ARRIVAL_MAX_FILES, QC_ARRIVAL_MAX_PACKING_LIST_FILES, QC_ARRIVAL_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import { quantityInItemUnit } from "@erp/shared/lib/unit-ratio";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import type { QCItemFields } from "@/features/qc/components/qc-item-display";
import { keepRows, optionalText } from "../qc-form";

// Form rows of the Incoming dialogs (an arrival is created from Tracking, not here). Number inputs give null when blank.
export type ReceiveRow = { po_item_slug: string; received_qty: number | null; supplier_batch: string; over_receipt_reason: string };
export type CountRow = {
  lot_slug: string;
  expected_lot_version: number;
  choice: "sj" | "received" | "difference" | null;
  short_qty: number;
  over_qty: number;
  reason: string;
  over_receipt_reason: string;
};
export type CountCorrectionRow = CountRow & { correction_reason: string };
export type DecisionRow = {
  sampling_plan_key?: string;
  // "Ubah standar" (sampling-standard-simplify ui.md): the lot's own version; null or absent follows the dialog choice.
  standard?: string | null;
  standard_reason?: string;
  lot_slug: string;
  expected_lot_version: number;
  include: boolean;
  good_touched: boolean;
  good_qty: number | null;
  reject_qty: number | null;
  reason: string;
  notes: string;
};
// "Keputusan Kualitas": the lot rows, and the dialog version choice ("" = the default) with its reason.
export type DecisionValues = { rows: DecisionRow[]; standard: string; standard_reason: string };

export const isCountableLot = (lot: {
  slug: string;
  counted_at: Date | null;
  corrections: readonly { kind: string; source_event_slug: string }[];
}): boolean =>
  lot.counted_at === null && !lot.corrections.some((correction) =>
    correction.kind === "RECEIVE" && correction.source_event_slug === lot.slug,
  );

const filled = (value: number | null): value is number => value !== null && value !== 0;
const round2 = (value: number): number => Math.round(value * 100) / 100;

// BR15 on the screen (AC16): an FG item takes whole numbers in the item unit, at any destination; the line quantity
// times the frozen factor must be whole. UX only: the API answers 422 QC_ITEM_UNIT_QTY_INVALID. An RM item, a blank
// value, and a row without item fields pass.
export function itemQtyIssue(row: QCItemFields, quantity: number | null | undefined): string | null {
  if (row.item?.type !== "FG" || quantity === null || quantity === undefined || !row.item_unit_ratio) return null;
  try {
    const exact = quantityInItemUnit(quantity, row.item_unit_ratio);
    return exact.n % exact.d === 0n ? null : `Jumlah harus bilangan bulat dalam ${row.item_unit?.name ?? "satuan item"}`;
  } catch {
    return null;
  }
}

// AC16: the GOOD and REJECT fields of every chosen decision row whose FG item quantity is not whole in the item unit.
export const decisionWholeIssues = (rows: readonly DecisionRow[], itemOf: (lotSlug: string) => QCItemFields | undefined) =>
  rows.flatMap((row, index) => {
    if (!row.include) return [];
    return (["good_qty", "reject_qty"] as const).flatMap((field) => {
      const message = itemQtyIssue(itemOf(row.lot_slug) ?? {}, row[field]);
      return message ? [{ name: `rows.${index}.${field}` as const, message }] : [];
    });
  });

// The step of a quantity input: 1 for an FG item whose line unit is the item unit, else 0.01 (the API rounds to 2 decimals).
export const itemQtyStep = (row: QCItemFields): "1" | "0.01" =>
  row.item?.type === "FG" && row.unit && row.item_unit && row.unit.id === row.item_unit.id ? "1" : "0.01";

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

export const countReference = (
  item: { lots: readonly unknown[]; sj_qty: number },
  lot: { received_qty: number },
): number => canMatchSJ(item) ? item.sj_qty : lot.received_qty;

// BR3: The form sends matches_sj=false with actual=expected only for multi-lot "Sesuai Diterima", using received quantity as reference.
// Direct API or legacy rows with actual equal to SJ also receive this accepted general no-difference label.
export const countResultLabel = (count: {
  matches_sj: boolean;
  actual_qty: number;
  expected_qty: number;
}): "sesuai SJ" | "sesuai diterima" | "selisih" => {
  if (count.matches_sj) return "sesuai SJ";
  return count.actual_qty === count.expected_qty ? "sesuai diterima" : "selisih";
};

export type CountFormIssue = { row: number | null; field: "root" | "choice" | "short_qty" | "over_qty" | "reason"; message: string };

export function validateCountRows(rows: readonly CountRow[], references: ReadonlyMap<string, number>): CountFormIssue[] {
  const issues: CountFormIssue[] = [];
  if (!rows.some((row) => row.choice !== null)) {
    issues.push({ row: null, field: "root", message: "Pilih Sesuai atau Ada Selisih pada minimal satu lot" });
  }
  rows.forEach((row, index) => {
    if (row.choice !== "difference") return;
    const reference = references.get(row.lot_slug) ?? 0;
    const hasNegative = row.short_qty < 0 || row.over_qty < 0;
    if (row.short_qty < 0) {
      issues.push({ row: index, field: "short_qty", message: "Jumlah tidak boleh negatif" });
    }
    if (row.over_qty < 0) {
      issues.push({ row: index, field: "over_qty", message: "Jumlah tidak boleh negatif" });
    }
    if (!hasNegative) {
      if (row.short_qty > 0 && row.over_qty > 0) {
        issues.push({ row: index, field: "short_qty", message: "Isi Kurang atau Lebih, tidak keduanya" });
      } else if (row.short_qty === 0 && row.over_qty === 0) {
        issues.push({ row: index, field: "short_qty", message: "Isi Kurang atau Lebih" });
      }
      if (row.short_qty > reference) {
        issues.push({ row: index, field: "short_qty", message: `Kurang maksimal ${reference}` });
      }
    }
    if (!optionalText(row.reason)) issues.push({ row: index, field: "reason", message: "Alasan selisih wajib diisi" });
  });
  return issues;
}

export function validateCountCorrectionReason(reason: string): { field: "correction_reason"; message: string } | null {
  return optionalText(reason) ? null : { field: "correction_reason", message: "Alasan koreksi wajib diisi" };
}

export const countFinalQuantity = (row: CountRow, reference: number): number =>
  row.choice === "difference" ? round2(reference - row.short_qty + row.over_qty) : reference;

export const isCountAboveAccepted = (row: CountRow, reference: number, accepted: number): boolean =>
  row.choice !== null && countFinalQuantity(row, reference) > accepted;

export const shouldShowCountOverReceiptReason = (
  row: CountRow,
  reference: number,
  accepted: number,
  hasServerError = false,
): boolean => isCountAboveAccepted(row, reference, accepted) || hasServerError;

// Only chosen rows become requests. "Sesuai SJ" uses the SJ reference; every other choice sends
// its actual quantity. A visible over-receipt field keeps its reason on retry after a server error.
export const buildCountItems = (
  rows: readonly CountRow[],
  references: ReadonlyMap<string, number>,
  accepted: ReadonlyMap<string, number>,
  visibleOverReceiptReasons: ReadonlySet<string> = new Set(),
) => keepRows(rows, (row) => row.choice !== null, (row): QCIncomingCountItemInputDTO => {
  const item: QCIncomingCountItemInputDTO = {
    lot_slug: row.lot_slug,
    expected_lot_version: row.expected_lot_version,
    matches_sj: row.choice === "sj",
  };
  const reference = references.get(row.lot_slug) ?? 0;
  if (row.choice !== "sj") {
    item.actual_qty = countFinalQuantity(row, reference);
  }
  if (row.choice === "difference") {
    const reason = optionalText(row.reason);
    if (reason) item.reason = reason;
  }
  const overReason = optionalText(row.over_receipt_reason);
  if (overReason && shouldShowCountOverReceiptReason(
    row,
    reference,
    accepted.get(row.lot_slug) ?? 0,
    visibleOverReceiptReasons.has(row.lot_slug),
  )) item.over_receipt_reason = overReason;
  return item;
});

export function buildCountCorrection(
  row: CountCorrectionRow,
  reference: number,
  accepted: number,
  overReceiptReasonVisible = false,
): ReturnType<typeof buildCountItems> {
  const correctionReason = optionalText(row.correction_reason) ?? "";
  const replacementReason = row.choice !== null && countFinalQuantity(row, reference) !== reference ? correctionReason : "";
  return buildCountItems(
    [{ ...row, reason: replacementReason }],
    new Map([[row.lot_slug, reference]]),
    new Map([[row.lot_slug, accepted]]),
    overReceiptReasonVisible ? new Set([row.lot_slug]) : undefined,
  );
}

export function countPathMapper<TRow extends Pick<CountRow, "choice">>(
  wireRows: readonly number[],
  rows: readonly TRow[],
  correction = false,
): (path: string | readonly (string | number)[]) => FieldPath<{ rows: TRow[] }> | null {
  return (input) => {
    const path = typeof input === "string" ? input : input.map(String).join(".");
    // A correction carries one top-level reason; its dialog has one row, which shows it as the correction reason.
    if (correction && path === "reason") return `rows.${wireRows[0] ?? 0}.correction_reason` as FieldPath<{ rows: TRow[] }>;
    const match = /^count_items\.(\d+)\.(\w+)$/.exec(path);
    const row = match ? wireRows[Number(match[1])] : undefined;
    if (!match || row === undefined) return null;
    if (match[2] === "over_receipt_reason") return `rows.${row}.over_receipt_reason` as FieldPath<{ rows: TRow[] }>;
    if (match[2] === "actual_qty" && rows[row]?.choice !== "difference") return null;
    if (match[2] === "reason") {
      if (correction) return `rows.${row}.correction_reason` as FieldPath<{ rows: TRow[] }>;
      if (rows[row]?.choice !== "difference") return null;
      return `rows.${row}.reason` as FieldPath<{ rows: TRow[] }>;
    }
    if (match[2] === "actual_qty") {
      const field = "actual_qty" in rows[row]! ? "actual_qty" : "short_qty";
      return `rows.${row}.${field}` as FieldPath<{ rows: TRow[] }>;
    }
    return null;
  };
}

// The plan of a decided lot as the dialog showed it, and the version chosen for it (sampling-standard-simplify BR12, BR13).
export type DecisionPlanChoice = Pick<QCIncomingDecisionItemInputDTO, "sampling_plan_key" | "sampling_standard_slug" | "sampling_reason">;

// Decision: GOOD and REJECT from the HOLD balance; the rest stays HOLD.
export const buildDecisionItems = (
  rows: readonly DecisionRow[],
  planOf: (row: DecisionRow) => DecisionPlanChoice = (row) => ({ sampling_plan_key: row.sampling_plan_key }),
) =>
  keepRows(rows, (row) => row.include, (row): QCIncomingDecisionItemInputDTO => {
    const choice = planOf(row);
    const item: QCIncomingDecisionItemInputDTO = {
      sampling_plan_key: choice.sampling_plan_key,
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
    if (choice.sampling_standard_slug) {
      item.sampling_standard_slug = choice.sampling_standard_slug;
      // A blank reason stays out: the shared schema then reports "Alasan wajib diisi" at the reason field (AC16).
      const samplingReason = optionalText(choice.sampling_reason);
      if (samplingReason) item.sampling_reason = samplingReason;
    }
    return item;
  });

export const decisionGoodAfterReject = (hold: number, reject: number | null): number =>
  Math.max(round2(hold - Math.max(reject ?? 0, 0)), 0);

export const updateDecisionReject = (row: DecisionRow, hold: number, reject: number | null): DecisionRow => ({
  ...row,
  reject_qty: reject,
  ...(row.good_touched ? {} : { good_qty: decisionGoodAfterReject(hold, reject) }),
});

export const holdAfterDecision = (hold: number, good: number | null, reject: number | null): number =>
  round2(hold - (good ?? 0) - (reject ?? 0));
