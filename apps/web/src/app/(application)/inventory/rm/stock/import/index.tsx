import { createFileRoute } from "@tanstack/react-router";
import { RMStockImportWizard } from "@/features/inventory/rm/stock/import/components";

export const Route = createFileRoute("/(application)/inventory/rm/stock/import/")({
    component: () => <RMStockImportWizard />,
});
