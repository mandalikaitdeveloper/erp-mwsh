import { createFileRoute } from "@tanstack/react-router";
import { ItemImportPage } from "@/features/item/import/components/item-import-page";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/item/rm/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.rmRead),
    component: RmItemImportPage,
});

function RmItemImportPage() {
    return <ItemImportPage type="rm" />;
}
