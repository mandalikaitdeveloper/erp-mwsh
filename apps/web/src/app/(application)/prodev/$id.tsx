import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Skeleton } from "@/components/ui/skeleton";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { ProdevDetail } from "@/features/prodev/components/detail";
import { parseDetailTab, type ProdevDetailTab } from "@/features/prodev/prodev.labels";

export const Route = createFileRoute("/(application)/prodev/$id")({
    // The return type keeps `tab` optional for links; the page falls back to the first tab.
    validateSearch: (search: Record<string, unknown>): { tab?: ProdevDetailTab } => ({ tab: parseDetailTab(search.tab) }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.prodev.read),
    loader: ({ context, params }) =>
        context.queryClient.query({ ...projectionQueries.detail(params.id), staleTime: "static" }),
    pendingComponent: () => <Skeleton className="h-8 w-64" />,
    component: ProdevDetailPage,
});

function ProdevDetailPage() {
    const { id } = Route.useParams();
    const { tab } = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
        <ProdevDetail
            id={id}
            tab={tab ?? "ringkasan"}
            onTabChange={(next) => void navigate({ search: (prev) => ({ ...prev, tab: next }), replace: true })}
        />
    );
}
