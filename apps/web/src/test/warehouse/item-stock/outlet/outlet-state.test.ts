import { describe, expect, it } from "vitest";
import {
    applyOutletCardSearchPatch,
    applyOutletSearchPatch,
    outletReportFiltersOf,
    toOutletCardQuery,
    toOutletListQuery,
    validateOutletCardSearch,
    validateOutletItemStockSearch,
} from "@/features/warehouse/item-stock/outlet/outlet-state";

describe("validateOutletItemStockSearch", () => {
    it("falls back to the defaults of an empty URL and keeps no filter keys", () => {
        expect(validateOutletItemStockSearch({})).toEqual(expect.objectContaining({ tab: "daftar", page: 1, take: 25, search: undefined, outlet: undefined }));
    });

    it("drops an invalid field alone and keeps its valid sibling", () => {
        const search = validateOutletItemStockSearch({ page: "x", outlet: "otl-tp", tab: "unknown" });
        expect(search).toEqual(expect.objectContaining({ page: 1, outlet: "otl-tp", tab: "daftar" }));
    });

    it("reads a number-like outlet slug as text", () => {
        expect(validateOutletItemStockSearch({ outlet: 30 }).outlet).toBe("30");
    });
});

describe("outlet list state", () => {
    it("maps the URL to the list query without the tab and without undefined keys", () => {
        const search = validateOutletItemStockSearch({ search: "GOR", outlet: "otl-tp", page: 2, take: 50 });
        expect(toOutletListQuery(search)).toEqual({ search: "GOR", outlet: "otl-tp", page: 2, take: 50 });
        expect(Object.keys(toOutletListQuery(validateOutletItemStockSearch({})))).toEqual(["page", "take"]);
    });

    it("maps the URL to the report filters of the view: no page and no take (BR36)", () => {
        const search = validateOutletItemStockSearch({ search: "GOR", outlet: "otl-tp", page: 2 });
        expect(outletReportFiltersOf(search)).toEqual({ search: "GOR", outlet: "otl-tp" });
    });

    it("removes a key when its patch value is undefined", () => {
        const prev = validateOutletItemStockSearch({ outlet: "otl-tp", page: 3 });
        const next = applyOutletSearchPatch(prev, { outlet: undefined, page: 1 });
        expect("outlet" in next).toBe(false);
        expect(next.page).toBe(1);
    });
});

describe("outlet card state", () => {
    it("defaults to GOOD and keeps the outlet of the URL", () => {
        const search = validateOutletCardSearch({ outlet: "otl-tp" });
        expect(search).toEqual(expect.objectContaining({ outlet: "otl-tp", stock_condition: "GOOD", page: 1 }));
    });

    it("refuses a condition other than GOOD or RETURN", () => {
        expect(validateOutletCardSearch({ outlet: "otl-tp", stock_condition: "REJECT" }).stock_condition).toBe("GOOD");
    });

    it("sends the outlet and both months to the API", () => {
        const query = toOutletCardQuery(validateOutletCardSearch({ outlet: "otl-tp", stock_condition: "RETURN", period_month: "2026-11" }));
        expect(query).toEqual({ outlet: "otl-tp", stock_condition: "RETURN", period_month: "2026-11", period_month_to: "2026-11", page: 1, take: 25 });
    });

    it("a filter patch returns the page to 1", () => {
        const prev = validateOutletCardSearch({ outlet: "otl-tp", page: 4 });
        expect(applyOutletCardSearchPatch(prev, { stock_condition: "RETURN" }).page).toBe(1);
    });
});
