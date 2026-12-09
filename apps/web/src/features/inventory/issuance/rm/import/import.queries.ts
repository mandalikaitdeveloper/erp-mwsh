import { queryOptions, skipToken } from "@tanstack/react-query";
import * as importService from "./import.service";

export const RM_IMPORT_QUERY_ROOT = ["inventory", "issuance", "rm", "import"] as const;

export const rmImportQueries = {
    /** `importId` undefined: no import yet, the query stays inactive (`skipToken`). */
    status: (importId?: string) =>
        queryOptions({
            queryKey: [...RM_IMPORT_QUERY_ROOT, "status", importId ?? "idle"],
            queryFn: importId ? () => importService.getStatus(importId) : skipToken,
        }),
};
