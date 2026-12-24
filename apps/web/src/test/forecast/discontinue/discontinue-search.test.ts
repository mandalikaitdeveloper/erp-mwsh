import { describe, expect, it } from "vitest";
import { parseDiscontinueSearch } from "@/features/forecast/discontinue/discontinue-search.schema";
import { toFgQuery, toMaterialQuery, toReportColumnIds } from "@/features/forecast/discontinue/discontinue-state";

const NOW = new Date(2026, 10, 11);

describe("parseDiscontinueSearch", () => {
    it("defaults to the FG tab, the current period, page 1, and 20 rows", () => {
        expect(parseDiscontinueSearch({}, NOW)).toEqual({ tab: "fg", month: 11, year: 2026, page: 1, take: 20, order: "asc" });
    });

    it("keeps the values of the URL and reads numbers from strings", () => {
        const search = parseDiscontinueSearch({ tab: "material", month: "3", year: "2027", page: "2", take: "50", search: "alkohol", sortBy: "total_need", order: "desc" }, NOW);

        expect(search).toEqual({ tab: "material", month: 3, year: 2027, page: 2, take: 50, search: "alkohol", sortBy: "total_need", order: "desc" });
    });

    it("accepts the sort keys sku, name, total_need, and recommendation and refuses the removed code key", () => {
        for (const sortBy of ["sku", "name", "total_need", "recommendation"]) {
            expect(parseDiscontinueSearch({ sortBy }, NOW).sortBy).toBe(sortBy);
        }
        expect(() => parseDiscontinueSearch({ sortBy: "code" }, NOW)).toThrow();
    });

    it("sends the sku and name sort keys to the FG list and drops a material-only key", () => {
        expect(toFgQuery(parseDiscontinueSearch({ sortBy: "sku" }, NOW)).sortBy).toBe("sku");
        expect(toFgQuery(parseDiscontinueSearch({ sortBy: "name" }, NOW)).sortBy).toBe("name");
        expect(toFgQuery(parseDiscontinueSearch({ sortBy: "total_need" }, NOW)).sortBy).toBeUndefined();
        expect(toMaterialQuery(parseDiscontinueSearch({ sortBy: "recommendation" }, NOW)).sortBy).toBe("recommendation");
    });

    it("keeps a page size of 500, the largest DataTable choice", () => {
        expect(parseDiscontinueSearch({ take: "500" }, NOW).take).toBe(500);
    });

    it("refuses a month outside 1 to 12, an unknown tab, and a page size over 500", () => {
        expect(() => parseDiscontinueSearch({ month: "13" }, NOW)).toThrow();
        expect(() => parseDiscontinueSearch({ tab: "loss" }, NOW)).toThrow();
        expect(() => parseDiscontinueSearch({ take: "501" }, NOW)).toThrow();
    });
});

describe("toReportColumnIds", () => {
    it("exports every report column before the table reports its visible columns", () => {
        expect(toReportColumnIds(undefined)).toEqual([
            "sku", "name", "uom", "stock", "open_po", "total_need", "recommendation", "work_order_status", "work_order_quantity", "work_order_priority", "note",
        ]);
    });

    it("maps the Work Order column to its two report keys and drops screen-only columns and the removed in_qc key", () => {
        expect(toReportColumnIds(["select", "name", "in_qc", "work_order", "breakdown"])).toEqual(["name", "work_order_status", "work_order_quantity"]);
    });
});

describe("discontinue tab queries", () => {
    const search = parseDiscontinueSearch({ tab: "material", month: "3", year: "2027", page: "2", take: "50", search: "alkohol", sortBy: "total_need", order: "desc" }, NOW);

    it("sends every material sort key to the material list", () => {
        expect(toMaterialQuery(search)).toEqual({ month: 3, year: 2027, page: 2, take: 50, search: "alkohol", sortBy: "total_need", order: "desc" });
    });

    it("drops a sort key the FG list does not accept", () => {
        expect(toFgQuery(search)).toEqual({ month: 3, year: 2027, page: 2, take: 50, search: "alkohol", order: "desc" });
    });

    it("keeps a sort key the FG list accepts", () => {
        expect(toFgQuery({ ...search, sortBy: "name" })).toEqual({ month: 3, year: 2027, page: 2, take: 50, search: "alkohol", sortBy: "name", order: "desc" });
    });
});
