// apps/web/src/features/inventory/rm/stock/import/import.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as rmStockImportService from "./import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const rmStockImportQueries = {
  preview: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.rm.stock.import", "preview", importId],
      queryFn: () => rmStockImportService.getPreview(importId),
      enabled: !!importId,
    }),
  status: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.rm.stock.import", "status", importId],
      queryFn: () => rmStockImportService.getStatus(importId),
      enabled: !!importId,
      refetchInterval: (q) =>
        q.state.data && TERMINAL.has(q.state.data.state) ? false : 700,
    }),
};
