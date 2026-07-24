import { queryOptions } from "@tanstack/react-query";
import * as importService from "./import.service";

export const RM_IMPORT_QUERY_ROOT = ["inventory", "issuance", "rm", "import"] as const;

export const rmImportQueries = {
    status: (importId: string) =>
        queryOptions({
            queryKey: [...RM_IMPORT_QUERY_ROOT, "status", importId],
            queryFn: () => importService.getStatus(importId),
        }),
};
