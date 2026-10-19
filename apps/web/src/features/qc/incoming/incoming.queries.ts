import { queryOptions } from "@tanstack/react-query";
import type { QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingService from "./incoming.service";

// Contract §13 key root: qc.incoming. Mutations invalidate by these prefixes.
export const qcIncomingKeys = {
  all: ["qc.incoming"] as const,
  lists: () => [...qcIncomingKeys.all, "list"] as const,
  list: (query: Partial<QueryQCIncomingDTO>) => [...qcIncomingKeys.lists(), query] as const,
  detail: (slug: string) => [...qcIncomingKeys.all, "detail", slug] as const,
};

export const incomingQueries = {
  list: (query: Partial<QueryQCIncomingDTO>) =>
    queryOptions({
      queryKey: qcIncomingKeys.list(query),
      queryFn: () => incomingService.list(query),
    }),
  detail: (slug: string) =>
    queryOptions({
      queryKey: qcIncomingKeys.detail(slug),
      queryFn: () => incomingService.detail(slug),
    }),
};
