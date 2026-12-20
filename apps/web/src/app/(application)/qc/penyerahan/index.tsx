import { createFileRoute } from "@tanstack/react-router";
import { startQuery } from "@/lib/loader-prefetch";
import { requirePermission } from "@/features/auth/require-permission";
import { PenyerahanPage } from "@/features/qc/penyerahan/components";
import { parsePenyerahanSearch } from "@/features/qc/penyerahan/penyerahan-search";
import { penyerahanQueries } from "@/features/qc/penyerahan/penyerahan.queries";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/penyerahan/")({
    validateSearch: parsePenyerahanSearch,
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.penyerahanRead),
    // The page shows list errors itself, so the loader does not wait (FD05).
    loader: ({ context, deps: { search } }) => {
        if (search.tab === "ready") {
            const { tab: _tab, ...query } = search;
            startQuery(context.queryClient, penyerahanQueries.lots(query), { revalidate: true });
        } else {
            const { tab: _tab, ...query } = search;
            startQuery(context.queryClient, penyerahanQueries.list(query), { revalidate: true });
        }
    },
    component: PenyerahanRoute,
});

function PenyerahanRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <PenyerahanPage search={search} onSearch={(next) => void navigate({ search: next, replace: true })} />;
}
