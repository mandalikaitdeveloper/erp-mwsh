import { queryOptions } from "@tanstack/react-query";
import * as rmCategoryService from "./rm-category.service";
import type { QueryRMCategoryDTO } from "./rm-category.schema";

export const RM_CATEGORY_PICKER_KEY = "master.rm-category";

export const rmCategoryPickerQueries = {
    list: (params: QueryRMCategoryDTO) =>
        queryOptions({
            queryKey: [RM_CATEGORY_PICKER_KEY, params],
            queryFn: () => rmCategoryService.list(params),
        }),
};
