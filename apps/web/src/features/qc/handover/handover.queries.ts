import { queryOptions } from "@tanstack/react-query";
import type { QueryQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import * as handoverService from "./handover.service";

// Contract §13 key root: qc.handover. Print data sits under the detail, so a detail invalidation refreshes it.
export const qcHandoverKeys = {
  all: ["qc.handover"] as const,
  lists: () => [...qcHandoverKeys.all, "list"] as const,
  list: (query: Partial<QueryQCHandoverDTO>) => [...qcHandoverKeys.lists(), query] as const,
  detail: (slug: string) => [...qcHandoverKeys.all, "detail", slug] as const,
  printData: (slug: string) => [...qcHandoverKeys.detail(slug), "print-data"] as const,
};

export const handoverQueries = {
  list: (query: Partial<QueryQCHandoverDTO>) =>
    queryOptions({
      queryKey: qcHandoverKeys.list(query),
      queryFn: () => handoverService.list(query),
    }),
  detail: (slug: string) =>
    queryOptions({
      queryKey: qcHandoverKeys.detail(slug),
      queryFn: () => handoverService.detail(slug),
    }),
  printData: (slug: string) =>
    queryOptions({
      queryKey: qcHandoverKeys.printData(slug),
      queryFn: () => handoverService.printData(slug),
    }),
};
