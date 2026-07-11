import { queryOptions } from "@tanstack/react-query";
import * as periodService from "./period.service";
import type { QueryPeriodMovementsDTO, QueryPeriodSnapshotDTO } from "./period.schema";

export const periodQueries = {
    list: (location_id: number) =>
        queryOptions({
            queryKey: ["inventory.period.list", location_id],
            queryFn: () => periodService.list(location_id),
            enabled: location_id > 0,
        }),
    snapshot: (location_id: number, params: QueryPeriodSnapshotDTO) =>
        queryOptions({
            queryKey: ["inventory.period.snapshot", location_id, params],
            queryFn: () => periodService.getSnapshot(location_id, params),
            enabled: location_id > 0,
        }),
    movements: (location_id: number, params: QueryPeriodMovementsDTO) =>
        queryOptions({
            queryKey: ["inventory.period.movements", location_id, params],
            queryFn: () => periodService.listMovements(location_id, params),
            enabled: location_id > 0,
        }),
};
