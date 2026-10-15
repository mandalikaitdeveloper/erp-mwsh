import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ApiClientError } from "@/lib/api";
import { integrationClientQueries } from "@/features/integration-client/integration-client.queries";
import { IntegrationClientDetail } from "@/features/integration-client/components/integration-client-detail";

export const Route = createFileRoute("/(application)/integration-client/$code")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.system.integrationRead),
    loader: ({ context, params }) => context.queryClient.ensureQueryData(integrationClientQueries.detail(params.code)),
    errorComponent: IntegrationClientError,
    component: IntegrationClientDetailPage,
});

function IntegrationClientDetailPage() {
    const { code } = Route.useParams();
    return <IntegrationClientDetail code={code} />;
}

function IntegrationClientError({ error }: ErrorComponentProps) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
        <div className="space-y-3">
            <p role="alert" className="text-destructive">{notFound ? "Client integrasi tidak ditemukan." : "Gagal memuat client integrasi."}</p>
            <Link to="/integration-client" className="text-primary">Kembali ke daftar</Link>
        </div>
    );
}
