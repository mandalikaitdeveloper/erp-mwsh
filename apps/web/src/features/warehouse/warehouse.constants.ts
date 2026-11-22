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
