import { createFileRoute } from "@tanstack/react-router";
import { ParamQCHandoverSchema } from "@erp/shared/qc/handover/handover.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { handoverQueries } from "@/features/qc/handover/handover.queries";
import { HandoverDetailPage } from "@/features/qc/handover/components";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/handover/$slug/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.handoverRead),
    // The detail component shows 404 and other errors; a failed prefetch does not block the page.
    loader: ({ context, params }) => context.queryClient.prefetchQuery(handoverQueries.detail(ParamQCHandoverSchema.parse(params).slug)),
    component: HandoverDetailRoute,
});

function HandoverDetailRoute() {
    const { slug } = Route.useParams();
    return <HandoverDetailPage slug={slug} />;
}
