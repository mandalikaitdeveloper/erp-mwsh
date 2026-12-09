import { queryOptions, skipToken } from "@tanstack/react-query";
import * as issuanceService from "./issuance.service";
import type {
    QueryRMIssuanceDTO,
    QueryRMIssuanceRekapDTO,
} from "@erp/shared/inventory/issuance/rm/issuance.schema";

// Root key of every RM issuance query. A cache helper addresses it by this constant (FA06).
export const RM_ISSUANCE_QUERY_ROOT = ["inventory", "issuance", "rm"] as const;

export const rmIssuanceQueries = {
    list: (params: QueryRMIssuanceDTO) =>
        queryOptions({
            queryKey: [...RM_ISSUANCE_QUERY_ROOT, "list", params],
            queryFn: () => issuanceService.list(params),
        }),
    rekap: (params: QueryRMIssuanceRekapDTO | undefined) =>
        queryOptions({
            queryKey: [...RM_ISSUANCE_QUERY_ROOT, "rekap", params],
            queryFn: params ? () => issuanceService.rekap(params) : skipToken,
        }),
};
