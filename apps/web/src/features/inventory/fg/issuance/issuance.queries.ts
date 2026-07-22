import { queryOptions, skipToken } from "@tanstack/react-query";
import * as issuanceService from "./issuance.service";
import type {
    QueryIssuanceDTO,
    QueryIssuanceRekapDTO,
} from "@erp/shared/inventory/fg/issuance/issuance.schema";

export const ISSUANCE_QUERY_ROOT = ["inventory", "fg", "issuance"] as const;

export const issuanceQueries = {
    list: (params: QueryIssuanceDTO) =>
        queryOptions({
            queryKey: [...ISSUANCE_QUERY_ROOT, "list", params],
            queryFn: () => issuanceService.list(params),
        }),
    rekap: (params: QueryIssuanceRekapDTO | undefined) =>
        queryOptions({
            queryKey: [...ISSUANCE_QUERY_ROOT, "rekap", params],
            queryFn: params ? () => issuanceService.rekap(params) : skipToken,
        }),
};
