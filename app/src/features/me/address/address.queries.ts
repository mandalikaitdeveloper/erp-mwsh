import { queryOptions } from "@tanstack/react-query";
import * as meAddressService from "./address.service";

export const meAddressQueries = {
    list: () =>
        queryOptions({
            queryKey: ["me.address", "list"],
            queryFn: () => meAddressService.list(),
        }),
};
