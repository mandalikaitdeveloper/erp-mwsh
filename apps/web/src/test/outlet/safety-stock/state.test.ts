import { expect, it } from "vitest";
import { changeSafetyStockQuery, normalizeSafetyStockSearch, toSearchStrings, resetSafetyStockQuery } from "@/features/outlet/safety-stock/safety-stock-state";
import { DEFAULT_SAFETY_STOCK_PREFS } from "@/features/outlet/safety-stock/safety-stock-preferences";

it("URL values win over stored preferences; storage fills only what the URL omits", () => {
    const prefs = { service_level: 95, status: ["NEW_LAUNCHING"], include_others: false } as const;
    const query = normalizeSafetyStockSearch({ month: "11", year: "2026", service_level: "90" }, { ...prefs, status: [...prefs.status] });
    expect(query.service_level).toBe(90);
    expect(query.status).toEqual(["NEW_LAUNCHING"]);
    expect(query.include_others).toBe(false);
});

it("defaults to the current Jakarta period and fixed scope when the URL is empty", () => {
    const query = normalizeSafetyStockSearch({}, DEFAULT_SAFETY_STOCK_PREFS, new Date("2026-10-08T18:00:00Z"));
    expect(query).toMatchObject({ month: 10, year: 2026, page: 1, take: 50, service_level: 80, status: ["ACTIVE"], include_others: true, order: "asc" });
});

it("changing a filter resets pagination; the result is URL-string form for navigation", () => {
    const base = normalizeSafetyStockSearch({ month: "11", year: "2026", page: "4" }, DEFAULT_SAFETY_STOCK_PREFS);
    const next = changeSafetyStockQuery(base, { status: ["ACTIVE", "DISCONTINUE"] });
    expect(next.page).toBe("1");
    expect(next.status).toBe("ACTIVE,DISCONTINUE");
    expect(toSearchStrings(base)).toMatchObject({ month: "11", year: "2026", service_level: "80", status: "ACTIVE", include_others: "true" });
});

it("invalid URL values are rejected by the shared schema rather than silently used", () => {
    expect(() => normalizeSafetyStockSearch({ month: "11", year: "2026", service_level: "82" }, DEFAULT_SAFETY_STOCK_PREFS)).toThrow();
});

it("reset keeps the selected period and page size while clearing filters", () => {
    const query = normalizeSafetyStockSearch({ month: "2", year: "2025", take: "100", page: "4", search: "Parfum", outlet_code: "A", service_level: "95" }, DEFAULT_SAFETY_STOCK_PREFS);
    const reset = resetSafetyStockQuery(query);
    expect(reset).toMatchObject({ month: "2", year: "2025", take: "100", page: "1", service_level: "80" });
    expect(reset).not.toHaveProperty("search");
    expect(reset).not.toHaveProperty("outlet_code");
});

it("a URL take outside 1-500 falls back to 50 without a throw; take 500 stays (AC8, BR4)", () => {
    const now = new Date("2026-10-08T18:00:00Z");
    for (const take of ["9999", 9999, "0", 0, "-5", "abc", "501", "2.5"]) {
        expect(normalizeSafetyStockSearch({ take }, DEFAULT_SAFETY_STOCK_PREFS, now).take, String(take)).toBe(50);
    }
    expect(normalizeSafetyStockSearch({ take: "500" }, DEFAULT_SAFETY_STOCK_PREFS, now).take).toBe(500);
});
