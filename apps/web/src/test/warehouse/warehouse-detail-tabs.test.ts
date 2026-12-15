import { describe, expect, it } from "vitest";
import {
    WarehouseDetailTabSchema,
    resolveWarehouseDetailTab,
    visibleWarehouseDetailTabs,
} from "@/features/warehouse/warehouse-detail-tabs";

const FULL = { stockRead: true, transferRead: true, opnameRead: true };
const ACTIVE_STANDARD = { stock_role: "STANDARD" as const, deleted_at: null };

describe("visibleWarehouseDetailTabs", () => {
    it("shows every tab for an active STANDARD Warehouse with every read key", () => {
        expect(visibleWarehouseDetailTabs(ACTIVE_STANDARD, FULL)).toEqual(["stock", "transfer", "opname", "network", "info"]);
    });

    it("hides Stok without warehouse:stock:read and Transfer without the transfer read key", () => {
        expect(visibleWarehouseDetailTabs(ACTIVE_STANDARD, { stockRead: false, transferRead: false, opnameRead: false })).toEqual(["network", "info"]);
    });

    it("hides Transfer for a QC_INCOMING Warehouse (BR50)", () => {
        expect(visibleWarehouseDetailTabs({ stock_role: "QC_INCOMING", deleted_at: null }, FULL)).not.toContain("transfer");
    });

    it("keeps only master data tabs for a Warehouse in the trash", () => {
        expect(visibleWarehouseDetailTabs({ ...ACTIVE_STANDARD, deleted_at: new Date("2026-01-03") }, FULL)).toEqual(["network", "info"]);
    });

    // AC29: the tab Stock Opname is shown for a STANDARD, active Warehouse with warehouse:opname:read.
    it("shows the tab Stock Opname between Transfer Stok and Jaringan Pasokan (AC29)", () => {
        const tabs = visibleWarehouseDetailTabs(ACTIVE_STANDARD, FULL);
        expect(tabs.indexOf("opname")).toBe(tabs.indexOf("transfer") + 1);
        expect(tabs.indexOf("network")).toBe(tabs.indexOf("opname") + 1);
    });

    it("hides the tab Stock Opname for a Warehouse in the trash (AC29, Kandangan)", () => {
        expect(visibleWarehouseDetailTabs({ ...ACTIVE_STANDARD, deleted_at: new Date("2026-01-03") }, FULL)).not.toContain("opname");
    });

    it("shows the tab Stock Opname for a QC_INCOMING Warehouse (AC63, BR49)", () => {
        expect(visibleWarehouseDetailTabs({ stock_role: "QC_INCOMING", deleted_at: null }, FULL)).toEqual(["stock", "opname", "network", "info"]);
    });

    it("hides the tab Stock Opname for a QC_INCOMING Warehouse in the trash", () => {
        expect(visibleWarehouseDetailTabs({ stock_role: "QC_INCOMING", deleted_at: new Date("2026-01-03") }, FULL)).not.toContain("opname");
    });

    it("hides the tab Stock Opname without warehouse:opname:read (AC29)", () => {
        expect(visibleWarehouseDetailTabs(ACTIVE_STANDARD, { ...FULL, opnameRead: false })).not.toContain("opname");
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
        expect(WarehouseDetailTabSchema.parse("opname")).toBe("opname");
        expect(WarehouseDetailTabSchema.parse("bogus")).toBeUndefined();
        expect(WarehouseDetailTabSchema.parse(undefined)).toBeUndefined();
    });
});
