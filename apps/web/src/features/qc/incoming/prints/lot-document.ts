import type { PrintDocumentField, PrintDocumentOptions, PrintDocumentSignature } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { activeDecisions as countingDecisions } from "@erp/shared/qc/incoming/decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatBusinessDayAndDate, formatSjDate, formatSjNumberWithMark } from "@/features/qc/qc-format";
import { isReceiptCorrected } from "../incoming-count-forms";
import type { DecisionLotRow, IncomingLot } from "../incoming-decision-forms";
import { HOLD_ACTION_LABEL, NO_HOLD_ACTION } from "../incoming-hold-action-form.schema";

/** The mark of an internal batch number (final-decision BR60): the goods came without a supplier batch. */
export const INTERNAL_BATCH_MARK = "Tanpa batch supplier";

/** A batch as text: an internal number carries its mark, "SJ-2612-IMP-001 (Tanpa batch supplier)" (BR60); a supplier batch stays as it is. */
export const batchText = (batch: string, internal: boolean | undefined): string => (internal ? `${batch} (${INTERNAL_BATCH_MARK})` : batch);

/** What every document of a lot prints from. */
export type LotPrint = DecisionLotRow & { incoming: ResponseQCIncomingDTO };

/** Where the lot comes from: the same fields on the Berita Acara and the two reports. */
export const lotSourceFields = ({ incoming, item, lot }: LotPrint): PrintDocumentField[] => [
  { label: "Nomor PO", value: incoming.po.po_number },
  { label: "Supplier", value: incoming.supplier.name },
  { label: "Surat Jalan", value: incoming.delivery_note_number ? `${formatSjNumberWithMark(incoming.delivery_note_number, incoming.delivery_note_number_internal)} (${formatSjDate(incoming.delivery_note_date)})` : null },
  { label: "Item", value: `${item.item.sku} ${item.item.name}` },
  { label: "Lot", value: lot.lot_code },
  // I17 keeps the inner whitespace of a batch: the print keeps it too, so "B 1" and "B  1" stay apart (BR60).
  { label: "Batch supplier", value: lot.supplier_batch === null ? null : batchText(lot.supplier_batch, lot.supplier_batch_internal), keepSpaces: true },
];

/** The source fields of a form that has its own item table: the item is in the table, not in the identity block. */
export const lotSourceFieldsWithoutItem = (source: LotPrint): PrintDocumentField[] => lotSourceFields(source).filter(({ label }) => label !== "Item");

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

/** What the BA reads from its Hold: a count or a decision. */
type HeldCheck = Pick<IncomingLot["counts"][number] | IncomingLot["decisions"][number], "occurred_on" | "reversed" | "hold_action">;

/** The texts of part IV, in print order (form-templates BR3). */
const ACTION_FIELDS = ["root_cause", "corrective_action", "preventive_action"] as const;

/**
 * The parts of form FRM-QC-11 that both Berita Acara share: the sentence with the day, I Data Barang, IV and V, the
 * statement, the signatures, and the mark of a corrected Hold or receipt (form-templates AC29). The third box has no printed role,
 * as on the paper form. An empty text of IV is a ruled line (form-templates BR3). V prints the Kesimpulan, else the Catatan of the
 * check, else two ruled lines to fill in by hand (form-templates BR4).
 * `action` is the full inspection that QC chose in the check. "Tindakan Perbaikan" prints it when it has no typed text (full-inspection BR12).
 */
export function baForm({ item, lot, check, heldQty, note, action }: {
  item: LotPrint["item"]; lot: IncomingLot; check: HeldCheck; heldQty: string; note: string | null; action: string | null;
}): Pick<PrintDocumentOptions, "title" | "status" | "watermark" | "orientation" | "intro" | "tableTitle" | "columns" | "rows" | "blocks" | "statement" | "signatures"> {
  const { day, date } = formatBusinessDayAndDate(check.occurred_on);
  const typed = check.hold_action ?? NO_HOLD_ACTION;
  const texts = { ...typed, corrective_action: typed.corrective_action ?? action };
  const conclusion = texts.conclusion ?? (note?.trim() ? note : null);
  return {
    title: "Berita Acara Pemeriksaan Barang",
    status: "HOLD",
    watermark: check.reversed || isReceiptCorrected(lot) ? "DIBATALKAN" : null,
    orientation: "portrait",
    intro: `Pada hari ${day}, tanggal ${date}, telah dilakukan pemeriksaan oleh Quality Control terhadap barang berikut dan ditemukan ketidaksesuaian dengan rincian sebagai berikut:`,
    tableTitle: "I. Data Barang",
    columns: [{ key: "no", label: "No" }, { key: "name", label: "Nama Barang" }, { key: "code", label: "Kode Barang" }, { key: "qty", label: "Jumlah", align: "right" }],
    rows: [{ no: 1, name: item.item.name, code: item.item.sku, qty: heldQty }],
    blocks: [
      { title: "IV. Tindakan Koreksi dan Pencegahan (diisi bila diperlukan)", lines: ACTION_FIELDS.map((field) => ({ label: HOLD_ACTION_LABEL[field], text: texts[field] })), longText: true },
      { title: `V. ${HOLD_ACTION_LABEL.conclusion}`, lines: conclusion === null ? [{ text: null }, { text: null }] : [{ text: conclusion }], longText: true },
    ],
    statement: "Demikian Berita Acara ini dibuat dengan sebenar-benarnya untuk dapat dipergunakan sebagaimana mestinya.",
    signatures: [signatureBox("Dibuat Oleh", "Quality Control"), signatureBox("Diperiksa Oleh", "Kepala Unit QC"), signatureBox("Diketahui Oleh", "")],
  };
}

export const BA_FINDINGS_TITLE = "II. Hasil Temuan";
export const BA_PHOTOS_TITLE = "III. Dokumentasi";
