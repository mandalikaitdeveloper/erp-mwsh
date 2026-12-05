import { describe, expect, it } from "vitest";
import {
    applyOutletCardSearchPatch,
    applyOutletSearchPatch,
    outletReportFiltersOf,
    outletTabPatch,
    toOutletCardQuery,
    toOutletListQuery,
    toOutletTransferQuery,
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

describe("tab Transfer state (BR77, BR78)", () => {
    it("reads the tab, the direction, and the status group; an invalid value falls back alone", () => {
        const search = validateOutletItemStockSearch({ tab: "transfer", direction: "RETURN", status_group: "in_transit", outlet: "otl-tp" });
        expect(search).toEqual(expect.objectContaining({ tab: "transfer", direction: "RETURN", status_group: "in_transit", outlet: "otl-tp" }));
        expect(validateOutletItemStockSearch({ tab: "transfer", direction: "SIDEWAYS", status_group: "nope" })).toEqual(expect.objectContaining({ tab: "transfer", direction: undefined, status_group: undefined }));
    });

    it("maps the URL to the transfer list query: outlet, direction, status group, search, and the window", () => {
        const search = validateOutletItemStockSearch({ tab: "transfer", search: "TRF", outlet: "otl-tp", direction: "SHIPMENT", status_group: "in_transit", page: 2 });
        expect(toOutletTransferQuery(search)).toEqual({ search: "TRF", outlet: "otl-tp", direction: "SHIPMENT", status_group: "in_transit", page: 2, take: 25, has_outlet_end: true });
        expect(toOutletTransferQuery(validateOutletItemStockSearch({ tab: "transfer" }))).toEqual({ page: 1, take: 25, has_outlet_end: true });
    });

    it("always asks for the transfers with an outlet end, with or without a filter (G1)", () => {
        expect(toOutletTransferQuery(validateOutletItemStockSearch({ tab: "transfer", outlet: "otl-tp" })).has_outlet_end).toBe(true);
        expect(toOutletTransferQuery(validateOutletItemStockSearch({ tab: "transfer", direction: "RETURN" })).has_outlet_end).toBe(true);
        expect(toOutletTransferQuery(validateOutletItemStockSearch({ tab: "transfer" })).has_outlet_end).toBe(true);
    });

    it("clears the filters of the other tab when the tab changes", () => {
        const prev = validateOutletItemStockSearch({ search: "GOR", outlet: "otl-tp", page: 3 });
        const next = applyOutletSearchPatch(prev, outletTabPatch("transfer"));
        expect(next).toEqual(expect.objectContaining({ tab: "transfer", page: 1 }));
        for (const key of ["search", "outlet", "direction", "status_group"]) expect(key in next).toBe(false);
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
