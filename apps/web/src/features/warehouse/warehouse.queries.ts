import { queryOptions } from "@tanstack/react-query";
import * as warehouseService from "./warehouse.service";
import type { QueryWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

export const warehouseQueries = {
    list: (params: QueryWarehouseDTO) =>
        queryOptions({
            queryKey: ["warehouses", params],
            queryFn: () => warehouseService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: ["warehouses", slug],
            queryFn: () => warehouseService.detail(slug),
        }),
    // Active FINISH_GOODS warehouses — the only ones an outlet may be supplied
    // by (the BE rejects non-FG slugs with a 400). Powers the outlet supply
    // picker. `take` is the BE max (100); warehouses are a small master table.
    fgOptions: () =>
        queryOptions({
            queryKey: ["warehouses", "fg-options"],
            queryFn: () =>
                warehouseService.list({ type: "FINISH_GOODS", take: 100, sortBy: "name", sortOrder: "asc" }),
            staleTime: 5 * 60 * 1000,
        }),
    supplyOptions: () =>
        queryOptions({
            queryKey: ["warehouses", "supply-options"],
            queryFn: () => warehouseService.list({ stock_role: "STANDARD", take: 500 }),
        }),
};
