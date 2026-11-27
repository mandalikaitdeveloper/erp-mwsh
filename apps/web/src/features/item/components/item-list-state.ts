import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ITEM_SORT_KEYS, type QueryItemDTO } from "@erp/shared/item/item.schema";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { ItemListSearch } from "../item-search";
import type { ItemListType, ItemStatus, ItemView } from "./item-labels";

/** The fields the Excel-style CSV report accepts. Paging fields are not part of it. */
export type ItemReportQuery = Pick<ItemListSearch, "view" | "search" | "category_id" | "status" | "sortBy" | "sortOrder">;

/** The route id of each list. The search is validated by the route (`validateSearch`). */
const ITEM_ROUTE_ID = {
  fg: "/(application)/item/fg/",
  rm: "/(application)/item/rm/",
} as const;

function pick<T extends string>(value: string, allowed: readonly T[]): T | undefined {
  return allowed.find((item) => item === value);
}

export function toItemQuery(state: ItemListSearch): QueryItemDTO {
  return {
    view: state.view,
    page: state.page,
    take: state.take,
    search: state.search,
    category_id: state.category_id,
    status: state.status,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
  };
}

export function toItemReportQuery(state: ItemListSearch): ItemReportQuery {
  return {
    view: state.view,
    search: state.search,
    category_id: state.category_id,
    status: state.status,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
  };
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

  return {
    view: state.view,
    search: searchInput,
    setSearch: setSearchInput,
    categoryId: state.category_id,
    status: state.status,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
    page: state.page,
    take: state.take,
    hasFilters: Boolean(state.search || state.category_id || state.status),
    query: toItemQuery(state),
    reportQuery: toItemReportQuery(state),
    setView: (view: ItemView) => patch({ view, page: 1 }),
    setCategoryId: (category_id: number | undefined) => patch({ category_id, page: 1 }),
    setStatus: (status: ItemStatus | undefined) => patch({ status, page: 1 }),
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
      patch({ search: undefined, category_id: undefined, status: undefined, page: 1 });
    },
  };
}

export type ItemListState = ReturnType<typeof useItemListState>;
