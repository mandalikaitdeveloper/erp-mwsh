import { z } from "zod";
import type { FieldPath } from "react-hook-form";
import { isLotBatchOpen } from "@erp/shared/qc/incoming/final-decision-calculation";
import {
  QCSupplierBatchLotInputSchema, QCSupplierBatchSchema, RequestQCIncomingSupplierBatchSchema, type RequestQCIncomingSupplierBatchDTO, type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { syncRows } from "../qc-form";

// The form of "Ubah Terima Fisik" (final-decision ui.md). Each row is the wire line of one lot (FF02, FF03):
// `expected_supplier_batch` is the batch that the dialog showed (L461), and `supplier_batch` is the field.

type SupplierBatchCommand = Omit<RequestQCIncomingSupplierBatchDTO, "idempotency_key">;
type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

/** BR42: a row whose trimmed value is the shown batch is unchanged, also the empty row of a lot without a batch. */
const isChanged = (row: { expected_supplier_batch: string | null; supplier_batch: string }): boolean =>
  row.supplier_batch.trim() !== (row.expected_supplier_batch ?? "");

const SupplierBatchFormRowSchema = QCSupplierBatchLotInputSchema.extend({ supplier_batch: z.string() }).superRefine((row, ctx) => {
  if (!isChanged(row)) return;
  // A changed row follows the rule of the wire: the dialog cannot empty a batch (BR42), and 100 characters at most.
  const message = QCSupplierBatchSchema.safeParse(row.supplier_batch).error?.issues[0]?.message;
  if (message) ctx.addIssue({ code: "custom", path: ["supplier_batch"], message });
});

// The key comes with the send (FS10); an unchanged row stays in the form, so the form may hold no change at all.
export const SupplierBatchFormSchema = RequestQCIncomingSupplierBatchSchema.omit({ idempotency_key: true }).extend({ lots: z.array(SupplierBatchFormRowSchema) });
export type SupplierBatchFormValues = z.input<typeof SupplierBatchFormSchema>;
type Row = SupplierBatchFormValues["lots"][number];

const lotsOf = (incoming: ResponseQCIncomingDTO): Lot[] => (incoming.items ?? []).flatMap((item) => item.lots);
const rowOf = (lot: Lot): Row => ({ lot_slug: lot.slug, expected_supplier_batch: lot.supplier_batch, supplier_batch: lot.supplier_batch ?? "" });

/**
 * One row per open lot (BR44). A kept attempt also shows the batches it sent, for a lot that closed since too, so a reopen
 * never edits the payload of its key (DS-M07).
 */
export function supplierBatchRows(incoming: ResponseQCIncomingDTO, attempt?: SupplierBatchCommand): SupplierBatchFormValues {
  return {
    lots: lotsOf(incoming).flatMap((lot) => {
      const sent = attempt?.lots.find((line) => line.lot_slug === lot.slug);
      // A line sent with "Tidak ada batch" has no batch text; it keeps its mark (BR61).
      if (sent) {
        return [{
          lot_slug: sent.lot_slug, expected_supplier_batch: sent.expected_supplier_batch, supplier_batch: sent.supplier_batch ?? "",
          ...(sent.supplier_batch_absent ? { supplier_batch_absent: true as const } : {}),
        }];
      }
      return isLotBatchOpen(lot) ? [rowOf(lot)] : [];
    }),
  };
}

const sameRow = (a: Row, b: Row): boolean =>
  a.lot_slug === b.lot_slug && a.expected_supplier_batch === b.expected_supplier_batch && a.supplier_batch === b.supplier_batch;

/**
 * A fresh read or a sure refusal without an active attempt: the open lots in their order. A typed row keeps its entry and
 * the batch that the dialog showed (L461); an untouched row shows the stored batch. A lot that closed leaves the form.
 * The same values come back when no row changes, so the form keeps its messages.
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
  const same = next.length === values.lots.length && next.every((row, index) => row === values.lots[index]);
  return same ? values : { lots: [...next] };
}

/** The request: the changed rows only, trimmed. */
export function toSupplierBatchCommand(values: SupplierBatchFormValues): SupplierBatchCommand {
  return {
    lots: values.lots.filter(isChanged).map((row) => ({
      lot_slug: row.lot_slug, expected_supplier_batch: row.expected_supplier_batch, supplier_batch: row.supplier_batch.trim(),
    })),
  };
}

/** Maps `lots.N.supplier_batch` of a sent request to the field of the same lot, or null when that lot has no row. */
export function supplierBatchFieldOf(values: SupplierBatchFormValues, sent: SupplierBatchCommand) {
  return (path: string): FieldPath<SupplierBatchFormValues> | null => {
    const match = /^lots\.(\d+)\.supplier_batch$/.exec(path);
    const index = match ? values.lots.findIndex((row) => row.lot_slug === sent.lots[Number(match[1])]?.lot_slug) : -1;
    return index < 0 ? null : `lots.${index}.supplier_batch`;
  };
}
