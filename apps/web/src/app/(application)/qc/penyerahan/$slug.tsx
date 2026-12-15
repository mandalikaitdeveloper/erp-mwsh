import { createFileRoute } from "@tanstack/react-router";
import { ParamQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { requirePermission } from "@/features/auth/require-permission";
import { penyerahanQueries } from "@/features/qc/penyerahan/penyerahan.queries";
import { usePenyerahanDetail } from "@/features/qc/penyerahan/use.penyerahan";
import { QCError, QCLoading, QCPageHeader } from "@/features/qc/components/qc-ui";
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

// The object page body (lines, "Ajukan", "Balik", "Cetak") comes with T28; this route holds the guard and the prefetch.
function PenyerahanDetailRoute() {
    const { slug } = Route.useParams();
    const { data, isLoading, isError, refetch } = usePenyerahanDetail(slug);
    usePageTitle("Penyerahan");
    if (isLoading) return <QCLoading />;
    if (isError || !data) return <QCError message="Gagal memuat Penyerahan." onRetry={() => void refetch()} />;
    return <QCPageHeader title={data.penyerahan_number ?? "Draf Penyerahan"} subtitle={`QC Incoming ${data.incoming.incoming_number}`} />;
}
