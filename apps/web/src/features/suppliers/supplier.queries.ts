import { queryOptions } from "@tanstack/react-query";
import * as supplierService from "./supplier.service";
import type { QuerySupplierDTO } from "./supplier.schema";

export const SUPPLIER_KEY = "suppliers";

export const supplierQueries = {
    list: (params: QuerySupplierDTO) =>
        queryOptions({
            queryKey: [SUPPLIER_KEY, params],
            queryFn: () => supplierService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: [SUPPLIER_KEY, slug],
            queryFn: () => supplierService.detail(slug),
        }),
};
