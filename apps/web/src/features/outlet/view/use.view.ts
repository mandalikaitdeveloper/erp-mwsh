import { useCallback, useEffect } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { QueryOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import { viewQueries } from "./view.queries";
import { changeViewQuery, currentPeriod, validPage } from "./view-state";

export function useOutletView(kind: OutletUploadKindDTO, query: QueryOutletViewDTO) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const options = viewQueries.grid(user?.id ?? "", kind, query);
    const allowed = !!user && permissions.has(kind === "SALES" ? PERMISSIONS.outlet.salesRead : PERMISSIONS.outlet.bardatRead);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
export function useOutletViewTableState(query: QueryOutletViewDTO, navigate: (next: QueryOutletViewDTO, replace?: boolean) => void) {
    const patch = useCallback((next: Partial<QueryOutletViewDTO>) => navigate(changeViewQuery(query, next)), [query, navigate]);
    const commitSearch = useCallback((search: string) => patch({ search: search.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    const reset = () => {
        input.setValue("");
        navigate({ ...currentPeriod(), page: 1, take: 25 });
    };
    return { patch, reset, search: input.value, setSearch: input.setValue };
}
export function useOutletViewPageCorrection(query: QueryOutletViewDTO, total: number | undefined, navigate: (next: QueryOutletViewDTO, replace?: boolean) => void) {
    useEffect(() => {
        if (total === undefined) return;
        const page = validPage(query.page, total, query.take);
        if (page !== query.page) navigate({ ...query, page }, true);
    }, [query, total, navigate]);
}
