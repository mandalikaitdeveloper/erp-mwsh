import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import * as channelService from "./channel.service";
import type { QueryIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";

export const channelQueries = {
    list: (params: QueryIssuanceChannelDTO = {}) =>
        queryOptions({
            queryKey: ["inventory.fg.issuance.channel", params],
            queryFn: () => channelService.list(params),
        }),
    all: (params: Omit<QueryIssuanceChannelDTO, "page"> = {}) =>
        infiniteQueryOptions({
            queryKey: ["inventory.fg.issuance.channel", "all", params],
            initialPageParam: 1,
            queryFn: ({ pageParam }) => channelService.list({ ...params, page: pageParam, take: 100 }),
            getNextPageParam: (lastPage) =>
                lastPage.page * lastPage.take < lastPage.total ? lastPage.page + 1 : undefined,
        }),
};
