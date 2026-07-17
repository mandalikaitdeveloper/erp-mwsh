import { createFileRoute } from "@tanstack/react-router";
import { SupplierImportWizard } from "@/features/suppliers/import/components";

export const Route = createFileRoute("/(application)/suppliers/import/")({
    component: SupplierImportPage,
});

function SupplierImportPage() {
    return <SupplierImportWizard />;
}
