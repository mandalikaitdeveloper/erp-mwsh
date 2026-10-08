import { queryOptions } from "@tanstack/react-query";
import type { QueryOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import * as viewService from "./view.service";

export const VIEW_QUERY_ROOT = ["outlet-view"] as const;
export const viewQueries = {
    grid: (accountScope: string, kind: OutletUploadKindDTO, query: QueryOutletViewDTO) => queryOptions({
        queryKey: [...VIEW_QUERY_ROOT, accountScope, kind, query],
        queryFn: () => viewService.grid(kind, query),
        staleTime: 0,
        refetchOnMount: "always",
        refetchOnWindowFocus: "always",
        retry: false,
    }),
};
