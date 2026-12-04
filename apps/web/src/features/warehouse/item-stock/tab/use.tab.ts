import { useCallback } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import type { QueryItemStockTabDTO } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import { warehouseItemStockTabQueries } from "./tab.queries";

// READ: the tab stays idle without the Warehouse stock key (UX only; the API is the authority, api.md).
export function useWarehouseItemStockTab(slug: string, query: QueryItemStockTabDTO, enabled: boolean) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const allowed = !!user && permissions.has(PERMISSIONS.warehouse.stockRead);
    const options = warehouseItemStockTabQueries.list(user?.id ?? "", slug, query);
    return useQuery({ ...options, queryFn: allowed && enabled ? options.queryFn : skipToken });
}

// A filter change resets the page to 1. Search is debounced into the URL (FD04).
export function useWarehouseItemStockTabTableState(
    query: QueryItemStockTabDTO,
    navigate: (next: QueryItemStockTabDTO, replace?: boolean) => void,
) {
    const patch = useCallback((next: Partial<QueryItemStockTabDTO>) => navigate({ ...query, page: 1, ...next }), [query, navigate]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    return { patch, search: input.value, setSearch: input.setValue };
}
