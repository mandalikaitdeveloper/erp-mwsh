import { useMemo } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { fragranceQueries } from "@/features/suppliers/fragrance/fragrance.queries";
import type { SupplierOption } from "./components/supplier-picker";

const PAGE = { take: 100 } as const;

// RM links general and fragrance suppliers. Each master list sits behind its own
// permission key (`supplier:read`, `supplier:fragrance:read`), so query only the
// lists the account can read and merge them; an unauthorized list is skipped, not 403'd.
export function useRMSupplierOptions() {
    const { has } = usePermissions();
    const canReadGeneral = has(PERMISSIONS.supplier.read);
    const canReadFragrance = has(PERMISSIONS.supplier.fragranceRead);
    const generalQuery = supplierQueries.list(PAGE);
    const fragranceQuery = fragranceQueries.list(PAGE);
    const general = useQuery({
        ...generalQuery,
        queryFn: canReadGeneral ? generalQuery.queryFn : skipToken,
    });
    const fragrance = useQuery({
        ...fragranceQuery,
        queryFn: canReadFragrance ? fragranceQuery.queryFn : skipToken,
    });
    const options = useMemo<SupplierOption[]>(() => [
        ...(general.data?.items ?? []),
        ...(fragrance.data?.items ?? []),
    ].map((supplier) => ({
        slug: supplier.slug,
        name: supplier.name,
        currency: supplier.currency,
        country: supplier.country,
    })), [general.data, fragrance.data]);
    return {
        options,
        isLoading: general.isLoading || fragrance.isLoading,
        isError: general.isError || fragrance.isError,
    };
}
