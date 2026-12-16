import { queryOptions } from "@tanstack/react-query";
import type { QueryQCPenyerahanDTO, QueryQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import * as penyerahanService from "./penyerahan.service";

export const qcPenyerahanKeys = {
  all: ["qc.penyerahan"] as const,
  lots: () => [...qcPenyerahanKeys.all, "lots"] as const,
  lotList: (query: Partial<QueryQCPenyerahanLotDTO>) => [...qcPenyerahanKeys.lots(), query] as const,
  lists: () => [...qcPenyerahanKeys.all, "list"] as const,
  list: (query: Partial<QueryQCPenyerahanDTO>) => [...qcPenyerahanKeys.lists(), query] as const,
  detail: (slug: string) => [...qcPenyerahanKeys.all, "detail", slug] as const,
};

// Each decision, sample, and loan of any user changes the lots, so both lists read again on each visit.
export const penyerahanQueries = {
  lots: (query: Partial<QueryQCPenyerahanLotDTO>) =>
    queryOptions({ queryKey: qcPenyerahanKeys.lotList(query), queryFn: () => penyerahanService.listLots(query), staleTime: 0 }),
  list: (query: Partial<QueryQCPenyerahanDTO>) =>
    queryOptions({ queryKey: qcPenyerahanKeys.list(query), queryFn: () => penyerahanService.list(query), staleTime: 0 }),
  detail: (slug: string) =>
    queryOptions({ queryKey: qcPenyerahanKeys.detail(slug), queryFn: () => penyerahanService.detail(slug), staleTime: 0 }),
};
