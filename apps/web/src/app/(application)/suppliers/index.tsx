import { createFileRoute } from "@tanstack/react-router";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { QuerySupplierSchema } from "@/features/suppliers/supplier.schema";
import { SupplierList } from "@/features/suppliers/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/suppliers/")({
    validateSearch: (search) => QuerySupplierSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(supplierQueries.list(deps.search)),
    beforeLoad: () => requirePermission(jotaiStore, PERMISSIONS.supplier.read),
    component: SupplierListPage,
});

function SupplierListPage() {
    return <SupplierList />;
}
