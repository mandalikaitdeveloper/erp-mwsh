import { queryOptions } from "@tanstack/react-query";
import { incomingService } from "./incoming.service.js";

type ListParams = Parameters<typeof incomingService.list>[0];

export const incomingQueries = {
  list: (params: ListParams) =>
    queryOptions({
      queryKey: ["qc_incoming", "list", params],
      queryFn: () => incomingService.list(params),
    }),

  detail: (slug: string) =>
    queryOptions({
      queryKey: ["qc_incoming", slug],
      queryFn: () => incomingService.detail(slug),
    }),

  // For invalidating all incoming lists when mutations occur
  lists: () => ({
    queryKey: ["qc_incoming", "list"],
  }),

  // For invalidating specific list views
  listByStatus: (status: string) => ({
    queryKey: ["qc_incoming", "list", { status }],
  }),
};
