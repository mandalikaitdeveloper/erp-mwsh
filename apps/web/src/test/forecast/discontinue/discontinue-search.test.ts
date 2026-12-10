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
            "rm_code", "rm_name", "uom", "stock", "in_qc", "open_po", "total_need", "recommendation", "work_order_status", "work_order_quantity", "note",
        ]);
    });

    it("maps the Work Order column to its two report keys and drops screen-only columns", () => {
        expect(toReportColumnIds(["select", "rm_name", "work_order", "breakdown"])).toEqual(["rm_name", "work_order_status", "work_order_quantity"]);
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
