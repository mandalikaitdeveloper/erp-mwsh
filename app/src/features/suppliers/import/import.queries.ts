import { queryOptions } from "@tanstack/react-query";
import * as supplierImportService from "./import.service";

export const supplierImportQueries = {
    preview: (importId: string) =>
        queryOptions({
            queryKey: ["suppliers.import", "preview", importId],
            queryFn: () => supplierImportService.getPreview(importId),
            enabled: !!importId,
            refetchOnWindowFocus: false,
        }),
    status: (importId: string) =>
        queryOptions({
            queryKey: ["suppliers.import", "status", importId],
            queryFn: () => supplierImportService.getStatus(importId),
            enabled: !!importId,
            refetchInterval: (query) => {
                const state = query.state.data?.state;
                return state === "completed" || state === "failed" ? false : 2000;
            },
        }),
};
