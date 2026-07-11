import { createFileRoute } from "@tanstack/react-router";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { QuerySupplierSchema } from "@/features/suppliers/supplier.schema";
import { SupplierList } from "@/features/suppliers/components";

export const Route = createFileRoute("/(application)/inventory/rm/suppliers/")({
    validateSearch: (search) => QuerySupplierSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(supplierQueries.list(deps.search)),
    component: SupplierListPage,
});

function SupplierListPage() {
    return <SupplierList />;
}
