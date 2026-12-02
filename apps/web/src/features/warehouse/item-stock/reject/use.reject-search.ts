import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { applyRejectSearchPatch } from "./reject-search";
import type { QueryItemStockRejectDTO } from "@erp/shared/warehouse/item-stock/reject/reject.schema";

export function useRejectSearch() {
    const search = useSearch({ from: "/(application)/warehouse/item-stock/fg/reject/" });
    const navigate = useNavigate({ from: "/warehouse/item-stock/fg/reject/" });
    const patch = useCallback((next: Partial<QueryItemStockRejectDTO>) => {
        void navigate({ search: (prev) => applyRejectSearchPatch(prev, next) });
    }, [navigate]);
    const commit = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(search.search ?? "", commit);
    return { search, patch, input };
}
