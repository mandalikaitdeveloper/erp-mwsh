import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { validateFgBuilderSearch } from "@/features/item/fg/builder/builder-search";
import { FgBuilderPage } from "@/features/item/fg/builder/components/fg-builder-page";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/item/fg/builder/")({
    validateSearch: validateFgBuilderSearch,
    // Create needs write. Edit (with id) needs read AND write (ui.md, FS01).
    beforeLoad: ({ context, search }) => {
        requirePermission(context.store, PERMISSIONS.item.fgWrite);
        if (search.id) requirePermission(context.store, PERMISSIONS.item.fgRead);
    },
    component: FgBuilderRoutePage,
});

function FgBuilderRoutePage() {
    const { id } = Route.useSearch();
    return <FgBuilderPage id={id} />;
}
