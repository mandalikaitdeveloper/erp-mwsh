import { createFileRoute } from "@tanstack/react-router";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { requirePermission } from "@/features/auth/require-permission";
import { validateFgListSearch } from "@/features/item/fg/builder/builder-search";
import { FgBuilderPanelHost } from "@/features/item/fg/builder/components/fg-builder-panel-host";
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

function FgItemPage() {
    return (
        <>
            <ItemListPage type="fg" />
            <FgBuilderPanelHost />
        </>
    );
}
