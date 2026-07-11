import { queryOptions } from "@tanstack/react-query";
import * as fgTransferService from "./fg-transfer.service";
import type { QueryFGTransferDTO } from "./fg-transfer.schema";

export const fgTransferQueries = {
    list: (params: QueryFGTransferDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.fg.transfer", "list", params],
            queryFn: () => fgTransferService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.fg.transfer", "detail", id],
            queryFn: () => fgTransferService.detail(id),
        }),
};
