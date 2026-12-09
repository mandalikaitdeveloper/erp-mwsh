import { queryOptions } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import * as sheetService from "./sheet.service";
import type { ResponseResyncAllStatusSupplierSheetDTO } from "./sheet.schema";

export const SUPPLIER_SHEET_KEY = "suppliers.sheet";

export const supplierSheetQueries = {
    /** Progress of the full-sheet resync. The hook sets `enabled`, the polling interval, and the stale rules. */
    resyncAllStatus: () =>
        queryOptions<ResponseResyncAllStatusSupplierSheetDTO, ApiClientError>({
            queryKey: [SUPPLIER_SHEET_KEY, "resyncAllStatus"],
            queryFn: () => sheetService.getResyncAllStatus(),
        }),
};
