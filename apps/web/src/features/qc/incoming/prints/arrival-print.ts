import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { INCOMING_STATUS } from "@/features/qc/components/qc-labels";
import { formatBusinessDate, formatSjDate, formatSjNumberWithMark, qty } from "@/features/qc/qc-format";
import { batchText, signatureBox } from "./lot-document";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

/** The boxes that arrived: the Packing List of the lot, else the physical boxes of its last count. Null when neither is known. */
const lotBoxes = (lot: Lot): number | null =>
  lot.packing_lines?.length ? lot.packing_lines.reduce((sum, line) => sum + line.box_count, 0) : lot.total_box_count;

/**
 * Form FRM-QC-01 "Penerimaan Barang Datang": what arrived per item against the Surat Jalan (user decision 2026-12-19).
 * ERP has no department and no item type, so those stay empty to fill in by hand.
 */
export function buildArrivalDocument(incoming: ResponseQCIncomingDTO): PrintDocumentOptions {
  const items = incoming.items ?? [];
  const boxes = items.flatMap((item) => item.lots.map(lotBoxes)).filter((count): count is number => count !== null);
  return {
    title: "Penerimaan Barang Datang",
    orientation: "portrait",
    documentNumber: incoming.incoming_number,
    status: INCOMING_STATUS[incoming.status].label,
    watermark: incoming.status === "CANCELLED" ? "DIBATALKAN" : null,
    fields: [
      { label: "No. Surat Jalan", value: formatSjNumberWithMark(incoming.delivery_note_number, incoming.delivery_note_number_internal) },
      { label: "Tanggal Terbit", value: formatSjDate(incoming.delivery_note_date) },
      { label: "Department", value: "" },
      { label: "Total Carton", value: boxes.length > 0 ? formatQuantity(boxes.reduce((sum, count) => sum + count, 0)) : "" },
      { label: "Nomor PO", value: incoming.po.po_number },
      { label: "Supplier", value: incoming.supplier.name },
      { label: "Gudang QC", value: incoming.qc_warehouse.name },
      { label: "Tanggal tiba", value: incoming.received_on ? formatBusinessDate(incoming.received_on) : null },
      { label: "Catatan", value: incoming.notes },
    ],
    columns: [
      { key: "no", label: "No" }, { key: "kind", label: "Jenis" }, { key: "code", label: "Kode Barang" }, { key: "name", label: "Nama Barang" },
      { key: "qty", label: "Jumlah", align: "right" }, { key: "note", label: "Keterangan", keepSpaces: true }, { key: "actual", label: "Aktual Kedatangan", align: "right" },
    ],
    rows: items.map((item, index) => {
      // One entry per batch and mark: an internal X and a supplier batch "X (Tanpa batch supplier)" are two batches (BR60).
      const distinct = new Map(item.lots.flatMap(({ supplier_batch: batch, supplier_batch_internal: internal }) =>
        (batch === null ? [] : [[`${internal === true}:${batch}`, batchText(batch, internal)] as const])));
      const batches = [...distinct.values()];
      return {
        no: index + 1, kind: null, code: item.item.sku, name: item.item.name, qty: qty(item.delivery_note_qty, item.unit.name),
        note: batches.length > 0 ? `Batch ${batches.join(", ")}` : null, actual: qty(item.received_qty, item.unit.name),
      };
    }),
    signatures: [signatureBox("Dibuat Oleh", "Quality Control"), signatureBox("Diverifikasi Oleh", "Inventory Control Staff"), signatureBox("Diketahui Oleh", "FAT")],
  };
}

export const renderArrivalPrint = (incoming: ResponseQCIncomingDTO): string => renderDocumentPrintHtml(buildArrivalDocument(incoming));
