import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { QuerySupplierSchema } from "@/features/suppliers/supplier.schema";
import { SupplierList } from "@/features/suppliers/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/suppliers/")({
    validateSearch: (search) => parseListSearch(QuerySupplierSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        void context.queryClient.query(supplierQueries.list(deps.search)).catch(() => undefined);
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.supplier.read),
    component: SupplierListPage,
});

function SupplierListPage() {
    return <SupplierList />;
}
