/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const searchState = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    useSearch: () => searchState.value,
}));

import { useForecastTmpTableState } from "@/features/forecast/use.forecast-tmp";

describe("useForecastTmpTableState", () => {
    it("always asks for the temporary view", () => {
        searchState.value = {};
        const { result } = renderHook(() => useForecastTmpTableState());
        expect(result.current.queryParams.temporary_view).toBe(true);
    });

    it("sorts by SKU ascending by default", () => {
        searchState.value = {};
        const { result } = renderHook(() => useForecastTmpTableState());
        expect(result.current.sortBy).toBe("sku");
        expect(result.current.queryParams).toMatchObject({ sortBy: "sku", sortOrder: "asc" });
    });

    it("keeps the sort of the URL", () => {
        searchState.value = { sortBy: "name", sortOrder: "desc" };
        const { result } = renderHook(() => useForecastTmpTableState());
        expect(result.current.queryParams).toMatchObject({ sortBy: "name", sortOrder: "desc", temporary_view: true });
    });
});
