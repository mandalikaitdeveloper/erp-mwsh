import { createFileRoute } from "@tanstack/react-router";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { QueryOutletSchema } from "@/features/outlet/outlet.schema";
import { OutletList } from "@/features/outlet/components";

export const Route = createFileRoute("/(application)/outlet/")({
    validateSearch: (search) => QueryOutletSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(outletQueries.list(deps.search)),
    component: () => <OutletList />,
});
