import { queryOptions } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import * as sheetService from "./sheet.service";
import type { ResponseResyncAllStatusRMSheetDTO } from "@erp/shared/inventory/rm/sheet/sheet.schema";

export const INVENTORY_RM_SHEET_KEY = "inventory.rm.sheet";

export const rmSheetQueries = {
    /** Progress of the full-sheet resync. The hook sets `enabled`, the polling interval, and the stale rules. */
    resyncAllStatus: () =>
        queryOptions<ResponseResyncAllStatusRMSheetDTO, ApiClientError>({
            queryKey: [INVENTORY_RM_SHEET_KEY, "resyncAllStatus"],
            queryFn: () => sheetService.getResyncAllStatus(),
        }),
};
