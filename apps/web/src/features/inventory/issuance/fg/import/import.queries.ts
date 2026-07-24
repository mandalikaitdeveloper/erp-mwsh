import { queryOptions } from "@tanstack/react-query";
import * as importService from "./import.service";

export const IMPORT_QUERY_ROOT = ["inventory", "fg", "issuance", "import"] as const;

export const importQueries = {
    status: (importId: string) =>
        queryOptions({
            queryKey: [...IMPORT_QUERY_ROOT, "status", importId],
            queryFn: () => importService.getStatus(importId),
        }),
};
