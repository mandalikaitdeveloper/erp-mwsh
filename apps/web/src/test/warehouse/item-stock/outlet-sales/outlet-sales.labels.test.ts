import { describe, expect, it } from "vitest";
import {
    ItemStockSalesImportLineKindEnumSchema,
    ItemStockSalesImportStateEnumSchema,
    ItemStockSalesImportStatusEnumSchema,
} from "@erp/shared/enums";
import {
    OUTLET_SALES_KIND_LABEL,
    OUTLET_SALES_PREVIEW_RESULT_LABEL,
    OUTLET_SALES_STATE_LABEL,
    OUTLET_SALES_STATUS_LABEL,
} from "@/features/warehouse/item-stock/outlet-sales/outlet-sales.labels";

describe("the labels (ui.md S7g)", () => {
    it("names every status, kind, and state of the contract in Indonesian", () => {
        expect(OUTLET_SALES_STATUS_LABEL).toEqual({ POSTED: "Diposting", CANCELLED: "Dibatalkan" });
        expect(OUTLET_SALES_KIND_LABEL).toEqual({ SALE: "Penjualan", CUSTOMER_RETURN: "Retur Pelanggan" });
        expect(OUTLET_SALES_STATE_LABEL).toEqual({ QUEUED: "Menunggu", RUNNING: "Berjalan", DONE: "Selesai", FAILED: "Gagal" });
        expect(OUTLET_SALES_PREVIEW_RESULT_LABEL).toEqual({ VALID: "Valid", SKIPPED: "Dilewati", ERROR: "Error" });
        expect(Object.keys(OUTLET_SALES_STATUS_LABEL).sort()).toEqual([...ItemStockSalesImportStatusEnumSchema.options].sort());
        expect(Object.keys(OUTLET_SALES_KIND_LABEL).sort()).toEqual([...ItemStockSalesImportLineKindEnumSchema.options].sort());
        expect(Object.keys(OUTLET_SALES_STATE_LABEL).sort()).toEqual([...ItemStockSalesImportStateEnumSchema.options].sort());
    });
});
