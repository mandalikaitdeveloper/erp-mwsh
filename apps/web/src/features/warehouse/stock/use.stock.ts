import { useCallback } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryWarehouseStockDTO } from "@erp/shared/warehouse/stock/stock.schema";
import { warehouseStockQueries } from "./stock.queries";

// READ: the query stays idle without `warehouse:stock:read` (UX only; the API is the authority).
export function useWarehouseStock(slug: string, query: QueryWarehouseStockDTO, enabled: boolean) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const allowed = !!user && permissions.has(PERMISSIONS.warehouse.stockRead);
    const options = warehouseStockQueries.list(user?.id ?? "", slug, query);
    return useQuery({ ...options, queryFn: allowed && enabled ? options.queryFn : skipToken });
}

// A filter change resets the page to 1. Search is debounced into the URL (FD04).
export function useWarehouseStockTableState(
    query: QueryWarehouseStockDTO,
    navigate: (next: QueryWarehouseStockDTO, replace?: boolean) => void,
) {
    const patch = useCallback((next: Partial<QueryWarehouseStockDTO>) => navigate({ ...query, page: 1, ...next }), [query, navigate]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    return { patch, search: input.value, setSearch: input.setValue };
}
