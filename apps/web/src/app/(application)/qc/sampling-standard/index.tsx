import { createFileRoute } from "@tanstack/react-router";
import { QueryQCSamplingStandardSchema, type QueryQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { SamplingStandardListPage } from "@/features/qc/sampling-standard/components/sampling-standard-list-page";
import { ApiClientError } from "@/lib/api";
import { parseListSearch } from "@/lib/list-search";
import type { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export function requireSamplingStandardRead({ context }: { context: { store: typeof jotaiStore } }) {
    const user = context.store.get(currentUserAtom);
    if (user && !context.store.get(isSuperAdminAtom) && !user.permissions?.includes(PERMISSIONS.qc.incomingRead)) {
        throw new ApiClientError(403, "Akses Ditolak");
    }
}

export const Route = createFileRoute("/(application)/qc/sampling-standard/")({
    beforeLoad: requireSamplingStandardRead,
    validateSearch: (search): QueryQCSamplingStandardDTO => {
        const { status, page, take } = parseListSearch(QueryQCSamplingStandardSchema, search);
        return { status, page, take };
    },
    component: () => <SamplingStandardListPage search={Route.useSearch()} />,
});
