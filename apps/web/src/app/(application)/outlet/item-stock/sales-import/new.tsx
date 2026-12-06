import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletSalesImportPage } from "@/features/warehouse/item-stock/outlet-sales/components/outlet-sales-import-page";
import { validateOutletSalesImportSearch } from "@/features/warehouse/item-stock/outlet-sales/outlet-sales-state";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/item-stock/sales-import/new")({
    // The wizard needs the import key at every step (FS01). The API answers 403 for a user without it.
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.itemStockSalesImport),
    validateSearch: validateOutletSalesImportSearch,
    component: OutletSalesImportPage,
});
