import { useMemo } from "react";
import { useQuery, skipToken } from "@tanstack/react-query";
import type { ResponseSupplierDTO } from "@erp/shared/suppliers/supplier.schema";
import type { PurchaseOrderCategory } from "./po-permissions";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { fragranceQueries } from "@/features/suppliers/fragrance/fragrance.queries";

export type PurchaseOrderSupplierOption = ResponseSupplierDTO & { is_fragrance: boolean };

export function usePurchaseOrderSupplierOptions(
    category: PurchaseOrderCategory | undefined,
    search?: string,
    enabled = true,
) {
    const params = {
        take: 50,
        search: search || undefined,
        trash: false,
        sortBy: "name" as const,
        sortOrder: "asc" as const,
    };
    const generalParams = {
        ...params,
        source: category === "FRAGRANCE" ? undefined : category,
    };
    const isFragrance = category === "FRAGRANCE";
    const generalQuery = supplierQueries.list(generalParams);
    const fragranceQuery = fragranceQueries.list(params);
    const general = useQuery({
        ...generalQuery,
        queryFn: enabled && !isFragrance ? generalQuery.queryFn : skipToken,
    });
    const fragrance = useQuery({
        ...fragranceQuery,
        queryFn: enabled && isFragrance ? fragranceQuery.queryFn : skipToken,
    });
    const activeItems = isFragrance
        ? fragrance.data?.items ?? []
        : general.data?.items ?? [];

    const options = useMemo<PurchaseOrderSupplierOption[]>(() => activeItems.map((supplier) => ({
        ...supplier,
        is_fragrance: isFragrance,
    })), [activeItems, isFragrance]);

    return {
        options,
        isLoading: isFragrance ? fragrance.isLoading : general.isLoading,
        isError: isFragrance ? fragrance.isError : general.isError,
        error: isFragrance ? fragrance.error : general.error,
        refetch: isFragrance ? fragrance.refetch : general.refetch,
    };
}
