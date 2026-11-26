import { queryOptions } from "@tanstack/react-query";
import type { QueryItemDTO } from "@erp/shared/item/item.schema";
import * as rmService from "./rm.service";

export const ITEM_RM_KEY = "item.rm";

export const itemRmQueries = {
  list: (params: QueryItemDTO) =>
    queryOptions({
      queryKey: [ITEM_RM_KEY, params],
      queryFn: () => rmService.list(params),
    }),
  detail: (id: string) =>
    queryOptions({
      queryKey: [ITEM_RM_KEY, id],
      queryFn: () => rmService.detail(id),
    }),
};
