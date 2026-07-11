import { createFileRoute } from "@tanstack/react-router";
import { FragranceImportWizard } from "@/features/suppliers/fragrance/import/components";

export const Route = createFileRoute("/(application)/inventory/rm/suppliers/fragrance/import/")({
    component: FragranceImportPage,
});

function FragranceImportPage() {
    return <FragranceImportWizard />;
}
