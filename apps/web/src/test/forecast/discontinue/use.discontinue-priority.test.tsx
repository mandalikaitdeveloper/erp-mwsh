/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { DiscontinueSearch } from "@/features/forecast/discontinue/discontinue-search.schema";

const navigateMock = vi.fn();
let searchState: DiscontinueSearch;
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import { parseDiscontinueSearch } from "@/features/forecast/discontinue/discontinue-search.schema";
import { toReportColumnIds } from "@/features/forecast/discontinue/discontinue-state";
import { useDiscontinueTableState } from "@/features/forecast/discontinue/use.discontinue";

const base: DiscontinueSearch = { tab: "material", month: 11, year: 2026, page: 3, take: 20, order: "asc" };

const lastSearch = (prev: DiscontinueSearch = searchState): DiscontinueSearch => {
    const call = navigateMock.mock.calls.at(-1)?.[0] as { search: (prev: DiscontinueSearch) => DiscontinueSearch };
    return call.search(prev);
};

afterEach(() => {
    vi.clearAllMocks();
});

// The Priority filter of the Discontinue material tab (ui.md → List state in the URL, AC3, BR2, P4-R4-F6).
describe("useDiscontinueTableState Priority filter", () => {
    it("reads priority from the URL and passes it to the material request", () => {
        searchState = parseDiscontinueSearch({ tab: "material", month: "11", year: "2026", priority: "PRIORITY" });

        const { result } = renderHook(() => useDiscontinueTableState());

        expect(result.current.priority).toBe("PRIORITY");
        expect(result.current.materialQuery).toMatchObject({ month: 11, year: 2026, priority: "PRIORITY" });
    });

    it("sends no priority when the URL has none", () => {
        searchState = base;

        const { result } = renderHook(() => useDiscontinueTableState());

        expect(result.current.priority).toBeUndefined();
        expect(result.current.materialQuery?.priority).toBeUndefined();
    });

    it("setPriority writes the URL param and resets the page to 1", () => {
        searchState = base;
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.setPriority("NON_PRIORITY"); });

        expect(lastSearch()).toEqual({ ...base, priority: "NON_PRIORITY", page: 1 });
    });

    it("setPriority with no value clears the filter and resets the page", () => {
        searchState = { ...base, priority: "PRIORITY" };
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.setPriority(undefined); });

        expect(lastSearch()).toEqual({ ...base, priority: undefined, page: 1 });
    });

    it("the reset clears priority and the search, and keeps the tab and the period", () => {
        searchState = { ...base, priority: "PRIORITY", search: "alkohol" };
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.resetFilters(); });

        expect(lastSearch()).toEqual({ ...base, priority: undefined, search: undefined, page: 1 });
    });

    it("a change of tab drops the filter, because the FG tab has no Priority", () => {
        searchState = { ...base, priority: "PRIORITY" };
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.setTab("fg"); });

        expect(lastSearch().priority).toBeUndefined();
    });

    it("the FG request never carries priority", () => {
        searchState = { ...base, tab: "fg", priority: "PRIORITY" };

        const { result } = renderHook(() => useDiscontinueTableState());

        expect(result.current.fgQuery).not.toHaveProperty("priority");
    });
});

describe("the report columns", () => {
    it("lists the Priority key of the contract by default and keeps it in a visible-column list", () => {
        expect(toReportColumnIds(undefined)).toContain("work_order_priority");
        expect(toReportColumnIds(["sku", "work_order_priority", "work_order"])).toEqual([
            "sku", "work_order_priority", "work_order_status", "work_order_quantity",
        ]);
    });
});
