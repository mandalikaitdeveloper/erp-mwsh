import { queryOptions } from "@tanstack/react-query";
import * as issuanceService from "./issuance.service";
import type {
    QueryIssuanceDTO,
    QueryIssuanceRekapDTO,
} from "@erp/shared/inventory/fg/issuance/issuance.schema";

export const issuanceQueries = {
    list: (params: QueryIssuanceDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.issuance", params],
            queryFn: () => issuanceService.list(params),
        }),
    rekap: (params: QueryIssuanceRekapDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.issuance.rekap", params],
            queryFn: () => issuanceService.rekap(params),
        }),
};
