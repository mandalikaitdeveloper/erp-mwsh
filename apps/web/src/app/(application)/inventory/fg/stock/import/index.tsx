import { createFileRoute } from "@tanstack/react-router";
import { FGStockImportWizard } from "@/features/inventory/monitoring/fg/stock/import/components";

export const Route = createFileRoute("/(application)/inventory/fg/stock/import/")({
    component: () => <FGStockImportWizard />,
});
