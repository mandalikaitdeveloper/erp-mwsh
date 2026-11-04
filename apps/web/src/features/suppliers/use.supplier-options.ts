import { useMemo } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import type { ResponseSupplierDTO } from "@erp/shared/suppliers/supplier.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { supplierQueries } from "./supplier.queries";
import { fragranceQueries } from "./fragrance/fragrance.queries";

interface ReadableSupplierParams {
    search?: string;
    take?: number;
}

// Material forms (RM, FG builder) link general and fragrance suppliers. Each
// master list sits behind its own permission key (`supplier:read`,
// `supplier:fragrance:read`), so query only the lists the account can read and
// merge them; an unauthorized list is skipped instead of answering 403.
export function useReadableSupplierOptions({ search, take = 100 }: ReadableSupplierParams = {}) {
    const { has } = usePermissions();
    const canReadGeneral = has(PERMISSIONS.supplier.read);
    const canReadFragrance = has(PERMISSIONS.supplier.fragranceRead);
    const params = { take, search: search || undefined };
    const generalQuery = supplierQueries.list(params);
    const fragranceQuery = fragranceQueries.list(params);
    const general = useQuery({
        ...generalQuery,
        queryFn: canReadGeneral ? generalQuery.queryFn : skipToken,
    });
    const fragrance = useQuery({
        ...fragranceQuery,
        queryFn: canReadFragrance ? fragranceQuery.queryFn : skipToken,
    });
    const suppliers = useMemo<ResponseSupplierDTO[]>(() => [
        ...(general.data?.items ?? []),
        ...(fragrance.data?.items ?? []),
    ], [general.data, fragrance.data]);
    return {
        suppliers,
        isLoading: general.isLoading || fragrance.isLoading,
        isError: general.isError || fragrance.isError,
    };
}
