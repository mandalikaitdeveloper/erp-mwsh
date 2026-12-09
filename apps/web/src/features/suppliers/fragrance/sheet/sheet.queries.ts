import { queryOptions } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import * as sheetService from "./sheet.service";
import type { ResponseResyncAllStatusFragranceSheetDTO } from "./sheet.schema";

export const FRAGRANCE_SUPPLIER_SHEET_KEY = "fragrance-suppliers.sheet";

export const fragranceSheetQueries = {
    /** Progress of the full-sheet resync. The hook sets `enabled`, the polling interval, and the stale rules. */
    resyncAllStatus: () =>
        queryOptions<ResponseResyncAllStatusFragranceSheetDTO, ApiClientError>({
            queryKey: [FRAGRANCE_SUPPLIER_SHEET_KEY, "resyncAllStatus"],
            queryFn: () => sheetService.getResyncAllStatus(),
        }),
};
