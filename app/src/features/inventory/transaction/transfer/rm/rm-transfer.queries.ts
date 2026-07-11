import { queryOptions } from "@tanstack/react-query";
import * as rmTransferService from "./rm-transfer.service";
import type { QueryRMTransferDTO } from "./rm-transfer.schema";

export const rmTransferQueries = {
    list: (params: QueryRMTransferDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.rm.transfer", "list", params],
            queryFn: () => rmTransferService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.rm.transfer", "detail", id],
            queryFn: () => rmTransferService.detail(id),
        }),
};
