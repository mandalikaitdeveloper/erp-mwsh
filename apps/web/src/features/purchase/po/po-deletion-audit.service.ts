import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryPurchaseOrderDeletionAuditSchema,
    ResponsePurchaseOrderDeletionAuditSchema,
    type QueryPurchaseOrderDeletionAuditDTO,
    type ResponsePurchaseOrderDeletionAuditDTO,
} from "@erp/shared/purchase/po/po-deletion-audit.schema";

const BASE = "/purchase/po/deleted-drafts";
export const list = (query: QueryPurchaseOrderDeletionAuditDTO): Promise<PaginatedResponse<ResponsePurchaseOrderDeletionAuditDTO, QueryPurchaseOrderDeletionAuditDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderDeletionAuditDTO, QueryPurchaseOrderDeletionAuditDTO>>(BASE, {
        searchParams: QueryPurchaseOrderDeletionAuditSchema.parse(query),
    }).then(response => ({ ...response, items: ResponsePurchaseOrderDeletionAuditSchema.array().parse(response.items) }));

export const detail = (id: string): Promise<ResponsePurchaseOrderDeletionAuditDTO> =>
    apiFetch<ResponsePurchaseOrderDeletionAuditDTO>(`${BASE}/${encodeURIComponent(id)}`)
        .then(response => ResponsePurchaseOrderDeletionAuditSchema.parse(response));
