import { queryOptions } from "@tanstack/react-query";
import * as fragranceImportService from "./import.service";

// Distinct query-key namespace from the supplier master import ("suppliers.import")
// so the two import wizards never share cache entries.
export const fragranceImportQueries = {
    preview: (importId: string) =>
        queryOptions({
            queryKey: ["fragrance-suppliers.import", "preview", importId],
            queryFn: () => fragranceImportService.getPreview(importId),
            enabled: !!importId,
            refetchOnWindowFocus: false,
        }),
    status: (importId: string) =>
        queryOptions({
            queryKey: ["fragrance-suppliers.import", "status", importId],
            queryFn: () => fragranceImportService.getStatus(importId),
            enabled: !!importId,
            refetchInterval: (query) => {
                const state = query.state.data?.state;
                return state === "completed" || state === "failed" ? false : 2000;
            },
        }),
};
