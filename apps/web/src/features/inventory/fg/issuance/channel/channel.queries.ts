import { queryOptions } from "@tanstack/react-query";
import * as channelService from "./channel.service";
import type { QueryChannelDTO } from "@erp/shared/inventory/fg/issuance/channel/channel.schema";

export const channelQueries = {
    list: (params: QueryChannelDTO = {}) =>
        queryOptions({
            queryKey: ["inventory.fg.issuance.channel", params],
            queryFn: () => channelService.list(params),
        }),
};
