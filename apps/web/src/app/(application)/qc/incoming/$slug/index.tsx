import { createFileRoute } from "@tanstack/react-router";
import { ParamQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { incomingQueries } from "@/features/qc/incoming/incoming.queries";
import { IncomingDetailPage } from "@/features/qc/incoming/components";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/incoming/$slug/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.incomingRead),
    // The detail component shows 404 and other errors; a failed prefetch does not block the page.
    loader: ({ context, params }) =>
        context.queryClient.prefetchQuery(incomingQueries.detail(ParamQCIncomingSchema.parse(params).slug)),
    component: IncomingDetailRoute,
});

function IncomingDetailRoute() {
    const { slug } = Route.useParams();
    return <IncomingDetailPage slug={slug} />;
}
