import { expect, it } from "vitest";
import { safetyStockQueries, SAFETY_STOCK_QUERY_ROOT } from "@/features/outlet/safety-stock/safety-stock.queries";
import { normalizeSafetyStockSearch } from "@/features/outlet/safety-stock/safety-stock-state";
import { DEFAULT_SAFETY_STOCK_PREFS } from "@/features/outlet/safety-stock/safety-stock-preferences";

const query = normalizeSafetyStockSearch({ month: "11", year: "2026", outlet_code: "A" }, DEFAULT_SAFETY_STOCK_PREFS);

it("every key starts with the root and carries the account scope", () => {
    const detail = safetyStockQueries.detail("user-1", query).queryKey;
    expect(detail.slice(0, 2)).toEqual([...SAFETY_STOCK_QUERY_ROOT, "user-1"]);
    expect(safetyStockQueries.detail("user-2", query).queryKey).not.toEqual(detail);
    expect(safetyStockQueries.summary("user-1", query).queryKey.slice(0, 2)).toEqual([...SAFETY_STOCK_QUERY_ROOT, "user-1"]);
});

it("detail keys change with the outlet filter while summary keys do not", () => {
    const other = normalizeSafetyStockSearch({ month: "11", year: "2026", outlet_code: "B" }, DEFAULT_SAFETY_STOCK_PREFS);
    expect(safetyStockQueries.detail("u", query).queryKey).not.toEqual(safetyStockQueries.detail("u", other).queryKey);
    expect(safetyStockQueries.summary("u", query).queryKey).toEqual(safetyStockQueries.summary("u", other).queryKey);
});

it("detail and summary never share a cache entry", () => {
    expect(safetyStockQueries.detail("u", query).queryKey).not.toEqual(safetyStockQueries.summary("u", query).queryKey);
});
