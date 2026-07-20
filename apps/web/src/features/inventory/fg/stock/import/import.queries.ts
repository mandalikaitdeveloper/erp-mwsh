// apps/web/src/features/inventory/fg/stock/import/import.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as fgStockImportService from "./import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const fgStockImportQueries = {
  preview: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.fg.stock.import", "preview", importId],
      queryFn: () => fgStockImportService.getPreview(importId),
      enabled: !!importId,
    }),
  status: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.fg.stock.import", "status", importId],
      queryFn: () => fgStockImportService.getStatus(importId),
      enabled: !!importId,
      refetchInterval: (q) =>
        q.state.data && TERMINAL.has(q.state.data.state) ? false : 700,
    }),
};
