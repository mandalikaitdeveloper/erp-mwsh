import { nextListPage } from "@erp/shared/lib/boundary";
import { infiniteQueryOptions, queryOptions, skipToken } from "@tanstack/react-query";
import type {
  QueryItemIssuanceDTO,
  QueryItemIssuanceEntryDTO,
  QueryItemIssuanceItemsDTO,
  QueryItemIssuanceRekapDTO,
} from "@erp/shared/item/issuance/issuance.schema";
import * as issuanceService from "./issuance.service";
import type { ItemIssuanceType } from "./issuance.service";

export const ITEM_ISSUANCE_KEY = "item.issuance";

// Keys split by type, tab, and params, so cached pages of FG and RM never mix (FD05).
export const itemIssuanceQueries = {
  list: (type: ItemIssuanceType, params: QueryItemIssuanceDTO) =>
    queryOptions({
      queryKey: [ITEM_ISSUANCE_KEY, type, "list", params],
      queryFn: () => issuanceService.list(type, params),
    }),
  rekap: (type: ItemIssuanceType, params: QueryItemIssuanceRekapDTO | undefined) =>
    queryOptions({
      queryKey: [ITEM_ISSUANCE_KEY, type, "rekap", params],
      queryFn: params ? () => issuanceService.rekap(type, params) : skipToken,
    }),
  entry: (type: ItemIssuanceType, params: QueryItemIssuanceEntryDTO | undefined) =>
    queryOptions({
      queryKey: [ITEM_ISSUANCE_KEY, type, "entry", params],
      queryFn: params ? () => issuanceService.entry(type, params) : skipToken,
    }),
  eligibleItems: (type: ItemIssuanceType, params: QueryItemIssuanceItemsDTO | undefined) =>
    queryOptions({
      queryKey: [ITEM_ISSUANCE_KEY, type, "items", params],
      queryFn: params ? () => issuanceService.eligibleItems(type, params) : skipToken,
    }),
  // Every page of the channel lookup; the hooks load the pages until the last one (100 per page).
  channels: (params: { is_active?: boolean } = {}) =>
    infiniteQueryOptions({
      queryKey: [ITEM_ISSUANCE_KEY, "channels", params],
      initialPageParam: 1,
      queryFn: ({ pageParam }) => issuanceService.channels({ ...params, page: pageParam, take: 100 }),
      getNextPageParam: (lastPage) => nextListPage(lastPage),
    }),
};
