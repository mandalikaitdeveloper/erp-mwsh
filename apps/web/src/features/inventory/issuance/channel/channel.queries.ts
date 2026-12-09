import { nextListPage } from "@erp/shared/lib/boundary";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import * as channelService from "./channel.service";
import type { QueryIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";

export const INVENTORY_FG_ISSUANCE_CHANNEL_KEY = "inventory.fg.issuance.channel";

export const channelQueries = {
    list: (params: QueryIssuanceChannelDTO = {}) =>
        queryOptions({
            queryKey: [INVENTORY_FG_ISSUANCE_CHANNEL_KEY, params],
            queryFn: () => channelService.list(params),
        }),
    all: (params: Omit<QueryIssuanceChannelDTO, "page"> = {}) =>
        infiniteQueryOptions({
            queryKey: [INVENTORY_FG_ISSUANCE_CHANNEL_KEY, "all", params],
            initialPageParam: 1,
            queryFn: ({ pageParam }) => channelService.list({ ...params, page: pageParam, take: 100 }),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
        }),
};
