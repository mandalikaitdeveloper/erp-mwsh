import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseOrderDiscrepancyDTO } from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import * as service from "./discrepancy.service";

export const discrepancyKeys = {
  all: ["purchase-discrepancy"] as const,
  list: (query: QueryPurchaseOrderDiscrepancyDTO) => [...discrepancyKeys.all, "list", query] as const,
};

export const discrepancyQueries = {
  list: (query: QueryPurchaseOrderDiscrepancyDTO) => queryOptions({
    queryKey: discrepancyKeys.list(query),
    queryFn: () => service.listPurchaseOrderDiscrepancies(query),
  }),
};
