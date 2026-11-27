import { useCallback, useMemo } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ITEM_SORT_KEYS, ITEM_VIEW, type QueryItemDTO } from "@erp/shared/item/item.schema";
import { ITEM_STATUS } from "@erp/shared/enums";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { ItemStatus, ItemView } from "./item-labels";

const DEFAULT_TAKE = 25;
const MAX_TAKE = 100;

type SortKey = (typeof ITEM_SORT_KEYS)[number];

export interface ItemListSearch {
  view: ItemView;
  search?: string;
  category_id?: number;
  status?: ItemStatus;
  page: number;
  take: number;
  sortBy: SortKey;
  sortOrder: "asc" | "desc";
}

/** The fields the Excel-style CSV report accepts. Paging fields are not part of it. */
export type ItemReportQuery = Pick<ItemListSearch, "view" | "search" | "category_id" | "status" | "sortBy" | "sortOrder">;

function pick<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return allowed.find((item) => item === value);
}

function positiveInteger(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined;
}

/**
 * The route has no `validateSearch`, so the router passes raw URL values.
 * A number-like search text (`123`) arrives as a number; this function reads it back as text.
 */
export function readItemListSearch(raw: Record<string, unknown>): ItemListSearch {
  const search = raw.search === undefined || raw.search === null ? "" : String(raw.search).trim();
  return {
    view: pick(raw.view, ITEM_VIEW) ?? "main",
    search: search || undefined,
    category_id: positiveInteger(raw.category_id),
    status: pick(raw.status, ITEM_STATUS),
    page: positiveInteger(raw.page) ?? 1,
    take: Math.min(positiveInteger(raw.take) ?? DEFAULT_TAKE, MAX_TAKE),
    sortBy: pick(raw.sortBy, ITEM_SORT_KEYS) ?? "updated_at",
    sortOrder: raw.sortOrder === "asc" ? "asc" : "desc",
  };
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
export function useItemListState() {
  const raw = useSearch({ strict: false });
  const navigate = useNavigate();
  const state = useMemo(() => readItemListSearch(raw), [raw]);

  const patch = useCallback((next: Partial<ItemListSearch>) => {
    const updateSearch = (prev: Record<string, unknown>) => ({ ...prev, ...next });
    // reason: the item routes declare no validateSearch (app/ is outside T16), so the router types search as never.
    void navigate({ search: updateSearch as never });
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
