import { createFileRoute } from "@tanstack/react-router";
import { candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { useGeneralLocalRmCandidates } from "@/features/purchase/po/candidates/use.candidates";
import { usePageTitle } from "@/components/providers/page-title";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

const period = () => { const now = new Date(); return { month: now.getMonth() + 1, year: now.getFullYear() }; };
export const Route = createFileRoute("/(application)/purchase/candidates/general-local/")({
    loader: ({ context }) => context.queryClient.ensureQueryData(candidatesQueries.generalLocal(period())),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.purchase.candidatesGeneralRead),
    component: GeneralLocalCandidatesPage,
});
function GeneralLocalCandidatesPage() { usePageTitle("RM General Local Perlu Diorder"); const { month, year } = period(); const query = useGeneralLocalRmCandidates(month, year); return <div className="flex w-full flex-col gap-5"><div><h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold uppercase tracking-tight text-transparent">RM General Local Perlu Diorder</h1><p className="text-sm font-medium text-muted-foreground">RM dengan supplier utama lokal non-fragrance.</p></div><RmCandidatesList title="RM General Local Perlu Diorder" subtitle="RM dengan supplier utama lokal non-fragrance." data={query.data} isLoading={query.isLoading} isError={query.isError} refetch={query.refetch} readPerm={PERMISSIONS.purchase.candidatesGeneralRead} createPerm={PERMISSIONS.purchase.poCreate} detailPerm={PERMISSIONS.purchase.poRead} /></div>; }
