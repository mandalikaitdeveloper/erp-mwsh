import type { ForecastArchiveScopeDTO } from "@erp/shared/forecast/history/history.schema";
import { BadRequestError } from "../../../../lib/errors.js";

export const HISTORY_CAPTURE_MAX_ROWS = 50_000;

/** FG cap counts every requested monthly cell; RM cap counts material entities. */
export const assertHistoryCaptureSize = (scope: ForecastArchiveScopeDTO, entities: number, horizon: number): void => {
    const count = scope === "RM" ? entities : entities * horizon;
    if (count > HISTORY_CAPTURE_MAX_ROWS) {
        throw new BadRequestError("Snapshot melebihi batas 50.000 baris. Kurangi horizon atau jumlah material.");
    }
};
