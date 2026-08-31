import { PERMISSIONS } from "@/shared/permissions";
import { useRmCandidates } from "../use.candidates";
import { RmCandidatesList } from "./candidates-list";

export function RmOrderCandidatesCard() {
    const now = new Date();
    const { data, isLoading, isError, refetch } = useRmCandidates(now.getMonth() + 1, now.getFullYear());

    return <RmCandidatesList title="RM Perlu Diorder Bulan Ini" subtitle="RM dengan Work Order disetujui periode berjalan." data={data} isLoading={isLoading} isError={isError} refetch={refetch} readPerm={PERMISSIONS.purchase.poRead} createPerm={PERMISSIONS.purchase.poCreate} detailPerm={PERMISSIONS.purchase.poRead} />;
}
