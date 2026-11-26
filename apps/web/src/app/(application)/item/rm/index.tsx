import { createFileRoute } from "@tanstack/react-router";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/item/rm/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.rmRead),
    component: RmItemPage,
});

function RmItemPage() {
    return <ItemListPage type="rm" />;
}
