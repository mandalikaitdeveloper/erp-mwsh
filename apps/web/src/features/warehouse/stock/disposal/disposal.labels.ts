import type { ItemStockDisposalStatusDTO } from "@erp/shared/enums";

export const DISPOSAL_STATUS_LABELS: Record<ItemStockDisposalStatusDTO, string> = {
    WAITING_APPROVAL: "Menunggu Persetujuan",
    APPROVED: "Disetujui",
    CANCELLED: "Dibatalkan",
};
