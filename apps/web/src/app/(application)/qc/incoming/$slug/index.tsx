import { createFileRoute } from "@tanstack/react-router";
import { ParamQCIncomingSchema, QueryQCIncomingSchema, type QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { incomingQueries } from "@/features/qc/incoming/incoming.queries";
import { IncomingDetailPage } from "@/features/qc/incoming/components";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/incoming/$slug/")({
    validateSearch: (search: Record<string, unknown>): { queue?: QueryQCIncomingDTO } => {
        const queue = QueryQCIncomingSchema.safeParse(search.queue);
        return queue.success ? { queue: queue.data } : {};
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.incomingRead),
    // The detail component shows 404 and other errors; a failed prefetch does not block the page.
    loader: async ({ context, params }) => {
        const currentScope = () => authScopeFromStore(context.store);
        const slug = ParamQCIncomingSchema.parse(params).slug;
        const detail = incomingQueries.detail(slug, currentScope(), currentScope);
        await context.queryClient.query({ ...detail, staleTime: "static" }).catch(() => undefined);
    },
    component: IncomingDetailRoute,
});

function IncomingDetailRoute() {
    const { slug } = Route.useParams();
    return <IncomingDetailPage key={slug} slug={slug} listSearch={Route.useSearch().queue} />;
}
