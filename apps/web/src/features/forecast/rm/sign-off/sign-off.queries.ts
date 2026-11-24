import { queryOptions, skipToken } from "@tanstack/react-query";
import type { QueryRmSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import * as signOffService from "./sign-off.service";

export const RM_SIGN_OFF_KEY = "forecast.rm.sign-off";

// A null input (Master RM has no group, so no panel) gates the query with skipToken (FD10).
export const rmSignOffQueries = {
    view: (params: QueryRmSignOffDTO | null) =>
        queryOptions({ queryKey: [RM_SIGN_OFF_KEY, params], queryFn: params ? () => signOffService.getRm(params) : skipToken }),
};
