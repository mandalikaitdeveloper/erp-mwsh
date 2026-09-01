import { useQuery } from "@tanstack/react-query";
import { candidatesQueries } from "../candidates.queries";
import { RmCandidatesList } from "./candidates-list";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission, type PurchaseOrderCategory } from "../../po-permissions";

const config: Record<PurchaseOrderCategory, {
    query: typeof candidatesQueries.fragrance;
}> = {
    FRAGRANCE: { query: candidatesQueries.fragrance },
    IMPORT: { query: candidatesQueries.generalImport },
    LOCAL: { query: candidatesQueries.generalLocal },
};

export function PurchaseOrderCandidatesCard({
    category,
    period,
    onPeriodChange,
}: {
    category: PurchaseOrderCategory;
    period: { month: number; year: number } | undefined;
    onPeriodChange: (month: number, year: number) => void;
}) {
    const item = config[category];
    const query = useQuery(item.query(period ?? {}));
    const readPermission = poPermission(category, "read");
    const { has } = usePermissions();

    if (!has(readPermission)) return null;

    return (
        <RmCandidatesList
            scope={category}
            title="Kandidat RM Work Order"
            subtitle="RM dengan Work Order disetujui pada periode terpilih yang dapat ditambahkan ke Draft kategori ini."
            headerAction={
                <MonthPicker
                    value={period}
                    onChange={(v) => onPeriodChange(v.month, v.year)}
                    placeholder="Pilih bulan"
                    className="w-40 shrink-0"
                />
            }
            data={query.data}
            isLoading={query.isLoading}
            isError={query.isError}
            refetch={query.refetch}
            readPerm={readPermission}
            createPerm={poPermission(category, "write")}
            detailPerm={readPermission}
        />
    );
}
