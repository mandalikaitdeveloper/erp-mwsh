import type { ItemStockDisposalStatusDTO } from "@erp/shared/enums";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { ItemStockType } from "./disposal.service";

/** The route paths of one item type, as literals so that a typed `<Link to>` accepts them. */
export const DISPOSAL_PATHS = {
    fg: { stock: "/warehouse/stock/fg", list: "/warehouse/stock/fg/disposal", create: "/warehouse/stock/fg/disposal/new", document: "/warehouse/stock/fg/disposal/$slug", edit: "/warehouse/stock/fg/disposal/$slug/edit" },
    rm: { stock: "/warehouse/stock/rm", list: "/warehouse/stock/rm/disposal", create: "/warehouse/stock/rm/disposal/new", document: "/warehouse/stock/rm/disposal/$slug", edit: "/warehouse/stock/rm/disposal/$slug/edit" },
} as const;

/** The keys and the wording of one item type. The screens are the same for FG and RM (S4-2c, BR47). */
export const DISPOSAL_TYPE_CONFIG: Record<ItemStockType, { stockBack: string; dispose: PermissionKey; approve: PermissionKey; quantityMode: "numeric" | "decimal" }> = {
    fg: { stockBack: "Kembali ke Stok Finish Goods", dispose: PERMISSIONS.warehouse.itemStockFgDispose, approve: PERMISSIONS.warehouse.itemStockFgApproveDispose, quantityMode: "numeric" },
    rm: { stockBack: "Kembali ke Stok Raw Material", dispose: PERMISSIONS.warehouse.itemStockRmDispose, approve: PERMISSIONS.warehouse.itemStockRmApproveDispose, quantityMode: "decimal" },
};

export const DISPOSAL_STATUS_LABELS: Record<ItemStockDisposalStatusDTO, string> = {
    WAITING_APPROVAL: "Menunggu Persetujuan",
    APPROVED: "Disetujui",
    CANCELLED: "Dibatalkan",
};
