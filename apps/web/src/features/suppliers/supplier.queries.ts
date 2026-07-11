import { queryOptions } from "@tanstack/react-query";
import * as supplierService from "./supplier.service";
import type { QuerySupplierDTO } from "./supplier.schema";

export const supplierQueries = {
    list: (params: QuerySupplierDTO) =>
        queryOptions({
            queryKey: ["suppliers", params],
            queryFn: () => supplierService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: ["suppliers", slug],
            queryFn: () => supplierService.detail(slug),
        }),
};
