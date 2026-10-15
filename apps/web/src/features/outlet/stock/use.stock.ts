import { useCallback } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { QueryOutletStockDTO, QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import { outletStockQueries } from "./stock.queries";

function useStockReader() {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    return { scope: user?.id ?? "", allowed: !!user && permissions.has(PERMISSIONS.outlet.stockRead) };
}

export function useOutletStockList(query: QueryOutletStockDTO) {
    const { scope, allowed } = useStockReader();
    const options = outletStockQueries.list(scope, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

export function useOutletStockDetail(slug: string, query: QueryOutletStockDetailDTO, enabled: boolean) {
    const { scope, allowed } = useStockReader();
    const options = outletStockQueries.detail(scope, slug, query);
    return useQuery({ ...options, queryFn: allowed && enabled ? options.queryFn : skipToken });
}

// A filter change resets the page to 1. Search is debounced into the URL.
export function useOutletStockSummaryTableState(query: QueryOutletStockDTO, navigate: (next: QueryOutletStockDTO, replace?: boolean) => void) {
    const patch = useCallback((next: Partial<QueryOutletStockDTO>) => navigate({ ...query, page: 1, ...next }), [query, navigate]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    return { patch, search: input.value, setSearch: input.setValue };
}

export function useOutletStockDetailTableState(query: QueryOutletStockDetailDTO, navigate: (next: QueryOutletStockDetailDTO, replace?: boolean) => void) {
    const patch = useCallback((next: Partial<QueryOutletStockDetailDTO>) => navigate({ ...query, page: 1, ...next }), [query, navigate]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    return { patch, search: input.value, setSearch: input.setValue };
}
