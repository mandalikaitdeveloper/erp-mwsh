import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseOrderDeletionAuditDTO } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import * as service from "./po-deletion-audit.service";
import { purchasePoKeys } from "./po.queries";

const root = [...purchasePoKeys.all, "deleted-drafts"] as const;
export const deletionAuditQueries = {
    list: (query: QueryPurchaseOrderDeletionAuditDTO) => queryOptions({
        queryKey: [...root, "list", query], queryFn: () => service.list(query),
    }),
    detail: (id: string) => queryOptions({ queryKey: [...root, "detail", id], queryFn: () => service.detail(id) }),
};
