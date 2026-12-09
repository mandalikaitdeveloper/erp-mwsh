import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { startQuery } from "@/lib/loader-prefetch";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { QueryOutletSchema } from "@erp/shared/outlet/outlet.schema";
import { OutletList } from "@/features/outlet/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/")({
    validateSearch: (search) => parseListSearch(QueryOutletSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, outletQueries.list(deps.search));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.read),
    component: () => <OutletList />,
});
