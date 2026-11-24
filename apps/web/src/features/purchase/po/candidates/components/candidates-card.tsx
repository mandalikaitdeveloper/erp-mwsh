import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { candidatesApproversQueries } from "../candidates-approvers.queries";
import { addToPoBlockedReason } from "../candidates-units";
import { candidatesQueries } from "../candidates.queries";
import { printCandidates } from "../candidates-print";
import { candidatesNeedLiveRate } from "../candidates.totals";
import { CandidatesApprovers } from "./candidates-approvers";
import { CandidatesUnits } from "./candidates-units";
import { RmCandidatesList } from "./candidates-list";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { usePermissions } from "@/features/auth/use.permissions";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
import { poPermission } from "../../po-permissions";
import { printFailureMessage } from "@/lib/utils/print-host";

export function PurchaseOrderCandidatesCard({
    category,
    categoryLabel,
    period,
    onPeriodChange,
}: {
    category: PurchaseOrderCategoryDTO;
    /** Names the category in the title when the page shows one card per category. */
    categoryLabel?: string;
    period: { month: number; year: number } | undefined;
    onPeriodChange: (month: number, year: number) => void;
}) {
    const query = useQuery(candidatesQueries.list(category, period ?? {}));
    const readPermission = poPermission(category, "read");
    const { has } = usePermissions();
    const queryClient = useQueryClient();
    const [printError, setPrintError] = useState<string | null>(null);
    const rows = query.data ?? [];
    // Same query key as the list's IDR approximation, so the print shares the cached snapshot.
    // Locked rows print with their own snapshot; fetch (and wait for) the live rate only when an unlocked foreign row needs it.
    const needsLiveRate = candidatesNeedLiveRate(rows);
    const rateQuery = useQuery({ ...exchangeRateQueries.rates(), enabled: needsLiveRate });
    // The same query as the signature boxes: one request, after the list loads. "Tambah ke PO" waits for a released unit (BR28).
    const now = new Date();
    const printPeriod = period ?? { month: now.getMonth() + 1, year: now.getFullYear() };
    const approvers = useQuery({ ...candidatesApproversQueries.list(category, printPeriod), enabled: query.isSuccess });

    if (!has(readPermission)) return null;

    // Starts the print in the click task; a print that cannot start shows its message under the title (AC47).
    // "Cetak / PDF" prints every row; "Cetak terpilih" prints the selection only (AC46).
    const handlePrint = (printRows: typeof rows) => {
        setPrintError(null);
        // The approvers of the whole list and the main group sign-off load right before the print opens, so the presigned image URLs are fresh (N8).
        const loadApprovals = () => queryClient.query({ ...candidatesApproversQueries.list(category, printPeriod), staleTime: 0 });
        printCandidates({ category, period: printPeriod, rows: printRows, rateSnapshot: rateQuery.data, partial: printRows.length < rows.length }, loadApprovals)
            .catch((error: unknown) => setPrintError(printFailureMessage(error)));
    };

    return (
        <RmCandidatesList
            scope={category}
            viewKey={`${category}:${period?.year ?? ""}-${period?.month ?? ""}`}
            title={categoryLabel ? `Kebutuhan dari WO (${categoryLabel})` : "Kebutuhan dari WO"}
            subtitle={printError ?? "WO periode terpilih yang belum seluruhnya masuk draf. Setujui atau koreksi WO draf sebelum menambahkannya ke draf."}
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
                        onClick={() => handlePrint(rows)}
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
            onPrintSelected={handlePrint}
            unitsSlot={approvers.data ? <CandidatesUnits units={approvers.data.units} period={printPeriod} /> : null}
            addBlockedReason={addToPoBlockedReason(approvers.data?.units)}
            approverSlot={<CandidatesApprovers category={category} period={printPeriod} />}
        />
    );
}
