import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { ItemStockImportPage } from "@/features/warehouse/item-stock/import/components/item-stock-import-page";
import { validateItemStockImportSearch } from "@/features/warehouse/item-stock/import/import-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/rm/import")({
    // The import needs the write key of RM item stock at every step (FS01). The API answers 403 for a user without it.
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmWrite),
    validateSearch: validateItemStockImportSearch,
    component: ItemStockRmImportPage,
});

function ItemStockRmImportPage() {
    return <ItemStockImportPage type="rm" />;
}
