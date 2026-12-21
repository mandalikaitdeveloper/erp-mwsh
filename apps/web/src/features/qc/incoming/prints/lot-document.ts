import type { PrintDocumentField, PrintDocumentOptions, PrintDocumentSignature } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { activeDecisions as countingDecisions } from "@erp/shared/qc/incoming/decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatBusinessDayAndDate, formatSjDate, formatSjNumber } from "../../qc-format";
import type { DecisionLotRow, IncomingLot } from "../incoming-decision-forms";

/** The mark of an internal batch number (final-decision BR60): the goods came without a supplier batch. */
export const INTERNAL_BATCH_MARK = "Tanpa batch supplier";

/** A batch as text: an internal number carries its mark, "SJ-2612-IMP-001 (Tanpa batch supplier)" (BR60); a supplier batch stays as it is. */
export const batchText = (batch: string, internal: boolean | undefined): string => (internal ? `${batch} (${INTERNAL_BATCH_MARK})` : batch);

/**
 * A batch on a print. I17 keeps inner spaces, and the print HTML collapses a run of spaces, so each space before another
 * space prints as a no-break space: "B  1" and "B 1" stay apart. The last space of a run still wraps; escaping stays.
 */
export const printBatchText = (batch: string, internal: boolean | undefined): string => batchText(batch, internal).replace(/ (?= )/g, "\u00a0");

/** What every document of a lot prints from. */
export type LotPrint = DecisionLotRow & { incoming: ResponseQCIncomingDTO };

/** Where the lot comes from: the same fields on the Berita Acara and the two reports. */
export const lotSourceFields = ({ incoming, item, lot }: LotPrint): PrintDocumentField[] => [
  { label: "Nomor PO", value: incoming.po.po_number },
  { label: "Supplier", value: incoming.supplier.name },
  { label: "Surat Jalan", value: incoming.sj_number ? `${formatSjNumber(incoming.sj_number)} (${formatSjDate(incoming.sj_date)})` : null },
  { label: "Item", value: `${item.rm.code} ${item.rm.name}` },
  { label: "Lot", value: lot.lot_code },
  { label: "Batch supplier", value: lot.supplier_batch === null ? null : printBatchText(lot.supplier_batch, lot.supplier_batch_internal) },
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

/**
 * The parts of form FRM-QC-11 that both Berita Acara share: the sentence with the day, I Data Barang, IV and V, the
 * statement, and the signatures. The third box has no printed role, as on the paper form. The Catatan of the check is
 * "Akar Masalah dan Kesimpulan" (user decision 2026-12-19); without one, two empty lines are left to fill in by hand.
 */
export function baForm({ item, occurredOn, heldQty, note }: {
  item: LotPrint["item"]; occurredOn: string; heldQty: string; note: string | null;
}): Pick<PrintDocumentOptions, "title" | "orientation" | "intro" | "tableTitle" | "columns" | "rows" | "blocks" | "statement" | "signatures"> {
  const { day, date } = formatBusinessDayAndDate(occurredOn);
  return {
    title: "Berita Acara Pemeriksaan Barang",
    orientation: "portrait",
    intro: `Pada hari ${day}, tanggal ${date}, telah dilakukan pemeriksaan oleh Quality Control terhadap barang berikut dan ditemukan ketidaksesuaian dengan rincian sebagai berikut:`,
    tableTitle: "I. Data Barang",
    columns: [{ key: "no", label: "No" }, { key: "name", label: "Nama Barang" }, { key: "code", label: "Kode Barang" }, { key: "qty", label: "Jumlah", align: "right" }],
    rows: [{ no: 1, name: item.rm.name, code: item.rm.code, qty: heldQty }],
    blocks: [
      { title: "IV. Tindakan Koreksi dan Pencegahan (diisi bila diperlukan)", lines: [{ label: "Tindakan Perbaikan", text: null }, { label: "Tindakan Pencegahan", text: null }] },
      { title: "V. Akar Masalah dan Kesimpulan", lines: note?.trim() ? [{ text: note }] : [{ text: null }, { text: null }] },
    ],
    statement: "Demikian Berita Acara ini dibuat dengan sebenar-benarnya untuk dapat dipergunakan sebagaimana mestinya.",
    signatures: [signatureBox("Dibuat Oleh", "Quality Control"), signatureBox("Diperiksa Oleh", "Kepala Unit QC"), signatureBox("Diketahui Oleh", "")],
  };
}

export const BA_FINDINGS_TITLE = "II. Hasil Temuan";
export const BA_PHOTOS_TITLE = "III. Dokumentasi";
