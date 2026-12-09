import { queryOptions, skipToken } from "@tanstack/react-query";
import * as unitService from "./unit.service";
import type { QueryUnitDTO } from "@erp/shared/master/unit/unit.schema";

export const INVENTORY_UNIT_KEY = "inventory.unit";
/** Root of the unit picker (RM and FG forms, filters). A unit write refreshes it with the unit list. */
export const UNIT_PICKER_KEY = "master.unit";

export const inventoryUnitQueries = {
    /** `params` undefined: the query stays inactive (`skipToken`). */
    list: (params?: QueryUnitDTO) =>
        queryOptions({
            queryKey: [INVENTORY_UNIT_KEY, params],
            queryFn: params ? () => unitService.list(params) : skipToken,
        }),
    /** `id` undefined: the query stays inactive (`skipToken`). */
    detail: (id?: number) =>
        queryOptions({
            queryKey: [INVENTORY_UNIT_KEY, id ?? "noop"],
            queryFn: id === undefined ? skipToken : () => unitService.detail(id),
        }),
};

export const unitPickerQueries = {
    list: (params: QueryUnitDTO) =>
        queryOptions({
            queryKey: [UNIT_PICKER_KEY, params],
            queryFn: () => unitService.list(params),
        }),
};
