import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  ITEM_ISSUANCE_REKAP_SORT_KEYS, ITEM_ISSUANCE_SORT_KEYS,
  type QueryItemIssuanceDTO, type QueryItemIssuanceRekapDTO,
} from "@erp/shared/item/issuance/issuance.schema";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { ItemIssuanceType } from "../issuance.service";
import {
  catatTargetOf, closeCatatSearch, listSearchOf, openCatatSearch, type CatatOpenTarget, type CatatPanelSearch,
} from "../issuance-search";

/** The route ids of the two tabs. The route validates the search (`issuance-search.ts`), so a value here is valid (FU06). */
const LIST_ROUTE_ID = { fg: "/(application)/item/issuance/fg/", rm: "/(application)/item/issuance/rm/" } as const;
const REKAP_ROUTE_ID = { fg: "/(application)/item/issuance/fg/rekap", rm: "/(application)/item/issuance/rm/rekap" } as const;

function pick<T extends string>(value: string, allowed: readonly T[]): T | undefined {
  return allowed.find((item) => item === value);
}

type Patch<Search> = (next: Partial<Search>) => void;

/** One debounced search box that writes `search` and page 1 to the URL. */
function useSearchBox(urlValue: string | undefined, patch: Patch<{ search?: string; page: number }>) {
  const commit = useCallback((value: string) => patch({ search: value || undefined, page: 1 }), [patch]);
  return useDebouncedUrlInput(urlValue ?? "", commit);
}

/** Filter, sort, and page state of the tab "Per Periode". The URL holds it and the API applies it. */
export function useIssuanceListState(type: ItemIssuanceType) {
  const search: QueryItemIssuanceDTO & CatatPanelSearch = useSearch({ from: LIST_ROUTE_ID[type] });
  const state = listSearchOf(search);
  const navigateFg = useNavigate({ from: "/item/issuance/fg/" });
  const navigateRm = useNavigate({ from: "/item/issuance/rm/" });
  const navigate = type === "fg" ? navigateFg : navigateRm;
  const patch = useCallback<Patch<QueryItemIssuanceDTO>>((next) => {
    void navigate({ search: (prev: QueryItemIssuanceDTO) => ({ ...prev, ...next }) });
  }, [navigate]);
  const box = useSearchBox(state.search, patch);

  return {
    query: state,
    /** The Catat panel entry, or null while the panel is closed (ui.md → Catat side panel). */
    catat: catatTargetOf(search),
    openCatat: (target?: CatatOpenTarget) => { void navigate({ search: (prev) => openCatatSearch(target)(prev) }); },
    closeCatat: () => { void navigate({ search: closeCatatSearch }); },
    search: box.value,
    setSearch: box.setValue,
    hasFilters: Boolean(
      state.search || state.channel_code || state.start_year !== undefined || state.end_year !== undefined,
    ),
    setStart: (year: number, month: number) => patch({ start_year: year, start_month: month, page: 1 }),
    setEnd: (year: number, month: number) => patch({ end_year: year, end_month: month, page: 1 }),
    setChannel: (channel_code: string | undefined) => patch({ channel_code, page: 1 }),
    setPage: (page: number) => patch({ page }),
    setPageSize: (take: number) => patch({ take, page: 1 }),
    onSort: (key: string) => {
      const sortBy = pick(key, ITEM_ISSUANCE_SORT_KEYS);
      if (!sortBy) return;
      patch({ sortBy, sortOrder: state.sortBy === sortBy && state.sortOrder === "asc" ? "desc" : "asc", page: 1 });
    },
    resetFilters: () => {
      box.setValue("");
      patch({
        search: undefined, channel_code: undefined, page: 1,
        start_year: undefined, start_month: undefined, end_year: undefined, end_month: undefined,
      });
    },
  };
}

/** Filter, sort, and page state of the tab "Rekap Bulanan". */
export function useIssuanceRekapState(type: ItemIssuanceType) {
  const search: QueryItemIssuanceRekapDTO & CatatPanelSearch = useSearch({ from: REKAP_ROUTE_ID[type] });
  const state = listSearchOf(search);
  const navigateFg = useNavigate({ from: "/item/issuance/fg/rekap" });
  const navigateRm = useNavigate({ from: "/item/issuance/rm/rekap" });
  const navigate = type === "fg" ? navigateFg : navigateRm;
  const patch = useCallback<Patch<QueryItemIssuanceRekapDTO>>((next) => {
    void navigate({ search: (prev: QueryItemIssuanceRekapDTO) => ({ ...prev, ...next }) });
  }, [navigate]);
  const box = useSearchBox(state.search, patch);

  return {
    query: state,
    /** The Catat panel entry, or null while the panel is closed. The rekap period keys stay untouched (ARC decision). */
    catat: catatTargetOf(search),
    openCatat: (target?: CatatOpenTarget) => { void navigate({ search: (prev) => openCatatSearch(target)(prev) }); },
    closeCatat: () => { void navigate({ search: closeCatatSearch }); },
    search: box.value,
    setSearch: box.setValue,
    hasFilters: Boolean(state.search),
    setMonth: (year: number, month: number) => patch({ year, month, page: 1 }),
    setPage: (page: number) => patch({ page }),
    setPageSize: (take: number) => patch({ take, page: 1 }),
    onSort: (key: string) => {
      const sortBy = pick(key, ITEM_ISSUANCE_REKAP_SORT_KEYS);
      if (!sortBy) return;
      patch({ sortBy, sortOrder: state.sortBy === sortBy && state.sortOrder === "asc" ? "desc" : "asc", page: 1 });
    },
    resetFilters: () => {
      box.setValue("");
      patch({ search: undefined, ...latestClosedPeriod(), page: 1 });
    },
  };
}
