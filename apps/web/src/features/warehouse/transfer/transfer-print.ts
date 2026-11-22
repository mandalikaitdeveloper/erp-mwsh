import type { ResponseStockTransferPrintDataDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { formatWib } from "@/lib/utils";
import { transferConditionLabels, transferEntityLabels, transferPrintLabels, transferResolutionKindLabels, transferResolutionStatusLabels, transferStatusLabels } from "./transfer.labels";

const roundQty = (quantity: number): number => Number(quantity.toFixed(2)) || 0;

export function buildTransferPrintDocument(data: ResponseStockTransferPrintDataDTO): PrintDocumentOptions {
  const { transfer } = data;
  const items = transfer.items ?? [];
  const rows = items.map((item, index) => ({
    no: index + 1,
    item: `${item.item.code ?? ""} ${item.item.name}`.trim(),
    condition: transferConditionLabels[item.stock_condition],
    requested: item.requested_qty,
    prepared: item.prepared_qty,
    sent: item.sent_qty,
    received: item.received_qty,
    returned: item.returned_qty,
    lost: item.lost_qty,
    difference: item.free_qty,
  }));
  const kindLabel = transferPrintLabels[data.kind];
  const columns = data.kind === "DIFFERENCE_REPORT"
    ? [{ key: "item", label: "Barang" }, { key: "sent", label: "Dikirim", align: "right" as const }, { key: "received", label: "Diterima", align: "right" as const }, { key: "returned", label: "Dikembalikan", align: "right" as const }, { key: "lost", label: "Hilang", align: "right" as const }, { key: "difference", label: "Selisih terbuka", align: "right" as const }, { key: "kind", label: "Penyelesaian" }, { key: "qty", label: "Jumlah", align: "right" as const }, { key: "reason", label: "Alasan" }, { key: "status", label: "Status" }]
    : data.kind === "PACKING_LIST"
      ? [{ key: "no", label: "No", align: "right" as const }, { key: "item", label: "Barang" }, { key: "condition", label: "Kondisi" }, { key: "requested", label: "Diminta", align: "right" as const }, { key: "prepared", label: "Disiapkan", align: "right" as const }]
      : [{ key: "no", label: "No", align: "right" as const }, { key: "item", label: "Barang" }, { key: "condition", label: "Kondisi" }, { key: "sent", label: "Dikirim", align: "right" as const }];
  if (data.kind === "RECEIPT_PROOF") {
    const receiptRows = data.receipt.items.map((receiptItem) => {
      const transferItem = items.find((item) => item.id === receiptItem.line_id);
      return { no: transferItem?.item.code ?? "—", item: transferItem?.item.name ?? "—", condition: transferItem ? transferConditionLabels[transferItem.stock_condition] : "—", sent: transferItem?.sent_qty ?? 0, qty: receiptItem.qty, difference: transferItem?.free_qty ?? 0 };
    });
    return {
      title: kindLabel, documentNumber: transfer.document_number, status: transferStatusLabels[transfer.status],
      fields: [{ label: "Gudang asal", value: transfer.source_warehouse.name }, { label: "Gudang tujuan", value: transfer.destination_warehouse.name }, { label: "Diperiksa oleh", value: data.receipt.checked_by.name }, { label: "Tanggal", value: formatWib(data.receipt.created_at) }, { label: "Jenis", value: transferEntityLabels[transfer.entity_type] }],
      columns: [{ key: "no", label: "Kode" }, { key: "item", label: "Barang" }, { key: "condition", label: "Kondisi" }, { key: "sent", label: "Dikirim", align: "right" }, { key: "qty", label: "Jumlah diterima", align: "right" }, { key: "difference", label: "Sisa", align: "right" }], rows: receiptRows,
      signatures: [{ title: "Diperiksa oleh", name: data.receipt.checked_by.name, role: "Petugas gudang tujuan", detail: data.receipt.checked_by.email }], generatedAt: new Date(data.generated_at),
    };
  }
  const printRows = data.kind === "DIFFERENCE_REPORT"
    ? [...data.resolutions.map((resolution) => ({
      item: items.find((item) => item.id === resolution.line_id)?.item.name ?? "—",
      sent: "—",
      received: "—",
      returned: "—",
      lost: "—",
      difference: "—",
      kind: transferResolutionKindLabels[resolution.kind],
      qty: roundQty(resolution.qty),
      reason: resolution.reason,
      status: transferResolutionStatusLabels[resolution.status],
    })), ...items.flatMap((item) => {
      const difference = roundQty(item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty);
      const pendingResolutionQty = roundQty(data.resolutions
        .filter((resolution) => resolution.line_id === item.id && resolution.status === "PENDING")
        .reduce((total, resolution) => total + resolution.qty, 0));
      const pendingReceiptQty = roundQty(item.pending_qty - pendingResolutionQty);
      const pendingReceiptRow = pendingReceiptQty > 0
        ? [{ item: item.item.name, sent: roundQty(item.sent_qty), received: roundQty(item.received_qty), returned: roundQty(item.returned_qty), lost: roundQty(item.lost_qty), difference, kind: "Menunggu persetujuan penerimaan", qty: pendingReceiptQty, reason: "—", status: "Menunggu Persetujuan" }]
        : [];
      const openDifferenceRow = item.free_qty > 0
        ? [{ item: item.item.name, sent: roundQty(item.sent_qty), received: roundQty(item.received_qty), returned: roundQty(item.returned_qty), lost: roundQty(item.lost_qty), difference, kind: "Belum ditindaklanjuti", qty: roundQty(item.free_qty), reason: "—", status: "Terbuka" }]
        : [];
      return [...pendingReceiptRow, ...openDifferenceRow];
    })]
    : rows;
  const finalRows = data.kind === "DIFFERENCE_REPORT" && printRows.length === 0
    ? [{ item: "Tidak ada selisih terbuka", sent: "—", received: "—", returned: "—", lost: "—", difference: "—", kind: "—", qty: "—", reason: "—", status: "—" }]
    : printRows;
  return {
    title: kindLabel, documentNumber: transfer.document_number, status: transferStatusLabels[transfer.status],
    fields: [{ label: "Gudang asal", value: transfer.source_warehouse.name }, { label: "Gudang tujuan", value: transfer.destination_warehouse.name }, { label: "Jenis", value: transferEntityLabels[transfer.entity_type] }, { label: "Dibuat oleh", value: transfer.created_by }, { label: "Tanggal dibuat", value: formatWib(transfer.created_at) }, { label: "Dikirim oleh", value: transfer.sent_by?.name ?? "—" }, { label: "Tanggal kirim", value: transfer.sent_at ? formatWib(transfer.sent_at) : "—" }, { label: "Catatan", value: transfer.notes }],
    columns, rows: finalRows,
    signatures: [{ title: "Disiapkan oleh", name: transfer.sent_by?.name ?? null, role: "Petugas gudang", detail: transfer.sent_by?.email ?? null }, { title: "Diterima oleh", name: null, role: "Petugas gudang tujuan", detail: null }], generatedAt: new Date(data.generated_at),
  };
}

export const renderTransferPrintHtml = (data: ResponseStockTransferPrintDataDTO): string => renderDocumentPrintHtml(buildTransferPrintDocument(data));
