import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import * as outletCountService from "./outlet-count.service";
import type { QueryOutletCountDTO } from "./outlet-count.schema";

export const outletCountQueries = {
    list: (params: QueryOutletCountDTO) =>
        queryOptions({
            queryKey: ["outlet-count", "list", params],
            queryFn: () => outletCountService.list(params),
            staleTime: 30 * 1000,
            placeholderData: keepPreviousData,
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["outlet-count", "detail", id],
            queryFn: () => outletCountService.detail(id),
            staleTime: 10 * 1000,
        }),
    posPreview: (id: number, import_id: string) =>
        queryOptions({
            queryKey: ["outlet-count", "pos-preview", id, import_id],
            queryFn: () => outletCountService.getPOSPreview(id, import_id),
            staleTime: 30 * 1000,
            enabled: !!import_id,
        }),
};
