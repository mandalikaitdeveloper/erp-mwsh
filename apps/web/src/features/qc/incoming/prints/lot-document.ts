import type { PrintDocumentField, PrintDocumentSignature } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { activeDecisions as countingDecisions } from "@erp/shared/qc/incoming/decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatSjDate, formatSjNumber } from "../../qc-format";
import type { DecisionLotRow, IncomingLot } from "../incoming-decision-forms";

/** What every document of a lot prints from. */
export type LotPrint = DecisionLotRow & { incoming: ResponseQCIncomingDTO };

/** Where the lot comes from: the same fields on the SPK, the Berita Acara, and the Laporan Kualitas. */
export const lotSourceFields = ({ incoming, item, lot }: LotPrint): PrintDocumentField[] => [
  { label: "Nomor PO", value: incoming.po.po_number },
  { label: "Supplier", value: incoming.supplier.name },
  { label: "Surat Jalan", value: incoming.sj_number ? `${formatSjNumber(incoming.sj_number)} (${formatSjDate(incoming.sj_date)})` : null },
  { label: "Item", value: `${item.rm.code} ${item.rm.name}` },
  { label: "Lot", value: lot.lot_code },
  { label: "Batch supplier", value: lot.supplier_batch },
];

type ShownPlan = { sample_size: number; ac: number; re: number } | null;

export const planFields = (plan: ShownPlan): PrintDocumentField[] => [
  { label: "Unit diperiksa (n)", value: plan ? formatQuantity(plan.sample_size) : null },
  { label: "Ac / Re", value: plan ? `${formatQuantity(plan.ac)} / ${formatQuantity(plan.re)}` : null },
];

export const defectTotal = (defectQty: number | null, plan: ShownPlan, uom: string | null): string | null =>
  defectQty === null ? null : plan ? `${formatQuantity(defectQty)} dari ${formatQuantity(plan.sample_size)} unit` : `${formatQuantity(defectQty)}${uom ? ` ${uom}` : ""}`;

/** An empty box: the person signs on paper. */
export const signatureBox = (title: string, role: string): PrintDocumentSignature => ({ title, role, name: null, detail: null });

/** The decisions that are a result of the lot: no corrected one, and no "Cek ulang" (final-decision BR12). */
export const activeDecisions = (lot: IncomingLot) => countingDecisions(lot.decisions);
