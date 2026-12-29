import { createFileRoute } from "@tanstack/react-router";
import { LegacyCandidatesPage } from "@/features/purchase/po/candidates/components/legacy-candidates-page";
import { requireLegacyCandidatesCategory } from "@/features/purchase/po/candidates/candidates.legacy-guard";
import { parseLegacyCandidatesSearch } from "@/features/purchase/po/candidates/candidates.legacy-search";

export const Route = createFileRoute("/(application)/purchase/candidates/")({
    validateSearch: parseLegacyCandidatesSearch,
    // UX only (FS01): a candidate key and the read key of the category. The API decides.
    beforeLoad: ({ context, search }) => requireLegacyCandidatesCategory(context.store, search),
    component: LegacyCandidatesRoute,
});

function LegacyCandidatesRoute() {
    const navigate = Route.useNavigate();
    return (
        <LegacyCandidatesPage
            search={Route.useSearch()}
            onPatchSearch={(next) => void navigate({ search: (current) => ({ ...current, ...next }) })}
        />
    );
}
