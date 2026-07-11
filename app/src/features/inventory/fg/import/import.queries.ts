import { queryOptions } from "@tanstack/react-query";
import * as fgImportService from "./import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const inventoryFgImportQueries = {
    preview: (importId: string) =>
        queryOptions({
            queryKey: ["inventory.fg.import", "preview", importId],
            queryFn: () => fgImportService.getPreview(importId),
            enabled: !!importId,
        }),
    status: (importId: string) =>
        queryOptions({
            queryKey: ["inventory.fg.import", "status", importId],
            queryFn: () => fgImportService.getStatus(importId),
            enabled: !!importId,
            refetchInterval: (q) =>
                q.state.data && TERMINAL.has(q.state.data.state) ? false : 700,
        }),
};
