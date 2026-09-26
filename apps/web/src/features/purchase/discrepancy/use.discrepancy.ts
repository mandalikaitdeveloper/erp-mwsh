import { useQuery } from "@tanstack/react-query";
import type { QueryPurchaseOrderDiscrepancyDTO } from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import { discrepancyQueries } from "./discrepancy.queries";

export const usePurchaseOrderDiscrepancyQuery = (query: QueryPurchaseOrderDiscrepancyDTO) =>
  useQuery(discrepancyQueries.list(query));
