import { createFileRoute } from "@tanstack/react-router";
import { FGImportWizard } from "@/features/inventory/fg/import/components";

export const Route = createFileRoute("/(application)/inventory/fg/import/")({
    component: FGImportPage,
});

function FGImportPage() {
    return <FGImportWizard />;
}
