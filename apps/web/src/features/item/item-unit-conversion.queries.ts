import { infiniteQueryOptions, queryOptions, skipToken } from "@tanstack/react-query";
import { nextListPage } from "@erp/shared/lib/boundary";
import * as service from "./item-unit-conversion.service";

export const ITEM_UNIT_CONVERSION_KEY = "master.unit-conversion";
export const itemUnitConversionQueries = {
  list: (baseUnitId: number | null) => infiniteQueryOptions({
    queryKey: [ITEM_UNIT_CONVERSION_KEY, "list", baseUnitId],
    initialPageParam: 1,
    queryFn: baseUnitId === null ? skipToken : ({ pageParam }) => service.list({ base_unit_id: baseUnitId, page: pageParam, take: 100 }),
    getNextPageParam: nextListPage,
  }),
  detail: (id: number | null) => queryOptions({
    queryKey: [ITEM_UNIT_CONVERSION_KEY, "detail", id],
    queryFn: id === null ? skipToken : () => service.detail(id),
  }),
};
