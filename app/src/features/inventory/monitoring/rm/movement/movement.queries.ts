import { queryOptions } from "@tanstack/react-query";
import * as movementService from "./movement.service";
import type { QueryRMMovementDTO } from "./movement.schema";

export const rmMovementQueries = {
    list: (params: QueryRMMovementDTO) =>
        queryOptions({ queryKey: ["monitoring.rm.movement", params], queryFn: () => movementService.list(params) }),
};
