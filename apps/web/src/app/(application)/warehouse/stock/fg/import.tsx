import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { ItemStockImportPage } from "@/features/warehouse/stock/import/components/item-stock-import-page";
import { validateItemStockImportSearch } from "@/features/warehouse/stock/import/import-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/stock/fg/import")({
    // The import needs the write key of FG item stock at every step (FS01). The API answers 403 for a user without it.
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgWrite),
    validateSearch: validateItemStockImportSearch,
    component: ItemStockFgImportPage,
});

function ItemStockFgImportPage() {
    return <ItemStockImportPage type="fg" />;
}
