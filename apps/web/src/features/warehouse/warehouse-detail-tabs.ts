/** Page-only tab state of the Warehouse object page; it is not part of the API contract. */
import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

export const WAREHOUSE_DETAIL_TABS = ["stock", "transfer", "opname", "network", "info"] as const;
export type WarehouseDetailTab = (typeof WAREHOUSE_DETAIL_TABS)[number];

// An unknown `tab` value in the URL falls back to the first visible tab.
export const WarehouseDetailTabSchema = z.enum(WAREHOUSE_DETAIL_TABS).optional().catch(undefined);

// F2: the history page of the tab Stock Opname. A value that is not a positive integer falls back to page 1.
export const OpnamePageSchema = zQueryNumber.pipe(z.number().int().min(1)).catch(1);

export const WAREHOUSE_DETAIL_TAB_LABELS: Record<WarehouseDetailTab, string> = {
    stock: "Stok",
    transfer: "Transfer Stok",
    opname: "Stock Opname",
    network: "Jaringan Pasokan",
    info: "Informasi",
};

export interface WarehouseDetailTabAccess {
    stockRead: boolean;
    transferRead: boolean;
    opnameRead: boolean;
}

type WarehouseTabFacts = Pick<ResponseWarehouseDTO, "stock_role" | "deleted_at">;

/** Tabs in display order. A Warehouse in the trash keeps only its master data. */
export function visibleWarehouseDetailTabs(warehouse: WarehouseTabFacts, access: WarehouseDetailTabAccess): WarehouseDetailTab[] {
    const isActive = warehouse.deleted_at == null;
    const isStandard = warehouse.stock_role === "STANDARD";
    return WAREHOUSE_DETAIL_TABS.filter((tab) => {
        if (tab === "stock") return isActive && access.stockRead;
        if (tab === "transfer") return isActive && isStandard && access.transferRead;
        // The QC Warehouse takes an opname too: it counts GOOD only (AC63, BR49).
        if (tab === "opname") return isActive && access.opnameRead;
        return true;
    });
}

/** The requested tab when it is visible, else the first visible tab. */
export function resolveWarehouseDetailTab(
    requested: WarehouseDetailTab | undefined,
    visible: readonly WarehouseDetailTab[],
): WarehouseDetailTab {
    return requested && visible.includes(requested) ? requested : (visible[0] ?? "info");
}
