import type { FieldPath } from "react-hook-form";
import type { QCIncomingCountItemInputDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatQuantity } from "@/lib/utils";
import { keepRows, optionalText, round2 } from "../qc-form";
import type { CountFormLot } from "./incoming-count-form.schema";

/** One lot as the count dialogs show it. */
export type CountLot = CountFormLot & { lot_code: string; label: string; countable: boolean };

export const countLots = (incoming: ResponseQCIncomingDTO): CountLot[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({
    slug: lot.slug, version: lot.version, unit: item.rm.uom, received_qty: lot.received_qty, surplus_remainder_qty: lot.surplus_remainder_qty,
    lot_code: lot.lot_code, label: `${item.rm.name} · ${lot.lot_code}`, countable: isCountableLot(lot),
  })));

/** "+60", "−2", or "0", with the unit. */
export const signedQty = (value: number, unit?: string | null): string =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatQuantity(Math.abs(value))}${unit ? ` ${unit}` : ""}`;

type BreakdownLine = {
  box_content_qty: number;
  normal_box_count: number;
  remainder_qty: number | null;
  findings: readonly { box_count: number; content_qty: number; effect_qty: number; is_remainder_box: boolean }[];
};
export type CountBreakdownRow = { kind: "Box normal" | "Temuan" | "Box sisa"; box_count: number; content_qty: number; quantity: number };

/** The boxes of a count by their contents. A weight within T counts as a normal box, so it has no row (BR4, BR18). */
export function countBreakdown(lines: readonly BreakdownLine[]): CountBreakdownRow[] {
  const row = (kind: CountBreakdownRow["kind"], box_count: number, content_qty: number): CountBreakdownRow =>
    ({ kind, box_count, content_qty, quantity: round2(box_count * content_qty) });
  return lines.flatMap((line) => {
    const found = line.findings.filter((finding) => finding.effect_qty !== 0);
    return [
      ...(line.normal_box_count > 0 ? [row("Box normal", line.normal_box_count, line.box_content_qty)] : []),
      ...found.map((finding) => row(finding.is_remainder_box ? "Box sisa" : "Temuan", finding.box_count, finding.content_qty)),
      ...(line.remainder_qty !== null && !found.some((finding) => finding.is_remainder_box) ? [row("Box sisa", 1, line.remainder_qty)] : []),
    ];
  });
}

// Form rows of Hitung Kuantitas and of its correction. The other forms: incoming-forms.ts and incoming-decision-forms.ts.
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

export const isCountableLot = (lot: {
  slug: string;
  counted_at: Date | null;
  corrections: readonly { kind: string; source_event_slug: string }[];
}): boolean =>
  lot.counted_at === null && !lot.corrections.some((correction) =>
    correction.kind === "RECEIVE" && correction.source_event_slug === lot.slug,
  );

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

export function countPathMapper<TRow extends CountRow & { correction_reason?: string }>(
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
    if (match[2] === "actual_qty") return `rows.${row}.short_qty` as FieldPath<{ rows: TRow[] }>;
    return null;
  };
}
