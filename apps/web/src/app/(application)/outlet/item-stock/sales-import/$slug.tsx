import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletSalesDetail } from "@/features/warehouse/item-stock/outlet-sales/components/outlet-sales-detail";
import { outletSalesQueries } from "@/features/warehouse/item-stock/outlet-sales/outlet-sales.queries";
import { applyOutletSalesLinesPatch, validateOutletSalesLinesSearch } from "@/features/warehouse/item-stock/outlet-sales/outlet-sales-state";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/item-stock/sales-import/$slug")({
    // The page needs the read key; "Batalkan Impor" needs the import key (FS01, the API is the authority).
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.itemStockRead),
    // The input type has no required key, so a typed link names only the keys it sets.
    validateSearch: (raw: Record<string, unknown> & SearchSchemaInput) => validateOutletSalesLinesSearch(raw),
    loader: ({ context, params }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return;
        // A failed prefetch is not a route error: the page reads again and shows its own error state.
        return context.queryClient.query({ ...outletSalesQueries.detail(user.id, params.slug), staleTime: "static" }).catch(() => undefined);
    },
    pendingComponent: TableSkeleton,
    component: OutletSalesImportPage,
});

// The URL holds the state of the section "Baris". Each change writes the patch into the search of this route.
function OutletSalesImportPage() {
    const { slug } = Route.useParams();
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <OutletSalesDetail key={slug} slug={slug} search={search} onSearchChange={(patch) => void navigate({ search: (prev) => applyOutletSalesLinesPatch(prev, patch) })} />;
}
