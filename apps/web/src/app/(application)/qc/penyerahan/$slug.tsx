import { createFileRoute } from "@tanstack/react-router";
import { ParamQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { penyerahanQueries } from "@/features/qc/penyerahan/penyerahan.queries";
import { PenyerahanDetailPage } from "@/features/qc/penyerahan/components/penyerahan-detail";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/penyerahan/$slug")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.penyerahanRead),
    // The page shows 404 and other errors itself; a failed prefetch does not block it.
    loader: async ({ context, params }) => {
        const slug = ParamQCPenyerahanSchema.parse(params).slug;
        await context.queryClient.query({ ...penyerahanQueries.detail(slug), staleTime: "static" }).catch(() => undefined);
    },
    component: PenyerahanDetailRoute,
});

function PenyerahanDetailRoute() {
    const { slug } = Route.useParams();
    return <PenyerahanDetailPage slug={slug} />;
}
