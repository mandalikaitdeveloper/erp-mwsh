import { queryOptions } from "@tanstack/react-query";
import type { QueryQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import * as penyerahanService from "./penyerahan.service";

// `/qc/penyerahan` is a paged list at take 50 (ADR 0026, ui.md). No staleTime: the factory default of `@/lib/query` applies.
export const PENYERAHAN_LIST_TAKE = 50;

// Key root: qc.penyerahan. Mutations invalidate by these prefixes.
export const qcPenyerahanKeys = {
  all: ["qc.penyerahan"] as const,
  lists: () => [...qcPenyerahanKeys.all, "list"] as const,
  list: (query: Partial<QueryQCPenyerahanDTO>) => [...qcPenyerahanKeys.lists(), query] as const,
  detail: (slug: string) => [...qcPenyerahanKeys.all, "detail", slug] as const,
  printData: (slug: string) => [...qcPenyerahanKeys.all, "print-data", slug] as const,
};

export const penyerahanQueries = {
  list: (query: Partial<Omit<QueryQCPenyerahanDTO, "take">>) => {
    const params = { ...query, take: PENYERAHAN_LIST_TAKE };
    return queryOptions({
      queryKey: qcPenyerahanKeys.list(params),
      queryFn: () => penyerahanService.list(params),
    });
  },
  detail: (slug: string) =>
    queryOptions({
      queryKey: qcPenyerahanKeys.detail(slug),
      queryFn: () => penyerahanService.detail(slug),
    }),
  printData: (slug: string) =>
    queryOptions({
      queryKey: qcPenyerahanKeys.printData(slug),
      queryFn: () => penyerahanService.printData(slug),
    }),
};
