import { queryOptions, skipToken } from "@tanstack/react-query";
import type { QueryDiscontinueSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import * as signOffService from "./sign-off.service";

export const DISCONTINUE_SIGN_OFF_KEY = "forecast.discontinue.sign-off";

export const discontinueSignOffQueries = {
    view: (params: QueryDiscontinueSignOffDTO | null) =>
        queryOptions({ queryKey: [DISCONTINUE_SIGN_OFF_KEY, params], queryFn: params ? () => signOffService.getDiscontinue(params) : skipToken }),
};
