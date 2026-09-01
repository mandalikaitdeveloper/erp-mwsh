import { useQuery } from "@tanstack/react-query";
import { candidatesQueries } from "../candidates.queries";
import { RmCandidatesList } from "./candidates-list";
import { poPermission, type PurchaseOrderCategory } from "../../po-permissions";

const config: Record<PurchaseOrderCategory, {
    query: typeof candidatesQueries.fragrance;
}> = {
    FRAGRANCE: { query: candidatesQueries.fragrance },
    IMPORT: { query: candidatesQueries.generalImport },
    LOCAL: { query: candidatesQueries.generalLocal },
};

export function PurchaseOrderCandidatesCard({ category }: { category: PurchaseOrderCategory }) {
    const now = new Date();
    const item = config[category];
    const query = useQuery(item.query({ month: now.getMonth() + 1, year: now.getFullYear() }));
    const readPermission = poPermission(category, "read");

    return <RmCandidatesList scope={category} title="Kandidat RM Work Order" subtitle="RM dengan Work Order disetujui periode berjalan yang dapat ditambahkan ke Draft kategori ini." data={query.data} isLoading={query.isLoading} isError={query.isError} refetch={query.refetch} readPerm={readPermission} createPerm={poPermission(category, "write")} detailPerm={readPermission} />;
}
