import { createFileRoute, redirect } from "@tanstack/react-router";
import { validateFgBuilderSearch, validateFgListSearch } from "@/features/item/fg/builder/builder-search";

// The FG Builder is a side panel of the FG list (ui.md → FG Builder). This route stays only for old links.
// The target route checks the permissions of create and edit (FQ04).
export const Route = createFileRoute("/(application)/item/fg/builder/")({
    validateSearch: validateFgBuilderSearch,
    beforeLoad: ({ search }) => {
        if (search.id) {
            throw redirect({ to: "/item/fg", search: validateFgListSearch({ panel: "edit", id: search.id }) });
        }
        throw redirect({ to: "/item/fg", search: validateFgListSearch({ panel: "create" }) });
    },
});
