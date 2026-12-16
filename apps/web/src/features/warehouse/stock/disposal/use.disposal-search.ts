import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { QueryItemStockDisposalDTO } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { applyDisposalSearchPatch } from "./disposal-search";
import type { ItemStockType } from "./disposal.service";

const ROUTE_IDS = { fg: "/(application)/warehouse/stock/fg/disposal/", rm: "/(application)/warehouse/stock/rm/disposal/" } as const;
const ROUTE_PATHS = { fg: "/warehouse/stock/fg/disposal/", rm: "/warehouse/stock/rm/disposal/" } as const;

export function useDisposalSearch(type: ItemStockType = "fg") {
    const search = useSearch({ from: ROUTE_IDS[type] });
    const navigate = useNavigate({ from: ROUTE_PATHS[type] });
    const patch = useCallback((next: Partial<QueryItemStockDisposalDTO>) => {
        void navigate({ search: (prev) => applyDisposalSearchPatch(prev, next) });
    }, [navigate]);
    const commit = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(search.search ?? "", commit);
    return { search, patch, input };
}
