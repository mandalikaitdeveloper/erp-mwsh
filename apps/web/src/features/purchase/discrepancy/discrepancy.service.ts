import { apiFetch } from "@/lib/api";
import {
  QueryPurchaseOrderDiscrepancySchema,
  ResponsePurchaseOrderDiscrepancySchema,
  type QueryPurchaseOrderDiscrepancyDTO,
  type ResponsePurchaseOrderDiscrepancyDTO,
} from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import type { PaginatedResponse } from "@erp/shared";

const BASE = "/purchase/discrepancy";

export const listPurchaseOrderDiscrepancies = (
  query: QueryPurchaseOrderDiscrepancyDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderDiscrepancyDTO, QueryPurchaseOrderDiscrepancyDTO>> =>
  apiFetch<PaginatedResponse<ResponsePurchaseOrderDiscrepancyDTO, QueryPurchaseOrderDiscrepancyDTO>>(BASE, {
    searchParams: QueryPurchaseOrderDiscrepancySchema.parse(query),
  }).then((response) => ({
    ...response,
    items: ResponsePurchaseOrderDiscrepancySchema.array().parse(response.items),
  }));
