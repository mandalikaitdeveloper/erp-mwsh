import { createFileRoute } from "@tanstack/react-router";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { requirePermission } from "@/features/auth/require-permission";
import { validateFgListSearch } from "@/features/item/fg/builder/builder-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/item/fg/")({
    // The list needs read. A panel needs write; an edit panel also needs read (FS01, ui.md).
    beforeLoad: ({ context, search }) => {
        requirePermission(context.store, PERMISSIONS.item.fgRead);
        if (search.panel) requirePermission(context.store, PERMISSIONS.item.fgWrite);
    },
    validateSearch: validateFgListSearch,
    component: FgItemPage,
});

// The FG list renders its own FG Builder side panel from the URL (FgItemList).
function FgItemPage() {
    return <ItemListPage type="fg" />;
}
