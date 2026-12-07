import { queryOptions } from "@tanstack/react-query";
import { LIST_TAKE_DEFAULT } from "@erp/shared/lib/boundary";
import type { QueryQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import * as service from "./sampling-standard.service";

const STALE_TIME = 30_000;
const draftQuery = { status: "DRAFT", take: 1 } as const;
const pageParams = (query: Partial<QueryQCSamplingStandardDTO>): QueryQCSamplingStandardDTO => ({
    ...query,
    page: query.page ?? 1,
    take: query.take ?? LIST_TAKE_DEFAULT,
});

export const samplingStandardKeys = {
    all: ["qc.sampling-standard"] as const,
    list: (query: Partial<QueryQCSamplingStandardDTO> = {}) => [...samplingStandardKeys.all, "list", pageParams(query)] as const,
    draftProbe: () => [...samplingStandardKeys.all, "draft-probe"] as const,
    detail: (slug: string) => [...samplingStandardKeys.all, "detail", slug] as const,
};

export const samplingStandardQueries = {
    list: (query: Partial<QueryQCSamplingStandardDTO> = {}) => {
        const queryKey = samplingStandardKeys.list(query);
        return queryOptions({ queryKey, queryFn: () => service.list(queryKey[2]), staleTime: STALE_TIME });
    },
    draftProbe: () => queryOptions({
        queryKey: samplingStandardKeys.draftProbe(),
        queryFn: () => service.list(draftQuery),
        staleTime: STALE_TIME,
    }),
    detail: (slug: string) => queryOptions({
        queryKey: samplingStandardKeys.detail(slug),
        queryFn: () => service.detail(slug),
    }),
};
