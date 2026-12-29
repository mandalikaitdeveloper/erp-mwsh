import { queryOptions } from "@tanstack/react-query";
import type { RequestMergePreviewDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import * as mergeService from "./merge.service";

export const MERGE_KEY = "purchase.po.merge";

export const mergeKeys = {
    all: [MERGE_KEY] as const,
    preview: (body: RequestMergePreviewDTO) => [...mergeKeys.all, "preview", body] as const,
};

export const mergeQueries = {
    // A read of the whole input (ui.md U6): the drafts, their versions, and the main draft. A changed input is a new key.
    // staleTime 0: an input that was read before is read again, because a draft changes after any writer.
    preview: (body: RequestMergePreviewDTO) =>
        queryOptions({
            queryKey: mergeKeys.preview(body),
            queryFn: () => mergeService.previewMerge(body),
            staleTime: 0,
        }),
};
