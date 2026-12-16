import { isWeighedCountUnit } from "@erp/shared/qc/incoming/count-calculation";
import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { LOT_QUALITY_STATUS } from "../../components/qc-labels";
import { qty } from "../../components/qc-ui";
import { lotSourceFields, planFields, signatureBox, type LotPrint } from "./lot-document";

// Rows to write in by hand. A full A4 page with both tables and the signatures holds these.
const BOX_ROWS = 8;
const DEFECT_ROWS = 5;
const emptyRows = (count: number, keys: string[]) =>
  Array.from({ length: count }, (_, index) => ({ no: index + 1, ...Object.fromEntries(keys.map((key) => [key, " "])) }));

/** The work order of the check of one lot (BR7). The quantity is the received one until the count, then the counted one (BR8). */
export function buildSpkDocument(source: LotPrint): PrintDocumentOptions {
  const { item: { rm }, lot } = source;
  const counted = lot.counted_at !== null;
  const unit = rm.uom ? ` (${rm.uom})` : "";
  return {
    title: "SPK Pemeriksaan QC",
    documentNumber: lot.lot_code,
    status: lot.quality_status ? LOT_QUALITY_STATUS[lot.quality_status].label : counted ? "Belum diputuskan" : "Belum dihitung",
    fields: [
      ...lotSourceFields(source),
      { label: counted ? "Hasil hitung" : "Jumlah diterima", value: qty(counted ? lot.accepted_qty : lot.received_qty, rm.uom) },
      ...planFields(lot.sampling_plan?.state === "APPLICABLE" ? lot.sampling_plan : null),
    ],
    tableTitle: "Hitung box",
    columns: [{ key: "no", label: "No" }, { key: "box", label: "Box" }, { key: "content", label: `${isWeighedCountUnit(rm.uom) ? "Berat" : "Isi sebenarnya"}${unit}` }],
    rows: emptyRows(BOX_ROWS, ["box", "content"]),
    sections: [{ title: "Cacat", columns: [{ key: "no", label: "No" }, { key: "defect_qty", label: "Jumlah" }, { key: "reason", label: "Alasan" }], rows: emptyRows(DEFECT_ROWS, ["defect_qty", "reason"]) }],
    signatures: [signatureBox("Diperiksa oleh", "Petugas QC"), signatureBox("Diketahui oleh", "Kepala QC")],
  };
}

export const renderSpkPrint = (source: LotPrint): string => renderDocumentPrintHtml(buildSpkDocument(source));
