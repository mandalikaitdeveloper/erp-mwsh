import { queryOptions } from "@tanstack/react-query";
import type { QueryItemDTO } from "@erp/shared/item/item.schema";
import * as fgService from "./fg.service";

export const ITEM_FG_KEY = "item.fg";

export const itemFgQueries = {
  list: (params: QueryItemDTO) =>
    queryOptions({
      queryKey: [ITEM_FG_KEY, params],
      queryFn: () => fgService.list(params),
    }),
  detail: (id: string) =>
    queryOptions({
      queryKey: [ITEM_FG_KEY, id],
      queryFn: () => fgService.detail(id),
    }),
};
