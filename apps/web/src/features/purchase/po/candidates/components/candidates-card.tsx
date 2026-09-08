import { useQuery } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { candidatesQueries } from "../candidates.queries";
import { RmCandidatesList } from "./candidates-list";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "../../po-permissions";

export function PurchaseOrderCandidatesCard({
    category,
    period,
    onPeriodChange,
}: {
    category: PurchaseOrderCategoryDTO;
    period: { month: number; year: number } | undefined;
    onPeriodChange: (month: number, year: number) => void;
}) {
    const query = useQuery(candidatesQueries.list(category, period ?? {}));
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
