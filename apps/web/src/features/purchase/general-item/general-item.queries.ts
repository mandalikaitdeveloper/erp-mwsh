import { queryOptions } from "@tanstack/react-query";
import type { QueryGeneralItemDTO } from "@erp/shared/purchase/general-item/general-item.schema";
import * as service from "./general-item.service";

export const GENERAL_ITEM_KEY = "purchase.general-item";

export const generalItemQueries = {
    list: (params: QueryGeneralItemDTO) =>
        queryOptions({ queryKey: [GENERAL_ITEM_KEY, params], queryFn: () => service.list(params) }),
    detail: (slug: string) =>
        queryOptions({ queryKey: [GENERAL_ITEM_KEY, slug], queryFn: () => service.detail(slug) }),
    suppliers: (slug: string) =>
        queryOptions({ queryKey: [GENERAL_ITEM_KEY, slug, "suppliers"], queryFn: () => service.suppliers(slug) }),
};
