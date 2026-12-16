import { queryOptions, skipToken } from "@tanstack/react-query";
import type {
    QueryDiscontinueFgDTO,
    QueryDiscontinueMaterialDTO,
    QueryDiscontinuePeriodDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import * as discontinueService from "./discontinue.service";

export const DISCONTINUE_KEY = "forecast.discontinue";

// A null input (inactive tab, no FG chosen) gates the query with skipToken (FD10).
export const discontinueQueries = {
    fgList: (params: QueryDiscontinueFgDTO | null) =>
        queryOptions({ queryKey: [DISCONTINUE_KEY, "fg", params], queryFn: params ? () => discontinueService.listFg(params) : skipToken }),
    loss: (fgItemId: string | null, period: QueryDiscontinuePeriodDTO) =>
        queryOptions({ queryKey: [DISCONTINUE_KEY, "loss", fgItemId, period], queryFn: fgItemId ? () => discontinueService.loss(fgItemId, period) : skipToken }),
    materialList: (params: QueryDiscontinueMaterialDTO | null) =>
        queryOptions({ queryKey: [DISCONTINUE_KEY, "materials", params], queryFn: params ? () => discontinueService.listMaterials(params) : skipToken }),
};
