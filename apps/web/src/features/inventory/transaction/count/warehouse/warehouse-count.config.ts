import type { WarehouseCountEntityTypeDTO } from "./warehouse-count.schema";

// Per-entity presentation config. The unified /count/warehouse module serves both
// FG and RM; the two routes (/inventory/count/fg, /inventory/count/rm) render the
// same components with the matching config.
export type WarehouseCountEntityConfig = {
    entityType: WarehouseCountEntityTypeDTO;
    pageTitle: string;           // "Opname FG"
    subtitle: string;            // header descriptor
    entityNoun: string;          // "FG" / "RM"
    entityNounLong: string;      // "Produk Finished Good" / "Bahan Baku"
    warehouseType: "FINISH_GOODS" | "RAW_MATERIAL";
    routePath: string;           // "/inventory/count/fg"
    routeId: string;             // "/(application)/inventory/count/fg/"
    qtyUnitLabel: string;        // "PCS" / "UNIT"
};

export const WAREHOUSE_COUNT_CONFIG: Record<WarehouseCountEntityTypeDTO, WarehouseCountEntityConfig> = {
    FG: {
        entityType: "FG",
        pageTitle: "Opname FG",
        subtitle: "Stock Opname Finished Goods",
        entityNoun: "FG",
        entityNounLong: "Produk Finished Good",
        warehouseType: "FINISH_GOODS",
        routePath: "/inventory/count/fg",
        routeId: "/(application)/inventory/count/fg/",
        qtyUnitLabel: "PCS",
    },
    RM: {
        entityType: "RM",
        pageTitle: "Opname RM",
        subtitle: "Stock Opname Bahan Baku",
        entityNoun: "RM",
        entityNounLong: "Bahan Baku",
        warehouseType: "RAW_MATERIAL",
        routePath: "/inventory/count/rm",
        routeId: "/(application)/inventory/count/rm/",
        qtyUnitLabel: "UNIT",
    },
};
