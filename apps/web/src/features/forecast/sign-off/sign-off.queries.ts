import { queryOptions, skipToken } from "@tanstack/react-query";
import type { QueryDiscontinueSignOffDTO, QueryRmSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import * as signOffService from "./sign-off.service";

export const SIGN_OFF_KEY = "forecast.sign-off";

// A null input (Master RM has no group, so no panel) gates the query with skipToken (FD10).
export const signOffQueries = {
    rm: (params: QueryRmSignOffDTO | null) =>
        queryOptions({ queryKey: [SIGN_OFF_KEY, "rm", params], queryFn: params ? () => signOffService.getRm(params) : skipToken }),
    discontinue: (params: QueryDiscontinueSignOffDTO | null) =>
        queryOptions({ queryKey: [SIGN_OFF_KEY, "discontinue", params], queryFn: params ? () => signOffService.getDiscontinue(params) : skipToken }),
};
