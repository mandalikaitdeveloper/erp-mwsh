import { queryOptions } from "@tanstack/react-query";
import * as outletSupplyService from "./outlet-supply.service";

export const OUTLET_SUPPLY_KEY = "warehouse.outlet-supply";

export const outletSupplyQueries = {
    options: () =>
        queryOptions({
            queryKey: [OUTLET_SUPPLY_KEY, "options"],
            queryFn: () => outletSupplyService.listOutletOptions(),
        }),
};
