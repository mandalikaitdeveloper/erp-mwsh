import { queryOptions } from "@tanstack/react-query";
import { handoverService } from "./handover.service.js";

type ListParams = Parameters<typeof handoverService.list>[0];

export const handoverQueries = {
  list: (params: ListParams) =>
    queryOptions({
      queryKey: ["qc_handover", "list", params],
      queryFn: () => handoverService.list(params),
    }),

  detail: (slug: string) =>
    queryOptions({
      queryKey: ["qc_handover", slug],
      queryFn: () => handoverService.detail(slug),
    }),

  lists: () => ({
    queryKey: ["qc_handover", "list"],
  }),

  printData: (slug: string) =>
    queryOptions({
      queryKey: ["qc_handover", slug, "print-data"],
      queryFn: () => handoverService.printData(slug),
    }),
};
