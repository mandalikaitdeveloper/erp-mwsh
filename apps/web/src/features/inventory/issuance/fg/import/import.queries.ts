import { queryOptions, skipToken } from "@tanstack/react-query";
import * as importService from "./import.service";

export const IMPORT_QUERY_ROOT = ["inventory", "fg", "issuance", "import"] as const;

export const importQueries = {
    /** `importId` undefined: no import yet, the query stays inactive (`skipToken`). */
    status: (importId?: string) =>
        queryOptions({
            queryKey: [...IMPORT_QUERY_ROOT, "status", importId ?? "idle"],
            queryFn: importId ? () => importService.getStatus(importId) : skipToken,
        }),
};
