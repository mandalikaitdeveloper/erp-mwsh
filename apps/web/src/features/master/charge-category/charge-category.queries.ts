import { queryOptions } from "@tanstack/react-query";
import * as service from "./charge-category.service";
import type { QueryChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";

export const CHARGE_CATEGORY_KEY = "master.charge-category";
export const chargeCategoryQueries = {
    list: (params: QueryChargeCategoryDTO) => queryOptions({ queryKey: [CHARGE_CATEGORY_KEY, params], queryFn: () => service.list(params) }),
    detail: (id: number) => queryOptions({ queryKey: [CHARGE_CATEGORY_KEY, id], queryFn: () => service.detail(id) }),
};
