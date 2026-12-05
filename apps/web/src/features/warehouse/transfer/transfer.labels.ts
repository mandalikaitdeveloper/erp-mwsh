import type { StockTransferStatusDTO, StockTransferResolutionKindDTO, StockTransferResolutionStatusDTO } from "@erp/shared/enums";
import type { StockTransferPrintKindEnumDTO, StockTransferListViewEnumDTO, StockTransferConditionEnumDTO, StockTransferLocationReferenceDTO, ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import type { StockTransferReceiptStatusDTO } from "@erp/shared/enums";

export const transferStatusLabels: Record<StockTransferStatusDTO, string> = {
  DRAFT: "Draf",
  PACKING_LIST: "Packing List",
  PREPARED: "Disiapkan",
  PENDING_SEND_APPROVAL: "Menunggu Persetujuan Kirim",
  READY_TO_SEND: "Siap Kirim",
  IN_TRANSIT: "Dalam Perjalanan",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
};

export const transferStatusClasses: Record<StockTransferStatusDTO, string> = {
  DRAFT: "border-border bg-muted text-muted-foreground",
  PACKING_LIST: "border-info/30 bg-info/10 text-info",
  PREPARED: "border-info/30 bg-info/10 text-info",
  PENDING_SEND_APPROVAL: "border-warning/30 bg-warning/10 text-warning",
  READY_TO_SEND: "border-success/30 bg-success/10 text-success",
  IN_TRANSIT: "border-primary/30 bg-primary/10 text-primary",
  COMPLETED: "border-success/30 bg-success/10 text-success",
  CANCELLED: "border-destructive/30 bg-destructive/10 text-destructive",
};

// The "Ditahan" pill of a transfer held by an opname shortage (BR61): the list row and the detail header share it.
export const transferHeldClasses = "border-warning/30 bg-warning/10 text-warning";

export const transferStatusGroupLabels: Record<StockTransferListViewEnumDTO | "all", string> = {
  my_tasks: "Perlu Tindakan Saya",
  all: "Semua",
  draft: "Draf",
  preparing: "Disiapkan",
  pending_approval: "Menunggu Persetujuan",
  ready_to_send: "Siap Kirim",
  in_transit: "Dalam Perjalanan",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export const transferConditionLabels: Record<StockTransferConditionEnumDTO, string> = { GOOD: "Good", REJECT: "Reject", RETURN: "Return" };
/**
 * The name of one end of a transfer. An outlet end carries the label "(Outlet)" after its name (ui.md S7f, BR77).
 * A response without a location end (a LEGACY document) falls back to the Warehouse reference.
 */
export function transferEndName(end: StockTransferLocationReferenceDTO | undefined, warehouse: { name: string }): string {
  const name = end?.name ?? warehouse.name;
  return end?.kind === "OUTLET" ? `${name} (Outlet)` : name;
}

export const transferEntityLabels: Record<ResponseStockTransferDTO["entity_type"], string> = { RM: "Raw Material", FG: "Finish Good" };
export const transferPrintLabels: Record<StockTransferPrintKindEnumDTO, string> = {
  PACKING_LIST: "Packing List",
  DELIVERY_NOTE: "Surat Jalan Transfer",
  RECEIPT_PROOF: "Bukti Penerimaan",
  DIFFERENCE_REPORT: "Berita Acara Selisih",
};
export const transferReceiptStatusLabels: Record<StockTransferReceiptStatusDTO, string> = {
  PENDING_APPROVAL: "Menunggu Persetujuan",
  ACCEPTED: "Diterima",
  REJECTED: "Ditolak",
};
export const transferResolutionKindLabels: Record<StockTransferResolutionKindDTO, string> = { RETURN: "Retur", LOSS: "Kehilangan" };
export const transferResolutionStatusLabels: Record<StockTransferResolutionStatusDTO, string> = {
  PENDING: "Menunggu Tindakan",
  DONE: "Selesai",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};

export const transferEventActionLabels: Record<string, string> = {
  RESERVATION_REDUCED: "Reservasi dikurangi",
  CREATE: "Transfer dibuat", EDIT: "Transfer diubah", SUBMIT: "Transfer diajukan",
  PREPARE: "Persiapan disimpan", REQUEST_SEND: "Persetujuan kirim diajukan",
  APPROVE_SEND: "Pengiriman disetujui", REJECT_SEND: "Pengiriman ditolak",
  SEND: "Transfer dikirim", CANCEL: "Transfer dibatalkan", RECEIPT_SAVE: "Penerimaan dicatat",
  RECEIPT_APPROVE: "Penerimaan disetujui", RECEIPT_REJECT: "Penerimaan ditolak",
  RESOLUTION_RECORD: "Penyelesaian selisih dicatat", RETURN_CONFIRM: "Barang kembali dikonfirmasi",
  LOSS_APPROVE: "Kehilangan disetujui", LOSS_REJECT: "Kehilangan ditolak", RESOLUTION_CANCEL: "Penyelesaian dibatalkan",
};

export function formatTransferEventAction(action: string): string {
  return transferEventActionLabels[action] ?? "Perubahan transfer";
}
