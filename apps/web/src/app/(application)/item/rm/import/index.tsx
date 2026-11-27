import { createFileRoute } from "@tanstack/react-router";
import { ItemImportPage } from "@/features/item/import/components/item-import-page";
import { requirePermission } from "@/features/auth/require-permission";
import { validateItemImportSearch } from "@/features/item/import/import-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/item/rm/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.rmRead),
    validateSearch: validateItemImportSearch,
    component: RmItemImportPage,
});

function RmItemImportPage() {
    return <ItemImportPage type="rm" />;
}
