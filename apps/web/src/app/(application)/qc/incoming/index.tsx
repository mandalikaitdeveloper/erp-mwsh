import { parseListSearch } from "@/lib/list-search";
import { createFileRoute } from "@tanstack/react-router";
import { QueryQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { incomingQueries } from "@/features/qc/incoming/incoming.queries";
import { IncomingListPage } from "@/features/qc/incoming/components";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/incoming/")({
    validateSearch: (search) => parseListSearch(QueryQCIncomingSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.incomingRead),
    // The page shows list errors itself; a failed prefetch does not block it.
    loader: ({ context, deps }) => { void context.queryClient.query(incomingQueries.list(deps.search)).catch(() => undefined); },
    component: IncomingListRoute,
});

function IncomingListRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <IncomingListPage search={search} onPatch={(next) => void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true })} />;
}
