import { queryOptions } from "@tanstack/react-query";
import type { QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import * as incomingService from "./incoming.service";

// Contract §13 key root: qc.incoming. Mutations invalidate by these prefixes.
export const qcIncomingKeys = {
  all: ["qc.incoming"] as const,
  lists: () => [...qcIncomingKeys.all, "list"] as const,
  list: (query: Partial<QueryQCIncomingDTO>) => [...qcIncomingKeys.lists(), query] as const,
  details: () => [...qcIncomingKeys.all, "detail"] as const,
  detail: (slug: string) => [...qcIncomingKeys.details(), slug] as const,
  scopedDetail: (slug: string, scope: string) => [...qcIncomingKeys.detail(slug), scope] as const,
  destinationWarehouses: () => [...qcIncomingKeys.all, "destination-warehouses"] as const,
};

export const incomingQueries = {
  list: (query: Partial<QueryQCIncomingDTO>) =>
    queryOptions({
      queryKey: qcIncomingKeys.list(query),
      queryFn: () => incomingService.list(query),
    }),
  destinationWarehouses: () =>
    queryOptions({
      queryKey: qcIncomingKeys.destinationWarehouses(),
      queryFn: () => incomingService.destinationWarehouses(),
    }),
  detail: (slug: string, scope: string, currentScope: () => string) =>
    queryOptions({
      queryKey: qcIncomingKeys.scopedDetail(slug, scope),
      queryFn: async ({ signal }) => {
        // Cancellation belongs to this read even when its grants later return.
        const isCurrent = () => !signal.aborted && scope !== "" && currentScope() === scope;
        const assertCurrent = () => {
          if (!isCurrent()) throw new ApiClientError(401, "Identitas sesi berubah. Muat ulang halaman.");
        };
        assertCurrent();
        const detail = await incomingService.detail(slug, isCurrent);
        assertCurrent();
        return detail;
      },
    }),
};
