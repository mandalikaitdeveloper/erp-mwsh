import { queryOptions, skipToken } from "@tanstack/react-query";
import type { QueryProdevSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import * as signOffService from "./sign-off.service";

export const PRODEV_SIGN_OFF_KEY = "prodev.sign-off";

// A missing id or period gates the query with skipToken (FD10).
export const prodevSignOffQueries = {
    view: (id: string | null, params: QueryProdevSignOffDTO | null) =>
        queryOptions({
            queryKey: [PRODEV_SIGN_OFF_KEY, id, params],
            queryFn: id && params ? () => signOffService.get(id, params) : skipToken,
        }),
};
