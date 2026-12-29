import { queryOptions } from "@tanstack/react-query";
import type { RequestSplitPreviewDTO } from "@erp/shared/purchase/po/split/split.schema";
import * as splitService from "./split.service";

export const SPLIT_KEY = "purchase.po.split";

export const splitKeys = {
    all: [SPLIT_KEY] as const,
    preview: (slug: string, body: RequestSplitPreviewDTO) => [...splitKeys.all, "preview", slug, body] as const,
};

export const splitQueries = {
    // A read of the whole input (ui.md U6): the version, the kind, the parts, and the rest. A changed input is a new key.
    // staleTime 0: an input that was read before is read again, because the draft changes after any writer.
    preview: (slug: string, body: RequestSplitPreviewDTO) =>
        queryOptions({
            queryKey: splitKeys.preview(slug, body),
            queryFn: () => splitService.previewSplit(slug, body),
            staleTime: 0,
        }),
};
