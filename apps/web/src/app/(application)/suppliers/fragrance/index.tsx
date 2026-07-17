import { createFileRoute } from "@tanstack/react-router";
import { fragranceQueries } from "@/features/suppliers/fragrance/fragrance.queries";
import { QueryFragranceSchema } from "@/features/suppliers/fragrance/fragrance.schema";
import { FragranceList } from "@/features/suppliers/fragrance/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/suppliers/fragrance/")({
    validateSearch: (search) => QueryFragranceSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(fragranceQueries.list(deps.search)),
    beforeLoad: () => requirePermission(jotaiStore, PERMISSIONS.supplier.fragranceRead),
    component: FragranceListPage,
});

function FragranceListPage() {
    return <FragranceList />;
}
