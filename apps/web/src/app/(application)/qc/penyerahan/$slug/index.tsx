import { createFileRoute } from "@tanstack/react-router";
import { ParamQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { startQuery } from "@/lib/loader-prefetch";
import { requirePermission } from "@/features/auth/require-permission";
import { PenyerahanDetailPage } from "@/features/qc/penyerahan/components";
import { penyerahanQueries } from "@/features/qc/penyerahan/penyerahan.queries";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/penyerahan/$slug/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.penyerahanRead),
    // The detail shows 404 and other errors itself.
    loader: ({ context, params }) => startQuery(context.queryClient, penyerahanQueries.detail(ParamQCPenyerahanSchema.parse(params).slug), { revalidate: true }),
    component: PenyerahanDetailRoute,
});

function PenyerahanDetailRoute() {
    const { slug } = Route.useParams();
    return <PenyerahanDetailPage slug={slug} />;
}
