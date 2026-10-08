import { queryOptions } from "@tanstack/react-query";
import type { QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import * as safetyStockService from "./safety-stock.service";

export const SAFETY_STOCK_QUERY_ROOT = ["outlet-safety-stock"] as const;

// Account scope is part of every key. Summary keys drop the outlet filter, so they match what the server computes.
export const safetyStockQueries = {
    detail: (accountScope: string, query: QueryOutletSafetyStockDTO) => queryOptions({
        queryKey: [...SAFETY_STOCK_QUERY_ROOT, accountScope, "detail", query],
        queryFn: () => safetyStockService.detail(query),
        staleTime: 0,
        refetchOnMount: "always",
        refetchOnWindowFocus: "always",
        retry: false,
    }),
    summary: (accountScope: string, query: QueryOutletSafetyStockDTO) => queryOptions({
        queryKey: [...SAFETY_STOCK_QUERY_ROOT, accountScope, "summary", { ...query, outlet_code: undefined }],
        queryFn: () => safetyStockService.summary(query),
        staleTime: 0,
        refetchOnMount: "always",
        refetchOnWindowFocus: "always",
        retry: false,
    }),
};
