import { createFileRoute } from "@tanstack/react-router";
import { QueryQCHandoverSchema, type QueryQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { handoverQueries } from "@/features/qc/handover/handover.queries";
import { HandoverListPage } from "@/features/qc/handover/components";
import { PERMISSIONS } from "@/shared/permissions";

// An invalid search string falls back to the default list instead of an error page.
const parseSearch = (search: Record<string, unknown>): QueryQCHandoverDTO => {
    const parsed = QueryQCHandoverSchema.safeParse(search);
    return parsed.success ? parsed.data : QueryQCHandoverSchema.parse({});
};

export const Route = createFileRoute("/(application)/qc/handover/")({
    validateSearch: parseSearch,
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
