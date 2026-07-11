import { createFileRoute } from "@tanstack/react-router";
import { outletQueries } from "@/features/inventory/outlet/outlet.queries";
import { QueryOutletSchema } from "@/features/inventory/outlet/outlet.schema";
import { OutletList } from "@/features/inventory/outlet/components";

export const Route = createFileRoute("/(application)/outlets/")({
    validateSearch: (search) => QueryOutletSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(outletQueries.list(deps.search)),
    component: () => <OutletList />,
});
