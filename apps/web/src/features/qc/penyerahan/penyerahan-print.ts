import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { PENYERAHAN_STATUS } from "../components/qc-labels";
import { formatQuantity } from "@/lib/utils";
import { formatAuditTime, formatBusinessDayAndDate, qty } from "../qc-format";
import { batchText } from "../incoming/prints/lot-document";

/** QC took the document back, before or after the receipt. */
export const isTakenBack = ({ status }: ResponseQCPenyerahanDTO): boolean => status === "CANCELLED" || status === "REVERSED";
/** The warehouse answered, so each line has its received quantity. */
export const hasReceipt = ({ items }: ResponseQCPenyerahanDTO): boolean => (items ?? []).some((line) => line.received_qty !== null);
export const receiverLabel = ({ status }: ResponseQCPenyerahanDTO): string => (status === "REJECTED" ? "Ditolak oleh" : "Diterima oleh");

/** The document of one Penyerahan (BR18) in the layout of form FRM-QC-10. One that was taken back prints with the watermark "DIBATALKAN". */
export function buildPenyerahanDocument(document: ResponseQCPenyerahanDTO): PrintDocumentOptions {
  const reversed = isTakenBack(document);
  const received = hasReceipt(document);
  const lines = document.items ?? [];
  const toFG = lines.some((line) => line.fg !== null);
  const { day, date } = formatBusinessDayAndDate(document.occurred_on);
  return {
    title: "Serah Terima Barang QC",
    orientation: "portrait",
    documentNumber: document.handover_number,
    status: PENYERAHAN_STATUS[document.status].label,
    watermark: reversed ? "DIBATALKAN" : null,
    // The form asks for a division and a subject. ERP knows the warehouse, and a Penyerahan carries only released goods (BR13).
    fields: [
      { label: "Hari / Tanggal", value: `${day}, ${date}` },
      { label: "Dari", value: "QC Incoming" },
      { label: "Kepada", value: document.destination_warehouse.name },
      { label: "Perihal", value: "Release (lolos QC)" },
      { label: "Gudang asal", value: document.source_warehouse.name },
      { label: "Diserahkan oleh", value: document.handed_over_by },
      ...(document.received_by ? [{ label: receiverLabel(document), value: `${document.received_by} (${formatAuditTime(document.received_at)})` }] : []),
      ...(document.difference_reason ? [{ label: "Alasan selisih", value: document.difference_reason }] : []),
      ...(reversed ? [
        { label: "Dibatalkan oleh", value: `${document.reversed_by ?? "—"} (${formatAuditTime(document.reversed_at)})` },
        { label: "Alasan batal", value: document.reverse_reason },
      ] : []),
    ],
    columns: [
      { key: "no", label: "No" }, { key: "code", label: "Kode Barang" }, { key: "name", label: "Nama Produk" }, ...(toFG ? [{ key: "fg", label: "Menjadi FG" }] : []),
      { key: "size", label: "Ukuran" }, { key: "qty", label: "Jumlah", align: "right" as const }, { key: "uom", label: "Satuan" }, { key: "note", label: "Keterangan", keepSpaces: true },
      ...(received ? [{ key: "received", label: "Diterima", align: "right" as const }] : []),
    ],
    rows: lines.map((line, index) => ({
      no: index + 1, code: line.rm.code, name: line.rm.name, ...(toFG && { fg: line.fg ? `${line.fg.code} ${line.fg.name}` : "—" }),
      // ERP has no size of a raw material: the cell stays empty to fill in by hand.
      size: null, qty: formatQuantity(line.qty), uom: line.rm.uom,
      note: [`Lot ${line.lot.lot_code}`, line.lot.supplier_batch && `Batch ${batchText(line.lot.supplier_batch, line.lot.supplier_batch_internal)}`, line.po.po_number && `PO ${line.po.po_number}`].filter(Boolean).join(" · "),
      ...(received && { received: formatQuantity(line.received_qty ?? 0) }),
    })),
    statement: "Barang tersebut telah diperiksa bersama dan diterima oleh pihak penerima dalam jumlah sesuai rincian di atas untuk diproses lebih lanjut. Demikian form serah terima ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.",
    signatures: [
      { title: "Yang Menyerahkan,", role: "QC", name: null, detail: document.handed_over_by },
      { title: "Yang Menerima,", role: "Divisi: ........................", name: null, detail: document.received_by },
    ],
  };
}

export const renderPenyerahanPrint = (document: ResponseQCPenyerahanDTO): string => renderDocumentPrintHtml(buildPenyerahanDocument(document));

/** "982 Pcs", or one sum per unit: the goods that the warehouse received, or that still wait for it. A reversal gives them back. */
export function returnedText(document: ResponseQCPenyerahanDTO): string {
  const sums = new Map<string | null, number>();
  for (const { rm, qty: sent, received_qty } of document.items ?? []) sums.set(rm.uom, (sums.get(rm.uom) ?? 0) + (received_qty ?? sent));
  return [...sums].map(([uom, value]) => qty(value, uom)).join(" dan ");
}
