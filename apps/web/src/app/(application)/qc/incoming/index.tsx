import { createFileRoute } from "@tanstack/react-router";
import { QueryQCIncomingSchema, type QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { incomingQueries } from "@/features/qc/incoming/incoming.queries";
import { IncomingListPage } from "@/features/qc/incoming/components";
import { PERMISSIONS } from "@/shared/permissions";

// An invalid search string falls back to the default list instead of an error page.
const parseSearch = (search: Record<string, unknown>): QueryQCIncomingDTO => {
    const parsed = QueryQCIncomingSchema.safeParse(search);
    return parsed.success ? parsed.data : QueryQCIncomingSchema.parse({});
};

export const Route = createFileRoute("/(application)/qc/incoming/")({
    validateSearch: parseSearch,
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
