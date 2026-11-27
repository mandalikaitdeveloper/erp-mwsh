import { queryOptions } from "@tanstack/react-query";
import type { QueryItemCategoryDTO } from "@erp/shared/item/category/category.schema";
import * as categoryService from "./category.service";

export const ITEM_CATEGORY_KEY = "item.category";

export const itemCategoryQueries = {
  list: (params: QueryItemCategoryDTO) =>
    queryOptions({
      queryKey: [ITEM_CATEGORY_KEY, params],
      queryFn: () => categoryService.list(params),
    }),
};
