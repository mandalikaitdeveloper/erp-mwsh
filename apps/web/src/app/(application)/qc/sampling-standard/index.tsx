import { createFileRoute } from "@tanstack/react-router";
import { QueryQCSamplingStandardSchema, type QueryQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { SamplingStandardListPage } from "@/features/qc/sampling-standard/components/sampling-standard-list-page";
import { requireSamplingStandardRead } from "@/features/qc/sampling-standard/require-sampling-standard-read";
import { parseListSearch } from "@/lib/list-search";

export const Route = createFileRoute("/(application)/qc/sampling-standard/")({
    beforeLoad: requireSamplingStandardRead,
    validateSearch: (search): QueryQCSamplingStandardDTO => {
        const { status, page, take } = parseListSearch(QueryQCSamplingStandardSchema, search);
        return { status, page, take };
    },
    component: () => <SamplingStandardListPage search={Route.useSearch()} />,
});
