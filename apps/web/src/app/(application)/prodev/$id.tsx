import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Skeleton } from "@/components/ui/skeleton";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { ProdevDetail } from "@/features/prodev/components/detail";
import { parseProdevDetailSearch, type ProdevDetailSearch } from "@/features/prodev/detail-search.schema";

export const Route = createFileRoute("/(application)/prodev/$id")({
    // Every param stays optional for links; the page falls back to the first tab and the paging defaults.
    validateSearch: (search: Record<string, unknown>): ProdevDetailSearch => parseProdevDetailSearch(search),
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
