import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { safetyStockQueries } from "./safety-stock.queries";

// Reads require the Sales read permission; the query is skipped entirely without it.
export function useOutletSafetyStockDetail(query: QueryOutletSafetyStockDTO, active = true) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const options = safetyStockQueries.detail(user?.id ?? "", query);
    const allowed = active && !!user && permissions.has(PERMISSIONS.outlet.salesRead);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

export function useOutletSafetyStockSummary(query: QueryOutletSafetyStockDTO, active = true) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const options = safetyStockQueries.summary(user?.id ?? "", query);
    const allowed = active && !!user && permissions.has(PERMISSIONS.outlet.salesRead);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
