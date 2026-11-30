/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toItemReportQuery, useItemListState } from "@/features/item/components/item-list-state";
import { validateItemListSearch } from "@/features/item/item-search";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  navigate: vi.fn(),
}));

// The router returns the search after the route's validateSearch, so the mock does the same.
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch(state.search),
  useNavigate: () => state.navigate,
}));

afterEach(() => {
  vi.clearAllMocks();
  state.search = {};
});

/** The search the hook sends to the router, applied to the current search. */
function nextSearchOf(prev: Record<string, unknown>): Record<string, unknown> {
  const call = state.navigate.mock.calls[0]?.[0] as { search: (value: Record<string, unknown>) => Record<string, unknown> };
  return call.search(prev);
}

describe("toItemReportQuery, the export body (BR12, BR11, BR25)", () => {
  it("sends the supplier filter and the Rencanakan Pembelian filter of an FG list (BR25)", () => {
    const search = validateItemListSearch({ supplier_slug: "pt-kaca-jaya", plan_purchase: "true", size: "30" });

    expect(toItemReportQuery(search, "fg")).toEqual({
      view: "main",
      supplier_slug: "pt-kaca-jaya",
      plan_purchase: true,
      size: 30,
      sortBy: "updated_at",
      sortOrder: "desc",
    });
  });

  it("sends the supplier filter of an RM list and never the FG-only plan filter (BR12)", () => {
    const search = validateItemListSearch({ supplier_slug: "pt-kaca-jaya", plan_purchase: "true" });
    const query = toItemReportQuery(search, "rm");

    expect(query).toEqual({ view: "main", supplier_slug: "pt-kaca-jaya", sortBy: "updated_at", sortOrder: "desc" });
    expect(query).not.toHaveProperty("plan_purchase");
  });

  it("keeps a digit-only supplier slug as text in the export body (BR12)", () => {
    const search = validateItemListSearch({ supplier_slug: 123 });

    expect(toItemReportQuery(search, "rm")).toMatchObject({ supplier_slug: "123" });
  });
});

describe("list state setters for the supplier and Rencanakan Pembelian filters (BR11, BR12)", () => {
  it("sets the supplier filter and opens page 1 (BR12)", () => {
    const { result } = renderHook(() => useItemListState("rm"));

    result.current.setSupplierSlug("pt-kaca-jaya");

    expect(nextSearchOf({ page: 3 })).toEqual({ page: 1, supplier_slug: "pt-kaca-jaya" });
  });

  it("clears the supplier filter for an empty slug (BR12)", () => {
    const { result } = renderHook(() => useItemListState("rm"));

    result.current.setSupplierSlug("");

    expect(nextSearchOf({ supplier_slug: "pt-kaca-jaya", page: 2 })).toEqual({ page: 1, supplier_slug: undefined });
  });

  it("keeps a digit-only supplier slug as text when it is set (BR12)", () => {
    const { result } = renderHook(() => useItemListState("rm"));

    result.current.setSupplierSlug("123");

    expect(nextSearchOf({})).toEqual({ page: 1, supplier_slug: "123" });
  });

  it("sets the Rencanakan Pembelian filter to Ya, Tidak, and Semua (BR11)", () => {
    const { result } = renderHook(() => useItemListState("fg"));

    result.current.setPlanPurchase(true);
    expect(nextSearchOf({ page: 2 })).toEqual({ page: 1, plan_purchase: true });

    state.navigate.mockClear();
    result.current.setPlanPurchase(false);
    expect(nextSearchOf({})).toEqual({ page: 1, plan_purchase: false });

    state.navigate.mockClear();
    result.current.setPlanPurchase(undefined);
    expect(nextSearchOf({ plan_purchase: false })).toEqual({ page: 1, plan_purchase: undefined });
  });
});

describe("applyFilters, the filter dialog draft (BR1, BR27)", () => {
  it("writes every filter value in one navigation and opens page 1 (BR1)", () => {
    const { result } = renderHook(() => useItemListState("fg"));

    result.current.applyFilters({ category_id: 1, unit_id: 2, is_others: true, gender: "WOMEN", size: 30 });

    expect(state.navigate).toHaveBeenCalledTimes(1);
    expect(nextSearchOf({ search: "gor", page: 3, view: "main" })).toEqual({
      search: "gor", page: 1, view: "main", category_id: 1, unit_id: 2, is_others: true, gender: "WOMEN", size: 30,
    });
  });

  it("drops the FG-only filters of an RM list and keeps the RM filters (BR27)", () => {
    const { result } = renderHook(() => useItemListState("rm"));

    result.current.applyFilters({ unit_id: 2, plan_purchase: true, size: 30, gender: "WOMEN" });

    expect(nextSearchOf({ size: 30, gender: "WOMEN", plan_purchase: true, page: 2 })).toEqual({ page: 1, unit_id: 2 });
  });
});

describe("filterCount, the count on the Filter button (BR1)", () => {
  it("counts the active FG filters and not the search text (BR1)", () => {
    state.search = { search: "gor", category_id: "1", gender: "WOMEN" };
    const { result } = renderHook(() => useItemListState("fg"));

    expect(result.current.filterCount).toBe(2);
  });

  it("counts an Others value of false as an active filter (BR1)", () => {
    state.search = { is_others: "false" };
    const { result } = renderHook(() => useItemListState("rm"));

    expect(result.current.filterCount).toBe(1);
  });

  it("counts no RM filter for an FG-only value in the URL (BR27)", () => {
    state.search = { gender: "WOMEN", size: "30" };
    const { result } = renderHook(() => useItemListState("rm"));

    expect(result.current.filterCount).toBe(0);
  });
});
