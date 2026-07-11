import { createFileRoute } from "@tanstack/react-router";
import { fragranceQueries } from "@/features/suppliers/fragrance/fragrance.queries";
import { QueryFragranceSchema } from "@/features/suppliers/fragrance/fragrance.schema";
import { FragranceList } from "@/features/suppliers/fragrance/components";

export const Route = createFileRoute("/(application)/inventory/rm/suppliers/fragrance/")({
    validateSearch: (search) => QueryFragranceSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(fragranceQueries.list(deps.search)),
    component: FragranceListPage,
});

function FragranceListPage() {
    return <FragranceList />;
}
