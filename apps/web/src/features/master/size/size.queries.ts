import { queryOptions } from "@tanstack/react-query";
import * as sizeService from "./size.service";
import type { QuerySizeDTO } from "./size.schema";

export const SIZE_PICKER_KEY = "master.size";

export const sizePickerQueries = {
    list: (params: QuerySizeDTO) =>
        queryOptions({
            queryKey: [SIZE_PICKER_KEY, params],
            queryFn: () => sizeService.list(params),
        }),
};
