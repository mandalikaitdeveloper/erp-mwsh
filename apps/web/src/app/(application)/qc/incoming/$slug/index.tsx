import { createFileRoute } from "@tanstack/react-router";
import { ParamQCIncomingSchema, QueryQCIncomingSchema, type QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { requirePermission } from "@/features/auth/require-permission";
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
    loader: ({ context, params }) =>
        context.queryClient.prefetchQuery(incomingQueries.detail(ParamQCIncomingSchema.parse(params).slug)),
    component: IncomingDetailRoute,
});

function IncomingDetailRoute() {
    const { slug } = Route.useParams();
    return <IncomingDetailPage key={slug} slug={slug} listSearch={Route.useSearch().queue} />;
}
