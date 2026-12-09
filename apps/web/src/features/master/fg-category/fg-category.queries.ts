import { queryOptions } from "@tanstack/react-query";
import * as fgCategoryService from "./fg-category.service";
import type { QueryFGCategoryDTO } from "./fg-category.schema";

export const FG_CATEGORY_PICKER_KEY = "master.fg-category";

export const fgCategoryPickerQueries = {
    list: (params: QueryFGCategoryDTO) =>
        queryOptions({
            queryKey: [FG_CATEGORY_PICKER_KEY, params],
            queryFn: () => fgCategoryService.list(params),
        }),
};
