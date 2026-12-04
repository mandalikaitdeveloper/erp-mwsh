import { parseListSearch } from "@/lib/list-search";
import { createFileRoute } from "@tanstack/react-router";
import { QueryQCHandoverSchema } from "@erp/shared/qc/handover/handover.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { handoverQueries } from "@/features/qc/handover/handover.queries";
import { HandoverListPage } from "@/features/qc/handover/components";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/handover/")({
    validateSearch: (search) => parseListSearch(QueryQCHandoverSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.handoverRead),
    // The page shows list errors itself; a failed prefetch does not block it.
    loader: ({ context, deps }) => { void context.queryClient.query(handoverQueries.list(deps.search)).catch(() => undefined); },
    component: HandoverListRoute,
});

function HandoverListRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <HandoverListPage search={search} onPatch={(next) => void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true })} />;
}
