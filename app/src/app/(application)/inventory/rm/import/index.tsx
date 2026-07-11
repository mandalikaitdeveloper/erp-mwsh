import { createFileRoute } from "@tanstack/react-router";
import { RMImportWizard } from "@/features/inventory/rm/import/components";

export const Route = createFileRoute("/(application)/inventory/rm/import/")({
    component: RMImportPage,
});

function RMImportPage() {
    return <RMImportWizard />;
}
