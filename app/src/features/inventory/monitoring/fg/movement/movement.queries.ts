import { queryOptions } from "@tanstack/react-query";
import * as movementService from "./movement.service";
import type { QueryFGMovementDTO } from "./movement.schema";

export const fgMovementQueries = {
    list: (params: QueryFGMovementDTO) =>
        queryOptions({ queryKey: ["monitoring.fg.movement", params], queryFn: () => movementService.list(params) }),
};
