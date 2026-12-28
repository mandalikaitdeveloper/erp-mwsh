import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { candidatesApproversQueries } from "../candidates-approvers.queries";
import { candidatesQueries } from "../candidates.queries";
import { printCandidates } from "../candidates-print";
import { candidatesNeedLiveRate } from "../candidates.totals";
import { LEGACY_ROW_HINT, isLegacyFlowRow } from "../candidates.source";
import { CandidatesApprovers } from "./candidates-approvers";
import { CandidatesUnits } from "./candidates-units";
import { RmCandidatesList } from "./candidates-list";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { usePermissions } from "@/features/auth/use.permissions";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { WO_TAB_FORECAST_KEYS, holdsWoTabForecastKey } from "../candidates.access";
import { printFailureMessage } from "@/lib/utils/print-host";

export function PurchaseOrderCandidatesCard({
    category,
    categoryLabel,
    period,
    onPeriodChange,
    legacyOnly = false,
    showPeriodPicker = true,
}: {
    category: PurchaseOrderCategoryDTO;
    /** Names the category in the title when the page shows one card per category. */
    categoryLabel?: string;
    period: { month: number; year: number } | undefined;
    onPeriodChange: (month: number, year: number) => void;
    /** The page "Kandidat WO Lama" lists legacy-flow rows only (BR17). */
    legacyOnly?: boolean;
    /** False when the page holds the period picker itself. */
    showPeriodPicker?: boolean;
}) {
    const query = useQuery(candidatesQueries.list(category, period ?? {}));
    const readPermission = poPermission(category, "read");
    const { has } = usePermissions();
    // The approvers read needs the purchase read key (api.md:250). A Forecast-only token reads the totals and sends no
    // approvers request: not for the boxes, not for the print (P4-R3-F10).
    const canReadApprovers = has(readPermission);
    const canView = canReadApprovers || holdsWoTabForecastKey(has);
    const queryClient = useQueryClient();
    const [printError, setPrintError] = useState<string | null>(null);
    // Memoized: the list resets its selection when the `data` identity changes.
    const shownData = useMemo(() => (legacyOnly ? query.data?.filter(isLegacyFlowRow) : query.data), [legacyOnly, query.data]);
    const rows = shownData ?? [];
    // Same query key as the list's IDR approximation, so the print shares the cached snapshot.
    // Locked rows print with their own snapshot; fetch (and wait for) the live rate only when an unlocked foreign row needs it.
    const needsLiveRate = candidatesNeedLiveRate(rows);
    const rateQuery = useQuery({ ...exchangeRateQueries.rates(), enabled: needsLiveRate });
    // The same query as the signature boxes: one request, after the list loads.
    const now = new Date();
    const printPeriod = period ?? { month: now.getMonth() + 1, year: now.getFullYear() };
    const approvers = useQuery({ ...candidatesApproversQueries.list(category, printPeriod), enabled: query.isSuccess && canReadApprovers });

    if (!canView) return null;

    // Starts the print in the click task; a print that cannot start shows its message under the title (AC47).
    // "Cetak / PDF" prints every row; "Cetak terpilih" prints the selection only (AC46).
    const handlePrint = (printRows: typeof rows) => {
        setPrintError(null);
        // The approvers of the whole list and the main group sign-off load right before the print opens, so the presigned image URLs are fresh (N8).
        const loadApprovals = () => queryClient.query({ ...candidatesApproversQueries.list(category, printPeriod), staleTime: 0 });
        printCandidates({ category, period: printPeriod, rows: printRows, rateSnapshot: rateQuery.data, partial: printRows.length < rows.length }, canReadApprovers ? loadApprovals : undefined)
            .catch((error: unknown) => setPrintError(printFailureMessage(error)));
    };

    return (
        <RmCandidatesList
            scope={category}
            viewKey={`${category}:${period?.year ?? ""}-${period?.month ?? ""}`}
            title={categoryLabel ? `Kebutuhan dari WO (${categoryLabel})` : "Kebutuhan dari WO"}
            // A new-flow row can hold a WO that is fully allocated: a list with one says so in a summary, and the old hint moves to the
            // legacy rows (P1-R2-F7). A list of legacy rows only keeps the old text.
            subtitle={printError ?? (rows.some(isLegacyFlowRow) && !rows.some((row) => !isLegacyFlowRow(row))
                ? `WO periode terpilih yang belum seluruhnya masuk draf. ${LEGACY_ROW_HINT}`
                : "Total kebutuhan pembelian dari WO periode terpilih.")}
            headerAction={
                <div className="flex shrink-0 items-center gap-2">
                    {showPeriodPicker && (
                        <MonthPicker
                            value={period}
                            onChange={(v) => onPeriodChange(v.month, v.year)}
                            placeholder="Pilih bulan"
                            className="w-40 shrink-0"
                        />
                    )}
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
            data={shownData}
            isLoading={query.isLoading}
            isError={query.isError}
            error={query.error}
            refetch={query.refetch}
            readPerm={[readPermission, ...WO_TAB_FORECAST_KEYS]}
            createPerm={poPermission(category, "write")}
            detailPerm={readPermission}
            onPrintSelected={handlePrint}
            // The approvers need the PO read key (api.md:250). A cache that an earlier token filled never renders without it (P1-R1-F1).
            unitsSlot={canReadApprovers && approvers.data ? <CandidatesUnits units={approvers.data.units} period={printPeriod} /> : null}
            approverSlot={canReadApprovers ? <CandidatesApprovers category={category} period={printPeriod} /> : null}
        />
    );
}
