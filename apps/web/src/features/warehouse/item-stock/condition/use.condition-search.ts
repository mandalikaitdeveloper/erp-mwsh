import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { applyConditionSearchPatch } from "./condition-search";
import type { QueryItemStockConditionDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";

export function useConditionSearch() {
    const search = useSearch({ from: "/(application)/warehouse/item-stock/fg/condition/" });
    const navigate = useNavigate({ from: "/warehouse/item-stock/fg/condition/" });
    const patch = useCallback((next: Partial<QueryItemStockConditionDTO>) => {
        void navigate({ search: (prev) => applyConditionSearchPatch(prev, next) });
    }, [navigate]);
    const commit = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(search.search ?? "", commit);
    return { search, patch, input };
}
