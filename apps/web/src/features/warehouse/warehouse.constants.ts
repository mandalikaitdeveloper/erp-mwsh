import { type WarehouseStockRoleDTO, type WarehouseTypeDTO } from "@erp/shared";

export const WAREHOUSE_TYPE_LABELS: Record<WarehouseTypeDTO, string> = {
    FINISH_GOODS: "Finished Goods",
    RAW_MATERIAL: "Raw Material",
};

export const WAREHOUSE_STOCK_ROLE_LABELS: Record<WarehouseStockRoleDTO, string> = {
    STANDARD: "Standard",
    QC_INCOMING: "QC Incoming",
    IN_TRANSIT: "Dalam Perjalanan",
};

export const WAREHOUSE_STOCK_ROLE_OPTIONS: { value: WarehouseStockRoleDTO; label: string }[] = [
    { value: "STANDARD", label: "Standard" },
    { value: "QC_INCOMING", label: "QC Incoming" },
];

/** Badge text of a main Warehouse, by the type of its mark (supply ui.md → main mark, AC16). */
export const WAREHOUSE_MAIN_BADGE_LABELS: Record<WarehouseTypeDTO, string> = {
    FINISH_GOODS: "Gudang Utama FG",
    RAW_MATERIAL: "Gudang Utama RM",
};

/** Toast text for 409 WAREHOUSE_MAIN_LOCKED: the UI owns the wording (supply BR13, AC23). */
export const WAREHOUSE_MAIN_LOCKED_MESSAGE = "Pindahkan gudang utama dulu";
