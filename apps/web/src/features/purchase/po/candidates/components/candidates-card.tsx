import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Printer } from "lucide-react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { candidatesQueries } from "../candidates.queries";
import { printCandidates } from "../candidates-print";
import { candidatesNeedLiveRate } from "../candidates.totals";
import { RmCandidatesList } from "./candidates-list";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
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
    const user = useAtomValue(currentUserAtom);
    const [printBlocked, setPrintBlocked] = useState(false);
    const rows = query.data ?? [];
    // Same query key as the list's IDR approximation, so the print shares the cached snapshot.
    // Locked rows print with their own snapshot; fetch (and wait for) the live rate only when an unlocked foreign row needs it.
    const needsLiveRate = candidatesNeedLiveRate(rows);
    const rateQuery = useQuery({ ...exchangeRateQueries.rates(), enabled: needsLiveRate });

    if (!has(readPermission)) return null;

    const now = new Date();
    const printPeriod = period ?? { month: now.getMonth() + 1, year: now.getFullYear() };
    const preparedBy = user
        ? { fullName: `${user.profile.first_name} ${user.profile.last_name ?? ""}`.trim(), position: user.position?.name ?? user.role, division: user.division?.name ?? "" }
        : undefined;
    const handlePrint = () => {
        setPrintBlocked(!printCandidates({ category, period: printPeriod, rows, rateSnapshot: rateQuery.data, preparedBy }));
    };

    return (
        <RmCandidatesList
            scope={category}
            viewKey={`${category}:${period?.year ?? ""}-${period?.month ?? ""}`}
            title="Kebutuhan dari WO"
            subtitle={printBlocked ? "Pop-up diblokir browser. Izinkan pop-up untuk mencetak laporan." : "Bahan baku dengan WO disetujui pada periode terpilih yang dapat ditambahkan ke draf kategori ini."}
            headerAction={
                <div className="flex shrink-0 items-center gap-2">
                    <MonthPicker
                        value={period}
                        onChange={(v) => onPeriodChange(v.month, v.year)}
                        placeholder="Pilih bulan"
                        className="w-40 shrink-0"
                    />
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="font-bold shadow-none"
                        disabled={query.isLoading || query.isError || rows.length === 0 || (needsLiveRate && rateQuery.isLoading)}
                        onClick={handlePrint}
                    >
                        <Printer className="mr-2 size-4" aria-hidden /> Cetak / PDF
                    </Button>
                </div>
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
