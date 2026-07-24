import { queryOptions, skipToken } from "@tanstack/react-query";
import * as issuanceService from "./issuance.service";
import type {
    QueryFGIssuanceDTO,
    QueryFGIssuanceRekapDTO,
} from "@erp/shared/inventory/issuance/fg/issuance.schema";

export const ISSUANCE_QUERY_ROOT = ["inventory", "issuance", "fg"] as const;

export const issuanceQueries = {
    list: (params: QueryFGIssuanceDTO) =>
        queryOptions({
            queryKey: [...ISSUANCE_QUERY_ROOT, "list", params],
            queryFn: () => issuanceService.list(params),
        }),
    rekap: (params: QueryFGIssuanceRekapDTO | undefined) =>
        queryOptions({
            queryKey: [...ISSUANCE_QUERY_ROOT, "rekap", params],
            queryFn: params ? () => issuanceService.rekap(params) : skipToken,
        }),
};
