import { queryOptions } from "@tanstack/react-query";
import * as meService from "./me.service";

export const meQueries = {
    profile: () =>
        queryOptions({
            queryKey: ["me", "profile"],
            queryFn: () => meService.getProfile(),
        }),
};
