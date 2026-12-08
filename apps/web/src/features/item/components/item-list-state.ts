import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ITEM_SORT_KEYS, type QueryFgItemDTO } from "@erp/shared/item/item.schema";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { ItemListSearch } from "../item-search";
import type { ItemListType, ItemView } from "./item-labels";

/** The fields the Excel-style CSV report accepts. Paging fields are not part of it. */
export type ItemReportQuery = Pick<
  ItemListSearch,
  | "view" | "search" | "category_id" | "status" | "unit_id" | "is_others" | "supplier_slug"
  | "size" | "gender" | "plan_purchase" | "forecast_group_id" | "sortBy" | "sortOrder"
>;

/** The filter values of the filter dialog. The search text is not one of them; it stays in the filter row (DS-G01). */
export type ItemFilterValues = Pick<
  ItemListSearch,
  "category_id" | "status" | "unit_id" | "is_others" | "supplier_slug" | "plan_purchase" | "size" | "gender" | "forecast_group_id"
>;

/** The route id of each list. The search is validated by the route (`validateSearch`). */
const ITEM_ROUTE_ID = {
  fg: "/(application)/item/fg/",
  rm: "/(application)/item/rm/",
} as const;

function pick<T extends string>(value: string, allowed: readonly T[]): T | undefined {
  return allowed.find((item) => item === value);
}

// Every filter key is set, also when unset: a patch that omits a key would keep its old URL value.
// The RM list has no Rencanakan Pembelian, Ukuran, Gender, or Grup Forecast (BR27, BR12). Those values never count or reach its URL.
function visibleFilters(values: ItemFilterValues, type: ItemListType): ItemFilterValues {
  const fg = type === "fg";
  return {
    category_id: values.category_id,
    status: values.status,
    unit_id: values.unit_id,
    is_others: values.is_others,
    supplier_slug: values.supplier_slug,
    plan_purchase: fg ? values.plan_purchase : undefined,
    size: fg ? values.size : undefined,
    gender: fg ? values.gender : undefined,
    forecast_group_id: fg ? values.forecast_group_id : undefined,
  };
}

/** The number of filters with a value. The search text does not count. */
export function countItemFilters(values: ItemFilterValues): number {
  return Object.values(values).filter((value) => value !== undefined && value !== "").length;
}

// The RM list never sends size, gender, plan_purchase, or forecast_group_id: the RM API refuses them (BR6, BR27, BR11, BR12).
export function toItemQuery(state: ItemListSearch, type: ItemListType): QueryFgItemDTO {
  const query: QueryFgItemDTO = {
    view: state.view,
    page: state.page,
    take: state.take,
    search: state.search,
    category_id: state.category_id,
    status: state.status,
    unit_id: state.unit_id,
    is_others: state.is_others,
    supplier_slug: state.supplier_slug,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
  };
  return type === "fg"
    ? { ...query, size: state.size, gender: state.gender, plan_purchase: state.plan_purchase, forecast_group_id: state.forecast_group_id }
    : query;
}

// The export follows the list filters (BR25): the supplier filter on both lists, the setting on FG only (BR11, BR12).
export function toItemReportQuery(state: ItemListSearch, type: ItemListType): ItemReportQuery {
  const query = {
    view: state.view,
    search: state.search,
    category_id: state.category_id,
    status: state.status,
    unit_id: state.unit_id,
    is_others: state.is_others,
    supplier_slug: state.supplier_slug,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
  };
  return type === "fg"
    ? { ...query, size: state.size, gender: state.gender, plan_purchase: state.plan_purchase, forecast_group_id: state.forecast_group_id }
    : query;
}

/** Filter, view, and page state of the list. The URL holds it and the API applies it (FU06). */
export function useItemListState(type: ItemListType) {
  const state = useSearch({ from: ITEM_ROUTE_ID[type] });
  // One navigate per route: the router types `from` per literal path, not per union.
  const navigateFg = useNavigate({ from: "/item/fg/" });
  const navigateRm = useNavigate({ from: "/item/rm/" });
  const navigate = type === "fg" ? navigateFg : navigateRm;

  const patch = useCallback((next: Partial<ItemListSearch>) => {
    void navigate({ search: (prev: ItemListSearch) => ({ ...prev, ...next }) });
  }, [navigate]);

  const commitSearch = useCallback((value: string) => {
    patch({ search: value || undefined, page: 1 });
  }, [patch]);
  const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(state.search ?? "", commitSearch);
  const filters = visibleFilters({
    category_id: state.category_id,
    status: state.status,
    unit_id: state.unit_id,
    is_others: state.is_others,
    supplier_slug: state.supplier_slug,
    plan_purchase: state.plan_purchase,
    size: state.size,
    gender: state.gender,
    forecast_group_id: state.forecast_group_id,
  }, type);

  return {
    view: state.view,
    search: searchInput,
    setSearch: setSearchInput,
    categoryId: state.category_id,
    status: state.status,
    unitId: state.unit_id,
    isOthers: state.is_others,
    supplierSlug: state.supplier_slug,
    planPurchase: state.plan_purchase,
    size: state.size,
    gender: state.gender,
    forecastGroupId: state.forecast_group_id,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
    page: state.page,
    take: state.take,
    hasFilters: Boolean(
      state.search || state.category_id || state.status || state.unit_id
      || state.is_others !== undefined || state.supplier_slug || state.plan_purchase !== undefined
      || state.size || state.gender || state.forecast_group_id,
    ),
    query: toItemQuery(state, type),
    reportQuery: toItemReportQuery(state, type),
    filters,
    filterCount: countItemFilters(filters),
    /** Writes every dialog value to the URL in one navigation and opens page 1 (BR1). */
    applyFilters: (values: ItemFilterValues) => patch({ ...visibleFilters(values, type), page: 1 }),
    setView: (view: ItemView) => patch({ view, page: 1 }),
    setSupplierSlug: (supplier_slug: string | undefined) => patch({ supplier_slug: supplier_slug || undefined, page: 1 }),
    setPlanPurchase: (plan_purchase: boolean | undefined) => patch({ plan_purchase, page: 1 }),
    setPage: (page: number) => patch({ page }),
    setPageSize: (take: number) => patch({ take, page: 1 }),
    onSort: (key: string) => {
      const sortBy = pick(key, ITEM_SORT_KEYS);
      if (!sortBy) return;
      patch({
        sortBy,
        sortOrder: state.sortBy === sortBy && state.sortOrder === "asc" ? "desc" : "asc",
        page: 1,
      });
    },
    resetFilters: () => {
      setSearchInput("");
      patch({
        search: undefined,
        category_id: undefined,
        status: undefined,
        unit_id: undefined,
        is_others: undefined,
        supplier_slug: undefined,
        plan_purchase: undefined,
        size: undefined,
        gender: undefined,
        forecast_group_id: undefined,
        page: 1,
      });
    },
  };
}

export type ItemListState = ReturnType<typeof useItemListState>;
