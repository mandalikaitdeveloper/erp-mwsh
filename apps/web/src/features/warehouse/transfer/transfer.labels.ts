import type { StockTransferStatusDTO, StockTransferResolutionKindDTO, StockTransferResolutionStatusDTO } from "@erp/shared/enums";
import type { StockTransferPrintKindEnumDTO, StockTransferStatusGroupEnumDTO, StockTransferConditionEnumDTO } from "@erp/shared/warehouse/transfer/transfer.schema";

export const transferStatusLabels: Record<StockTransferStatusDTO, string> = {
  DRAFT: "Draft",
  PACKING_LIST: "Daftar Muat",
  PREPARED: "Disiapkan",
  PENDING_SEND_APPROVAL: "Menunggu Persetujuan Kirim",
  READY_TO_SEND: "Siap Kirim",
  IN_TRANSIT: "Dalam Perjalanan",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
};

export const transferStatusGroupLabels: Record<StockTransferStatusGroupEnumDTO | "all", string> = {
  all: "Semua",
  draft: "Draft",
  preparing: "Disiapkan",
  pending_approval: "Menunggu Persetujuan",
  ready_to_send: "Siap Kirim",
  in_transit: "Dalam Perjalanan",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export const transferConditionLabels: Record<StockTransferConditionEnumDTO, string> = { GOOD: "Baik", REJECT: "Reject" };
export const transferEntityLabels = { RM: "Raw Material", FG: "Finish Good" } as const;
export const transferPrintLabels: Record<StockTransferPrintKindEnumDTO, string> = {
  PACKING_LIST: "Daftar Muat",
  DELIVERY_NOTE: "Surat Jalan Transfer",
  RECEIPT_PROOF: "Bukti Penerimaan",
  DIFFERENCE_REPORT: "Berita Acara Selisih",
};
export const transferResolutionKindLabels: Record<StockTransferResolutionKindDTO, string> = { RETURN: "Retur", LOSS: "Kehilangan" };
export const transferResolutionStatusLabels: Record<StockTransferResolutionStatusDTO, string> = {
  PENDING: "Menunggu Tindakan",
  DONE: "Selesai",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};
