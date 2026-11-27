import { createFileRoute } from "@tanstack/react-router";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { requirePermission } from "@/features/auth/require-permission";
import { validateItemListSearch } from "@/features/item/item-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/item/fg/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.fgRead),
    validateSearch: validateItemListSearch,
    component: FgItemPage,
});

function FgItemPage() {
    return <ItemListPage type="fg" />;
}
