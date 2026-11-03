import { queryOptions } from "@tanstack/react-query";
import * as bufferService from "./buffer.service";
import type { QueryRmForecastBufferDTO } from "@erp/shared/forecast/rm/buffer.schema";

export const BUFFER_KEY = "forecast.rm.buffer";

// The server caps buffers at 100 (BR6), so one page of 100 holds every choice.
const CHOICES_PARAMS: QueryRmForecastBufferDTO = { take: 100 };

export const bufferQueries = {
    list: (params: QueryRmForecastBufferDTO = {}) =>
        queryOptions({
            queryKey: [BUFFER_KEY, "list", params] as const,
            queryFn: () => bufferService.list(params),
            staleTime: 30_000,
        }),
    choices: () =>
        queryOptions({
            queryKey: [BUFFER_KEY, "list", CHOICES_PARAMS] as const,
            queryFn: () => bufferService.list(CHOICES_PARAMS),
            staleTime: 30_000,
        }),
    active: () =>
        queryOptions({
            queryKey: [BUFFER_KEY, "active"] as const,
            queryFn: () => bufferService.active(),
            staleTime: 30_000,
        }),
};
