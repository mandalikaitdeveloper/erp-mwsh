import type { StockTransferStatusDTO, StockTransferResolutionKindDTO, StockTransferResolutionStatusDTO } from "@erp/shared/enums";
import type { StockTransferPrintKindEnumDTO, StockTransferStatusGroupEnumDTO, StockTransferConditionEnumDTO, ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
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

export const transferStatusGroupLabels: Record<StockTransferStatusGroupEnumDTO | "all", string> = {
  all: "Semua",
  draft: "Draf",
  preparing: "Disiapkan",
  pending_approval: "Menunggu Persetujuan",
  ready_to_send: "Siap Kirim",
  in_transit: "Dalam Perjalanan",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export const transferConditionLabels: Record<StockTransferConditionEnumDTO, string> = { GOOD: "Baik", REJECT: "Reject" };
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
