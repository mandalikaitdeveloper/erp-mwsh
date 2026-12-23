import { z } from "zod";
import type { FieldPath } from "react-hook-form";
import { isLotBatchOpen } from "@erp/shared/qc/incoming/final-decision-calculation";
import {
  QC_BATCH_EQUALS_INTERNAL_MESSAGE, QC_INTERNAL_BATCH_REQUIRED_MESSAGE, QCSupplierBatchLotInputSchema, QCSupplierBatchSchema, QCSupplierBatchSjInputSchema,
  RequestQCIncomingSupplierBatchSchema, type RequestQCIncomingSupplierBatchDTO, type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { syncRows } from "../qc-form";

// The form of "Ubah Terima Fisik" (final-decision ui.md). Each row is the wire line of one lot (FF02, FF03):
// `expected_supplier_batch` is the batch that the dialog showed (L461), and `supplier_batch` is the field.
// "Tidak ada batch" is `supplier_batch_absent` (BR61). `supplier_batch_internal` is form-only: the lot holds the internal number.
// `sj` holds "Nomor SJ asli" and "Tanggal SJ asli" while the SJ number is internal (BR68): `expected_delivery_note_number` is the number
// that the dialog showed, and both inputs empty is no replacement.

type SupplierBatchCommand = Omit<RequestQCIncomingSupplierBatchDTO, "idempotency_key">;
type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
type RowState = { expected_supplier_batch: string | null; supplier_batch: string; supplier_batch_absent?: boolean; supplier_batch_internal?: boolean };

/** A checked lot that does not hold the internal number yet: it takes the number of the Incoming at the save (BR61). */
const isNewMark = (row: RowState): boolean => row.supplier_batch_absent === true && row.supplier_batch_internal !== true;

/**
 * BR42: a row whose trimmed value is the shown batch is unchanged, also the empty row of a lot without a batch. A checked lot
 * with the internal number is unchanged; unchecked, it needs a supplier batch (BR62).
 */
const isChanged = (row: RowState): boolean => {
  if (row.supplier_batch_absent === true) return isNewMark(row);
  return row.supplier_batch_internal === true || row.supplier_batch.trim() !== (row.expected_supplier_batch ?? "");
};

/** True while a lot is newly checked: "Nomor internal" then shows unless the Incoming stores a number (AC84, AC85). */
export const hasNewAbsentBatch = (rows: readonly RowState[]): boolean => rows.some(isNewMark);

/** "Tidak ada batch" shows on an open lot without a batch or with the internal number; never on a supplier batch (BR61). */
export const canMarkAbsentBatch = (row: RowState): boolean => row.expected_supplier_batch === null || row.supplier_batch_internal === true;

const SupplierBatchFormRowSchema = QCSupplierBatchLotInputSchema.extend({
  supplier_batch: z.string(), supplier_batch_absent: z.boolean().optional(), supplier_batch_internal: z.boolean().optional(),
}).superRefine((row, ctx) => {
  if (!isChanged(row) || row.supplier_batch_absent === true) return;
  // A changed row follows the rule of the wire: the dialog cannot empty a batch (BR42), and 100 characters at most.
  const message = QCSupplierBatchSchema.safeParse(row.supplier_batch).error?.issues[0]?.message;
  if (message) ctx.addIssue({ code: "custom", path: ["supplier_batch"], message });
});

// The SJ inputs are text in the form; the converter sends them only as a filled pair (FF02).
const SupplierBatchFormSjSchema = QCSupplierBatchSjInputSchema.extend({ delivery_note_number: z.string(), delivery_note_date: z.string() });
type SjRow = z.input<typeof SupplierBatchFormSjSchema>;

// The key comes with the send (FS10); an unchanged row stays in the form, so the form may hold no change at all.
const SupplierBatchFormBaseSchema = RequestQCIncomingSupplierBatchSchema.omit({ idempotency_key: true }).extend({
  internal_batch_number: z.string().optional(), lots: z.array(SupplierBatchFormRowSchema), sj: SupplierBatchFormSjSchema.optional(),
});
export type SupplierBatchFormValues = z.input<typeof SupplierBatchFormBaseSchema>;
type Row = SupplierBatchFormValues["lots"][number];

/** The number that a checked lot gets: the stored one of the Incoming, else the typed one while a lot is newly checked. */
const numberOf = (values: SupplierBatchFormValues, stored: string | null): string | null =>
  stored ?? (values.lots.some(isNewMark) ? (values.internal_batch_number ?? "").trim() : null);

// The field messages of "Nomor SJ asli" and "Tanggal SJ asli" (ui.md → Ubah Terima Fisik dialog, change 2026-12-22).
export const SJ_NUMBER_REQUIRED_MESSAGE = "Nomor SJ wajib diisi";
export const SJ_DATE_REQUIRED_MESSAGE = "Tanggal SJ wajib diisi";
export const SJ_NUMBER_INTERNAL_MESSAGE = "Nomor sama dengan nomor internal";
export const SJ_DATE_AFTER_RECEIPT_MESSAGE = "Tanggal SJ tidak boleh setelah tanggal terima";

/** BR68, BR69: one filled input needs the other; the real number differs from the internal one; the date is not after Tanggal terima. */
function sjProblems(sj: SjRow, receivedOn: string | null): Array<{ field: "delivery_note_number" | "delivery_note_date"; message: string }> {
  const number = sj.delivery_note_number.trim();
  if (number === "" && sj.delivery_note_date === "") return [];
  const numberMessage = number === "" ? SJ_NUMBER_REQUIRED_MESSAGE
    : QCSupplierBatchSjInputSchema.shape.delivery_note_number.safeParse(sj.delivery_note_number).error?.issues[0]?.message
      ?? (number === sj.expected_delivery_note_number.trim() ? SJ_NUMBER_INTERNAL_MESSAGE : undefined);
  const dateMessage = sj.delivery_note_date === "" ? SJ_DATE_REQUIRED_MESSAGE
    : receivedOn !== null && sj.delivery_note_date > receivedOn ? SJ_DATE_AFTER_RECEIPT_MESSAGE : undefined;
  return [
    ...(numberMessage ? [{ field: "delivery_note_number" as const, message: numberMessage }] : []),
    ...(dateMessage ? [{ field: "delivery_note_date" as const, message: dateMessage }] : []),
  ];
}

/**
 * The form schema for the stored number of the Incoming (null before one) and its Tanggal terima. "Nomor internal" is checked
 * only while it shows: no stored number and a newly checked lot. A typed batch equal to the number is refused at its field
 * (ASSUMPTION 3). The SJ inputs follow BR68 and BR69.
 */
export const supplierBatchFormSchema = (stored: string | null, receivedOn: string | null = null) => SupplierBatchFormBaseSchema.superRefine((values, ctx) => {
  if (values.sj) {
    for (const { field, message } of sjProblems(values.sj, receivedOn)) ctx.addIssue({ code: "custom", path: ["sj", field], message });
  }
  const number = numberOf(values, stored);
  if (stored === null && number !== null) {
    const message = number === "" ? QC_INTERNAL_BATCH_REQUIRED_MESSAGE : QCSupplierBatchSchema.safeParse(number).error?.issues[0]?.message;
    if (message) ctx.addIssue({ code: "custom", path: ["internal_batch_number"], message });
  }
  if (!number) return;
  values.lots.forEach((row, index) => {
    if (isChanged(row) && row.supplier_batch_absent !== true && row.supplier_batch.trim() === number) {
      ctx.addIssue({ code: "custom", path: ["lots", index, "supplier_batch"], message: QC_BATCH_EQUALS_INTERNAL_MESSAGE });
    }
  });
});

const lotsOf = (incoming: ResponseQCIncomingDTO): Lot[] => (incoming.items ?? []).flatMap((item) => item.lots);
const internalOf = (lot: Lot | undefined) => (lot?.supplier_batch_internal === true ? { supplier_batch_internal: true as const } : {});
// A lot with the internal number starts checked, with an empty batch field (ui.md → Tidak ada batch).
const rowOf = (lot: Lot): Row => (lot.supplier_batch_internal === true
  ? { lot_slug: lot.slug, expected_supplier_batch: lot.supplier_batch, supplier_batch: "", supplier_batch_absent: true, supplier_batch_internal: true }
  : { lot_slug: lot.slug, expected_supplier_batch: lot.supplier_batch, supplier_batch: lot.supplier_batch ?? "" });

/** The internal number that the Incoming stores, also from a lot of an older answer without the root field (BR60). */
export const storedInternalBatch = (incoming: ResponseQCIncomingDTO): string | null =>
  incoming.internal_batch_number ?? lotsOf(incoming).find((lot) => lot.supplier_batch_internal === true)?.supplier_batch ?? null;

/** Empty SJ inputs while the SJ number of the Incoming is internal (BR68); none for a real number (BR69). */
const sjRowOf = (incoming: ResponseQCIncomingDTO): SjRow | undefined =>
  (incoming.delivery_note_number_internal === true && incoming.delivery_note_number ? { expected_delivery_note_number: incoming.delivery_note_number, delivery_note_number: "", delivery_note_date: "" } : undefined);

/**
 * One row per open lot (BR44), and the SJ inputs of an internal SJ number. A kept attempt also shows the batches and the SJ
 * data it sent, for a lot that closed since and a number that a read shows as real too, so a reopen never edits the payload of
 * its key (DS-M07).
 */
export function supplierBatchRows(incoming: ResponseQCIncomingDTO, attempt?: SupplierBatchCommand): SupplierBatchFormValues {
  const sj = attempt?.sj ? { ...attempt.sj } : sjRowOf(incoming);
  return {
    internal_batch_number: attempt?.internal_batch_number ?? "",
    ...(sj && { sj }),
    lots: lotsOf(incoming).flatMap((lot) => {
      const sent = attempt?.lots?.find((line) => line.lot_slug === lot.slug);
      // A line sent with "Tidak ada batch" has no batch text; it keeps its mark (BR61). A lot with the number stays one (BR62).
      if (sent) {
        return [{
          lot_slug: sent.lot_slug, expected_supplier_batch: sent.expected_supplier_batch, supplier_batch: sent.supplier_batch ?? "",
          ...(sent.supplier_batch_absent ? { supplier_batch_absent: true as const } : {}), ...internalOf(lot),
        }];
      }
      return isLotBatchOpen(lot) ? [rowOf(lot)] : [];
    }),
  };
}

/**
 * The number that a checked lot shows (BR60, DS-M07). A lot that a held attempt marked shows the number of that attempt. An
 * untouched lot with the internal number shows its stored batch. A newly checked lot shows `number`: the stored or typed one.
 */
export function absentBatchNumberOf(row: Row, attempt: SupplierBatchCommand | undefined, number: string): string {
  const sent = attempt?.lots?.some((line) => line.lot_slug === row.lot_slug && line.supplier_batch_absent === true);
  if (sent) return attempt?.internal_batch_number ?? number;
  return row.supplier_batch_internal === true ? row.expected_supplier_batch ?? number : number;
}

const sameRow = (a: Row, b: Row): boolean =>
  a.lot_slug === b.lot_slug && a.expected_supplier_batch === b.expected_supplier_batch && a.supplier_batch === b.supplier_batch
  && (a.supplier_batch_absent === true) === (b.supplier_batch_absent === true) && (a.supplier_batch_internal === true) === (b.supplier_batch_internal === true);

/**
 * A fresh read or a sure refusal without an active attempt: the open lots in their order. A typed row keeps its entry and
 * the batch that the dialog showed (L461); an untouched row shows the stored batch. A lot that closed leaves the form. The SJ
 * entry stays while the number is internal, and goes when it is real (BR69). The same values come back when nothing changes,
 * so the form keeps its messages.
 */
export function rematchSupplierBatchRows(values: SupplierBatchFormValues, incoming: ResponseQCIncomingDTO): SupplierBatchFormValues {
  const open = new Map(lotsOf(incoming).filter(isLotBatchOpen).map((lot) => [lot.slug, lot]));
  const current = values.lots.map((row) => {
    const lot = open.get(row.lot_slug);
    if (!lot || isChanged(row)) return row;
    const stored = rowOf(lot);
    return sameRow(stored, row) ? row : stored;
  });
  const next = syncRows(current, [...open.keys()], (row) => row.lot_slug, (slug) => rowOf(open.get(slug)!));
  const fresh = sjRowOf(incoming);
  const sj = fresh && (values.sj ?? fresh);
  const same = sj === values.sj && next.length === values.lots.length && next.every((row, index) => row === values.lots[index]);
  if (same) return values;
  const { sj: _shown, ...rest } = values;
  return { ...rest, lots: [...next], ...(sj && { sj }) };
}

/** The field message of a typed lot whose stored batch another account changed (ui.md → Simpan, change 2026-12-22). */
export const batchChangedByOtherMessage = (batch: string): string => `Batch diubah pengguna lain menjadi ${batch}. Isi lagi bila perlu.`;

/**
 * The read after a 409 or a `QC_STATE_INVALID`: the rows of `rematchSupplierBatchRows`, and a lot whose stored batch is not the
 * batch that the dialog showed takes the stored batch as its field value and its expected value, so nobody overwrites a batch
 * unseen. `replaced` names those lots with their stored batch. The SJ entry follows the rematch.
 */
export function refreshSupplierBatchRows(values: SupplierBatchFormValues, incoming: ResponseQCIncomingDTO): { values: SupplierBatchFormValues; replaced: Array<{ lot_slug: string; batch: string }> } {
  const next = rematchSupplierBatchRows(values, incoming);
  const lots = new Map(lotsOf(incoming).map((lot) => [lot.slug, lot]));
  const replaced: Array<{ lot_slug: string; batch: string }> = [];
  const rows = next.lots.map((row) => {
    const lot = lots.get(row.lot_slug);
    if (!lot || lot.supplier_batch === row.expected_supplier_batch) return row;
    replaced.push({ lot_slug: row.lot_slug, batch: lot.supplier_batch ?? "-" });
    return rowOf(lot);
  });
  return { values: replaced.length === 0 ? next : { ...next, lots: rows }, replaced };
}

/**
 * The request: the changed rows only, trimmed, and `lots` only with one of them. A newly checked lot sends the mark; the
 * number of the Incoming goes with it only when the Incoming stores none (AC84, AC85). `sj` goes only as a filled pair (AC100,
 * AC101).
 */
export function toSupplierBatchCommand(values: SupplierBatchFormValues, stored: string | null): SupplierBatchCommand {
  const lots = values.lots.filter(isChanged).map((row) => (row.supplier_batch_absent === true
    ? { lot_slug: row.lot_slug, expected_supplier_batch: row.expected_supplier_batch, supplier_batch_absent: true as const }
    : { lot_slug: row.lot_slug, expected_supplier_batch: row.expected_supplier_batch, supplier_batch: row.supplier_batch.trim() }));
  const number = stored === null ? numberOf(values, null) : null;
  const sj = values.sj;
  const sjNumber = sj?.delivery_note_number.trim() ?? "";
  return {
    ...(number !== null && { internal_batch_number: number }),
    ...(sj && sjNumber !== "" && sj.delivery_note_date !== "" && { sj: { expected_delivery_note_number: sj.expected_delivery_note_number, delivery_note_number: sjNumber, delivery_note_date: sj.delivery_note_date } }),
    ...(lots.length > 0 && { lots }),
  };
}

const LINE_PATH = /^lots\.(\d+)\.(supplier_batch|supplier_batch_absent)$/;

/**
 * Maps an error path of a sent request to the element of the same lot that shows it (L541): `lots.N.supplier_batch` to a batch
 * field, `lots.N.supplier_batch_absent` to a "Tidak ada batch" checkbox, and `internal_batch_number` to the field when it was
 * sent. `sj.delivery_note_number` and `sj.delivery_note_date` (QC_SJ_NUMBER_INTERNAL, STOCK_DATE_INVALID) go to the SJ inputs when `sj` was sent. Any
 * other path, or a lot without that element now, maps to null: the form message.
 */
export function supplierBatchFieldOf(values: SupplierBatchFormValues, sent: SupplierBatchCommand) {
  return (path: string): FieldPath<SupplierBatchFormValues> | null => {
    if (path === "internal_batch_number") return sent.internal_batch_number === undefined ? null : "internal_batch_number";
    if (path === "sj.delivery_note_number" || path === "sj.delivery_note_date") return sent.sj && values.sj ? path : null;
    const match = LINE_PATH.exec(path);
    if (!match) return null;
    const index = values.lots.findIndex((row) => row.lot_slug === sent.lots?.[Number(match[1])]?.lot_slug);
    const row = values.lots[index];
    if (!row) return null;
    if (match[2] === "supplier_batch") return row.supplier_batch_absent === true ? null : `lots.${index}.supplier_batch`;
    return row.supplier_batch_absent === true ? `lots.${index}.supplier_batch_absent` : null;
  };
}
