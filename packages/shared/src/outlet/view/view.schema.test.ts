import { expect, test } from "bun:test";
import { QueryOutletViewSchema, ResponseOutletViewSchema } from "./view.schema.js";
import { PERMISSIONS, isValidPermissionKey } from "../../rbac/permissions.js";

test("view query validates URL numbers and calendar/period boundaries", () => {
    expect(QueryOutletViewSchema.parse({ month: "4", year: "2026" })).toEqual({ month: 4, year: 2026, page: 1, take: 25 });
    for (const bad of [{}, { month: 4, year: 2026, take: 501 }, { month: 4, year: 2026, take: 0 },{ month: 4, year: 2026, date: "2026-02-30" }, { month: 4, year: 2026, date: "2026-05-01" }]) {
        expect(QueryOutletViewSchema.safeParse(bad).success).toBe(false);
    }
    expect(QueryOutletViewSchema.parse({ month: 4, year: 2026, search: "  ", outlet_code: "" }).outlet_code).toBeUndefined();
});
test("BR3: the view query accepts take 500 and the response echoes it", () => {
    expect(QueryOutletViewSchema.parse({ month: "4", year: "2026", take: "500" }).take).toBe(500);
    expect(QueryOutletViewSchema.safeParse({ month: "4", year: "2026", page: "21", take: "500" }).success).toBe(false);
});
const key = JSON.stringify(["OUT", "2026-04-01"]);
const valid = () => ({
    kind: "SALES", month: 4, year: 2026, has_data: true, revision: "a".repeat(64),
    columns: [{ key, outlet_code: "OUT", outlet_name: null, date: "2026-04-01" }],
    rows: [{ product_code: "FG", product_name: null, values: { [key]: 0 } }],
    total: 1, page: 1, take: 25, query: { month: 4, year: 2026, page: 1, take: 25 },
    page_column_totals: { [key]: 0 }, filtered_total_quantity: 0,
    outlet_options: [{ code: "OUT", name: null }], product_options: [{ code: "FG", name: null }],
});
test("pivot response retains zero and rejects inconsistent snapshots/cell keys", () => {
    expect(ResponseOutletViewSchema.parse(valid()).rows[0]?.values[key]).toBe(0);
    const bad = [
        { ...valid(), has_data: false }, { ...valid(), revision: null },
        { ...valid(), columns: [...valid().columns, ...valid().columns] },
        { ...valid(), rows: [...valid().rows, ...valid().rows] },
        { ...valid(), rows: [{ product_code: "FG", product_name: null, values: { wrong: 1 } }] },
        { ...valid(), page_column_totals: {} },
        { ...valid(), rows: [{ product_code: "FG", product_name: null, values: { [key]: -1 } }] },
        { ...valid(), month: 5 }, { ...valid(), filtered_total_quantity: Infinity },
    ];
    for (const value of bad) expect(ResponseOutletViewSchema.safeParse(value).success).toBe(false);
});
test("read keys registered independently from uploads", () => {
    expect(PERMISSIONS.outlet.salesRead).toBe("outlet:sales:read");
    expect(PERMISSIONS.outlet.bardatRead).toBe("outlet:bardat:read");
    expect(isValidPermissionKey(PERMISSIONS.outlet.salesRead)).toBe(true);
    expect(isValidPermissionKey(PERMISSIONS.outlet.bardatRead)).toBe(true);
});
