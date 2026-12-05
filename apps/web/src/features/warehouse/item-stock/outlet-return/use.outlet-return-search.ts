import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { QueryItemStockOutletReturnDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { applyOutletReturnSearchPatch } from "./outlet-return-search";

export function useOutletReturnSearch() {
    const search = useSearch({ from: "/(application)/warehouse/item-stock/fg/outlet-return/" });
    const navigate = useNavigate({ from: "/warehouse/item-stock/fg/outlet-return/" });
    const patch = useCallback((next: Partial<QueryItemStockOutletReturnDTO>) => {
        void navigate({ search: (prev) => applyOutletReturnSearchPatch(prev, next) });
    }, [navigate]);
    const commit = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(search.search ?? "", commit);
    return { search, patch, input };
}
