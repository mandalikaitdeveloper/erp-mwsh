import { queryOptions } from "@tanstack/react-query";
import * as rmImportService from "./import.service";

export const inventoryRmImportQueries = {
    preview: (importId: string) =>
        queryOptions({
            queryKey: ["inventory.rm.import", "preview", importId],
            queryFn: () => rmImportService.getPreview(importId),
            enabled: !!importId,
            refetchOnWindowFocus: false,
        }),
    status: (importId: string) =>
        queryOptions({
            queryKey: ["inventory.rm.import", "status", importId],
            queryFn: () => rmImportService.getStatus(importId),
            enabled: !!importId,
            refetchInterval: (query) => {
                const state = query.state.data?.state;
                return state === "completed" || state === "failed" ? false : 2000;
            },
        }),
};
