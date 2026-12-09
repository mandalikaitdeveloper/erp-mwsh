import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { fragranceQueries } from "@/features/suppliers/fragrance/fragrance.queries";
import { QueryFragranceSchema } from "@/features/suppliers/fragrance/fragrance.schema";
import { FragranceList } from "@/features/suppliers/fragrance/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/suppliers/fragrance/")({
    validateSearch: (search) => parseListSearch(QueryFragranceSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        void context.queryClient.query(fragranceQueries.list(deps.search)).catch(() => undefined);
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.supplier.fragranceRead),
    component: FragranceListPage,
});

function FragranceListPage() {
    return <FragranceList />;
}
