import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Skeleton } from "@/components/ui/skeleton";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { ProdevDetailShell } from "@/features/prodev/components/detail/detail-shell";

export const Route = createFileRoute("/(application)/prodev/$id")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.prodev.read),
    loader: ({ context, params }) =>
        context.queryClient.query({ ...projectionQueries.detail(params.id), staleTime: "static" }),
    pendingComponent: () => <Skeleton className="h-8 w-64" />,
    component: ProdevDetailPage,
});

function ProdevDetailPage() {
    const { id } = Route.useParams();
    return <ProdevDetailShell id={id} />;
}
