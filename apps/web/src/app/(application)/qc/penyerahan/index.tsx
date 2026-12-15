import { createFileRoute } from "@tanstack/react-router";
import { QueryQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { parseListSearch } from "@/lib/list-search";
import { startQuery } from "@/lib/loader-prefetch";
import { requirePermission } from "@/features/auth/require-permission";
import { penyerahanQueries } from "@/features/qc/penyerahan/penyerahan.queries";
import { PenyerahanListPage } from "@/features/qc/penyerahan/components/penyerahan-list";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/penyerahan/")({
    validateSearch: (search) => parseListSearch(QueryQCPenyerahanSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.penyerahanRead),
    // The page shows list errors itself. The factory sets take 50 (ADR 0026).
    loader: ({ context, deps }) => {
        const { take: _take, ...query } = deps.search;
        startQuery(context.queryClient, penyerahanQueries.list(query));
    },
    component: PenyerahanListRoute,
});

function PenyerahanListRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <PenyerahanListPage search={search} onPatch={(next) => void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true })} />;
}
