import { createFileRoute } from "@tanstack/react-router";
import { candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { useGeneralImportRmCandidates } from "@/features/purchase/po/candidates/use.candidates";
import { usePageTitle } from "@/components/providers/page-title";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

const period = () => { const now = new Date(); return { month: now.getMonth() + 1, year: now.getFullYear() }; };
export const Route = createFileRoute("/(application)/purchase/candidates/general-import/")({
    loader: ({ context }) => context.queryClient.ensureQueryData(candidatesQueries.generalImport(period())),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.purchase.candidatesGeneralRead),
    component: GeneralImportCandidatesPage,
});
function GeneralImportCandidatesPage() { usePageTitle("RM General Import Perlu Diorder"); const { month, year } = period(); const query = useGeneralImportRmCandidates(month, year); return <div className="flex w-full flex-col gap-5"><div><h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold uppercase tracking-tight text-transparent">RM General Import Perlu Diorder</h1><p className="text-sm font-medium text-muted-foreground">RM dengan supplier utama import non-fragrance.</p></div><RmCandidatesList title="RM General Import Perlu Diorder" subtitle="RM dengan supplier utama import non-fragrance." data={query.data} isLoading={query.isLoading} isError={query.isError} refetch={query.refetch} readPerm={PERMISSIONS.purchase.candidatesGeneralRead} createPerm={PERMISSIONS.purchase.poCreate} detailPerm={PERMISSIONS.purchase.poRead} /></div>; }
