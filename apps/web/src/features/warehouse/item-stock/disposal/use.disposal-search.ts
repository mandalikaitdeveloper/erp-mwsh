import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { QueryItemStockDisposalDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import { applyDisposalSearchPatch } from "./disposal-search";

export function useDisposalSearch() {
    const search = useSearch({ from: "/(application)/warehouse/item-stock/fg/disposal/" });
    const navigate = useNavigate({ from: "/warehouse/item-stock/fg/disposal/" });
    const patch = useCallback((next: Partial<QueryItemStockDisposalDTO>) => {
        void navigate({ search: (prev) => applyDisposalSearchPatch(prev, next) });
    }, [navigate]);
    const commit = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(search.search ?? "", commit);
    return { search, patch, input };
}
