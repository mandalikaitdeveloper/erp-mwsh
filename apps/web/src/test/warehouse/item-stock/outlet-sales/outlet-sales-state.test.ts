import { describe, expect, it } from "vitest";
import { applyOutletSearchPatch, outletTabPatch, validateOutletItemStockSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import {
    toOutletSalesImportQuery,
    toOutletSalesLinesQuery,
    validateOutletSalesLinesSearch,
} from "@/features/warehouse/item-stock/outlet-sales/outlet-sales-state";

describe("outlet sales tab URL state (ui.md S7g, tab Impor Penjualan)", () => {
    it("accepts the tab sales-import and its filters", () => {
        const search = validateOutletItemStockSearch({ tab: "sales-import", sales_date_from: "2026-12-01", sales_date_to: "2026-12-05", status: "CANCELLED", outlet: "otl-tp" });
        expect(search).toMatchObject({ tab: "sales-import", sales_date_from: "2026-12-01", sales_date_to: "2026-12-05", status: "CANCELLED", outlet: "otl-tp", page: 1, take: 25 });
    });

    it("drops an invalid date and an unknown status, and keeps the valid siblings", () => {
        const search = validateOutletItemStockSearch({ tab: "sales-import", sales_date_from: "05-12-2026", status: "DELETED", outlet: "otl-tp" });
        expect(search.sales_date_from).toBeUndefined();
        expect(search.status).toBeUndefined();
        expect(search.outlet).toBe("otl-tp");
    });

    it("maps the search to the shared list query with dates as Date values", () => {
        const search = validateOutletItemStockSearch({ tab: "sales-import", sales_date_from: "2026-12-01", sales_date_to: "2026-12-05", status: "POSTED", outlet: "otl-tp", page: 2, take: 50 });
        const query = toOutletSalesImportQuery(search);
        expect(query.sales_date_from?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
        expect(query.sales_date_to?.toISOString()).toBe("2026-12-05T00:00:00.000Z");
        expect(query).toMatchObject({ status: "POSTED", outlet: "otl-tp", page: 2, take: 50 });
    });

    it("leaves an unset filter out of the query", () => {
        const query = toOutletSalesImportQuery(validateOutletItemStockSearch({ tab: "sales-import" }));
        expect(Object.keys(query).sort()).toEqual(["page", "take"]);
    });

    it("drops a reversed range instead of throwing", () => {
        const query = toOutletSalesImportQuery(validateOutletItemStockSearch({ tab: "sales-import", sales_date_from: "2026-12-05", sales_date_to: "2026-12-01", status: "POSTED" }));
        expect(query.sales_date_from).toBeUndefined();
        expect(query.sales_date_to).toBeUndefined();
        expect(query.status).toBe("POSTED");
    });

    it("clears the sales filters when the tab changes, and removes a cleared key from the URL", () => {
        const prev = validateOutletItemStockSearch({ tab: "sales-import", sales_date_from: "2026-12-01", sales_date_to: "2026-12-05", status: "POSTED" });
        const next = applyOutletSearchPatch(prev, outletTabPatch("daftar"));
        expect(next).toMatchObject({ tab: "daftar", page: 1 });
        expect("sales_date_from" in next).toBe(false);
        expect("status" in next).toBe(false);
    });
});

describe("import page lines URL state", () => {
    it("falls back to the defaults and keeps a digit-only outlet slug as text", () => {
        expect(validateOutletSalesLinesSearch({})).toMatchObject({ page: 1, take: 25 });
        expect(validateOutletSalesLinesSearch({ outlet: 30, search: "GOR" })).toMatchObject({ outlet: "30", search: "GOR" });
    });

    it("maps the search to the lines query without unset keys", () => {
        expect(toOutletSalesLinesQuery(validateOutletSalesLinesSearch({ search: "GOR", outlet: "otl-tp", page: 2 }))).toEqual({ search: "GOR", outlet: "otl-tp", page: 2, take: 25 });
        expect(toOutletSalesLinesQuery(validateOutletSalesLinesSearch({}))).toEqual({ page: 1, take: 25 });
    });
});
