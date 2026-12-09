import { queryOptions } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import * as sheetService from "./sheet.service";
import type { ResponseResyncAllStatusDTO } from "./sheet.schema";

export const INVENTORY_FG_SHEET_KEY = "inventory.fg.sheet";

export const fgSheetQueries = {
    /** Progress of the full-sheet resync. The hook sets `enabled`, the polling interval, and the stale rules. */
    resyncAllStatus: () =>
        queryOptions<ResponseResyncAllStatusDTO, ApiClientError>({
            queryKey: [INVENTORY_FG_SHEET_KEY, "resyncAllStatus"],
            queryFn: () => sheetService.getResyncAllStatus(),
        }),
};
