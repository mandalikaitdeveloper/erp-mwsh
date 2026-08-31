import { createFileRoute } from "@tanstack/react-router";
import { candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { useFragranceRmCandidates } from "@/features/purchase/po/candidates/use.candidates";
import { usePageTitle } from "@/components/providers/page-title";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

const period = () => { const now = new Date(); return { month: now.getMonth() + 1, year: now.getFullYear() }; };

export const Route = createFileRoute("/(application)/purchase/candidates/fragrance/")({
    loader: ({ context }) => context.queryClient.ensureQueryData(candidatesQueries.fragrance(period())),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.purchase.candidatesFragranceRead),
    component: FragranceCandidatesPage,
});

function FragranceCandidatesPage() {
    usePageTitle("RM Fragrance Perlu Diorder");
    const { month, year } = period();
    const query = useFragranceRmCandidates(month, year);
    return <div className="flex w-full flex-col gap-5"><div><h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold uppercase tracking-tight text-transparent">RM Fragrance Perlu Diorder</h1><p className="text-sm font-medium text-muted-foreground">RM fragrance dengan Work Order disetujui periode berjalan.</p></div><RmCandidatesList scope="fragrance" title="RM Fragrance Perlu Diorder" subtitle="RM fragrance dengan Work Order disetujui periode berjalan." data={query.data} isLoading={query.isLoading} isError={query.isError} refetch={query.refetch} readPerm={PERMISSIONS.purchase.candidatesFragranceRead} createPerm={PERMISSIONS.purchase.candidatesFragranceCreate} /></div>;
}
