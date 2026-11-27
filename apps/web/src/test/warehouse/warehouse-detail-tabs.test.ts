import { describe, expect, it } from "vitest";
import {
    WarehouseDetailTabSchema,
    resolveWarehouseDetailTab,
    visibleWarehouseDetailTabs,
} from "@/features/warehouse/warehouse-detail-tabs";

const FULL = { stockRead: true, transferRead: true };
const ACTIVE_STANDARD = { stock_role: "STANDARD" as const, deleted_at: null };

describe("visibleWarehouseDetailTabs", () => {
    it("shows every tab for an active STANDARD Warehouse with both read keys", () => {
        expect(visibleWarehouseDetailTabs(ACTIVE_STANDARD, FULL)).toEqual(["stock", "transfer", "network", "info"]);
    });

    it("hides Stok without warehouse:stock:read and Transfer without the transfer read key", () => {
        expect(visibleWarehouseDetailTabs(ACTIVE_STANDARD, { stockRead: false, transferRead: false })).toEqual(["network", "info"]);
    });

    it("hides Transfer for a QC_INCOMING Warehouse", () => {
        expect(visibleWarehouseDetailTabs({ stock_role: "QC_INCOMING", deleted_at: null }, FULL)).toEqual(["stock", "network", "info"]);
    });

    it("keeps only master data tabs for a Warehouse in the trash", () => {
        expect(visibleWarehouseDetailTabs({ ...ACTIVE_STANDARD, deleted_at: new Date("2026-01-03") }, FULL)).toEqual(["network", "info"]);
    });
});

describe("resolveWarehouseDetailTab", () => {
    it("keeps a visible requested tab", () => {
        expect(resolveWarehouseDetailTab("network", ["stock", "network", "info"])).toBe("network");
    });

    it("falls back to the first visible tab for a missing or hidden tab", () => {
        expect(resolveWarehouseDetailTab(undefined, ["stock", "network", "info"])).toBe("stock");
        expect(resolveWarehouseDetailTab("transfer", ["network", "info"])).toBe("network");
    });
});

describe("WarehouseDetailTabSchema", () => {
    it("drops an unknown tab value from the URL", () => {
        expect(WarehouseDetailTabSchema.parse("transfer")).toBe("transfer");
        expect(WarehouseDetailTabSchema.parse("bogus")).toBeUndefined();
        expect(WarehouseDetailTabSchema.parse(undefined)).toBeUndefined();
    });
});
