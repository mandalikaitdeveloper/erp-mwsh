import { queryOptions, skipToken } from "@tanstack/react-query";
import { RM_ISSUANCE_QUERY_ROOT } from "@/lib/query-roots";
import * as issuanceService from "./issuance.service";
import type {
    QueryRMIssuanceDTO,
    QueryRMIssuanceRekapDTO,
} from "@erp/shared/inventory/issuance/rm/issuance.schema";

export { RM_ISSUANCE_QUERY_ROOT };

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
