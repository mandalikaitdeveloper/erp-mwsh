import { createFileRoute } from "@tanstack/react-router";
import { outletCountQueries } from "@/features/inventory/transaction/count/outlet/outlet-count.queries";
import { QueryOutletCountSchema } from "@/features/inventory/transaction/count/outlet/outlet-count.schema";
import { OutletCountList } from "@/features/inventory/transaction/count/outlet/components";
import { OutletCountDetail } from "@/features/inventory/transaction/count/outlet/components/outlet-count-detail";

export const Route = createFileRoute("/(application)/inventory/count/outlet/")({
    validateSearch: (s) => QueryOutletCountSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        if (deps.search.id) {
            return context.queryClient.ensureQueryData(
                outletCountQueries.detail(deps.search.id),
            );
        }
        return context.queryClient.ensureQueryData(
            outletCountQueries.list({ ...deps.search }),
        );
    },
    component: RouteComponent,
});

function RouteComponent() {
    const search = Route.useSearch();
    if (search.id) {
        return <OutletCountDetail id={search.id} />;
    }
    return <OutletCountList />;
}
