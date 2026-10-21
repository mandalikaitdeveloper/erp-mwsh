import { queryOptions } from "@tanstack/react-query";
import * as anchorGroupService from "./anchor-group.service";
import type {
    QueryRmAnchorGroupDTO,
    QueryRmAnchorGroupPreviewDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

export const ANCHOR_GROUP_KEY = "forecast.settings.anchor-group";

export const anchorGroupKeys = {
    all: [ANCHOR_GROUP_KEY] as const,
    list: (params: QueryRmAnchorGroupDTO = {}) => [ANCHOR_GROUP_KEY, "list", params] as const,
    detail: (id: number) => [ANCHOR_GROUP_KEY, "detail", id] as const,
    preview: (id: number, params: QueryRmAnchorGroupPreviewDTO) =>
        [ANCHOR_GROUP_KEY, "preview", id, params] as const,
    materials: (params: QueryFGRecipeDTO = {}) =>
        ["forecast.rm.anchor-groups.materials", params] as const,
};

export const anchorGroupQueries = {
    list: (params: QueryRmAnchorGroupDTO = {}) =>
        queryOptions({
            queryKey: anchorGroupKeys.list(params),
            queryFn: () => anchorGroupService.list(params),
            staleTime: 30_000,
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: anchorGroupKeys.detail(id),
            queryFn: () => anchorGroupService.detail(id),
        }),
    preview: (id: number, params: QueryRmAnchorGroupPreviewDTO) =>
        queryOptions({
            queryKey: anchorGroupKeys.preview(id, params),
            queryFn: () => anchorGroupService.preview(id, params),
        }),
    materials: (params: QueryFGRecipeDTO = {}) => {
        const queryKey: readonly [string, QueryFGRecipeDTO] = anchorGroupKeys.materials(params);
        return queryOptions({
            queryKey,
            queryFn: () => anchorGroupService.materials(params),
        });
    },
};
