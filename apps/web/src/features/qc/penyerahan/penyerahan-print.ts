import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { PENYERAHAN_STATUS } from "../components/qc-labels";
import { formatAuditTime, formatBusinessDate, qty } from "../components/qc-ui";
import { signatureBox } from "../incoming/prints/lot-document";

/** The document of one Penyerahan (BR18). A reversed one prints with the watermark "DIBATALKAN". */
export function buildPenyerahanDocument(document: ResponseQCPenyerahanDTO): PrintDocumentOptions {
  const reversed = document.status === "REVERSED";
  const lines = document.items ?? [];
  const toFG = lines.some((line) => line.fg !== null);
  return {
    title: "Penyerahan Barang",
    documentNumber: document.handover_number,
    status: PENYERAHAN_STATUS[document.status].label,
    watermark: reversed ? "DIBATALKAN" : null,
    fields: [
      { label: "Tanggal", value: formatBusinessDate(document.occurred_on) },
      { label: "Gudang asal", value: document.source_warehouse.name },
      { label: "Gudang tujuan", value: document.destination_warehouse.name },
      { label: "Diserahkan oleh", value: document.handed_over_by },
      ...(reversed ? [
        { label: "Dibatalkan oleh", value: `${document.reversed_by ?? "—"} (${formatAuditTime(document.reversed_at)})` },
        { label: "Alasan batal", value: document.reverse_reason },
      ] : []),
    ],
    columns: [
      { key: "no", label: "No" }, { key: "lot", label: "Lot" }, { key: "item", label: "Item" }, ...(toFG ? [{ key: "fg", label: "Menjadi FG" }] : []),
      { key: "po", label: "PO" }, { key: "batch", label: "Batch" }, { key: "qty", label: "Jumlah", align: "right" as const },
    ],
    rows: lines.map((line, index) => ({
      no: index + 1, lot: line.lot.lot_code, item: [line.rm.code, line.rm.name].filter(Boolean).join(" "), fg: line.fg ? `${line.fg.code} ${line.fg.name}` : "—",
      po: line.po.po_number ?? "—", batch: line.lot.supplier_batch ?? "—", qty: qty(line.qty, line.rm.uom),
    })),
    signatures: [signatureBox("Diserahkan oleh", "QC"), signatureBox("Diterima oleh", "Penerima")],
  };
}

export const renderPenyerahanPrint = (document: ResponseQCPenyerahanDTO): string => renderDocumentPrintHtml(buildPenyerahanDocument(document));

/** "982 Pcs", or one sum per unit: the goods that a reversal brings back to Gudang QC. */
export function returnedText(document: ResponseQCPenyerahanDTO): string {
  const sums = new Map<string | null, number>();
  for (const { rm, qty: value } of document.items ?? []) sums.set(rm.uom, (sums.get(rm.uom) ?? 0) + value);
  return [...sums].map(([uom, value]) => qty(value, uom)).join(" dan ");
}
