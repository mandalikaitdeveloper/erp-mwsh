import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { printFailureMessage } from "@/lib/utils/print-host";
import { errorAtom } from "@/shared/store";
import { recommendationErrorMessage } from "@/features/forecast/recommendation/recommendation.errors";
import {
    ALL_PURCHASE_ESTIMATE_COLUMN_KEYS,
    downloadPurchaseEstimateCsv,
    type PurchaseEstimateColumnKey,
} from "../purchase-estimate.csv";
import { printPurchaseEstimate } from "../purchase-estimate-print";
import type { PurchaseEstimateSearch } from "../purchase-estimate.search";
import { usePurchaseEstimate } from "../use.purchase-estimate";
import { PurchaseEstimateFilters, fallbackUnitOptions } from "./purchase-estimate-filters";
import { PurchaseEstimateSummary, PurchaseEstimateSummarySkeleton } from "./purchase-estimate-summary";
import { PurchaseEstimateTable } from "./purchase-estimate-table";

// The page of `/forecast/purchase-estimate` (ui.md U2). It is a read-only report: no primary action. The route file owns the
// URL, so the page takes the search and the change callback as props (plan N9).

const NOT_RELEASED = 503;
const NOT_FOUND = 404;

function LoadFailure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    const status = error instanceof ApiClientError ? error.status : null;
    const text = status === NOT_RELEASED
        ? recommendationErrorMessage(error, "approve")
        : status === NOT_FOUND
            ? "Projection tidak ditemukan. Pilih unit lain."
            : "Estimasi Pembelian tidak dapat dimuat.";
    return (
        <Alert variant="destructive">
            <AlertTitle>{text}</AlertTitle>
            <AlertDescription>
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
            </AlertDescription>
        </Alert>
    );
}

export function PurchaseEstimatePage({ search, onSearchChange }: {
    search: PurchaseEstimateSearch;
    onSearchChange: (next: PurchaseEstimateSearch) => void;
}) {
    usePageTitle("Estimasi Pembelian");
    const user = useAtomValue(currentUserAtom);
    const setError = useSetAtom(errorAtom);
    const query = usePurchaseEstimate(search);
    const [visibleKeys, setVisibleKeys] = useState<readonly PurchaseEstimateColumnKey[]>(ALL_PURCHASE_ESTIMATE_COLUMN_KEYS);
    const { data } = query;
    const options = data?.unit_options ?? fallbackUnitOptions(search);
    // The table reports its visible columns on every render; keep the same state when the list did not change.
    const rememberVisibleKeys = (keys: PurchaseEstimateColumnKey[]) =>
        setVisibleKeys((current) => (current.length === keys.length && current.every((key, index) => key === keys[index]) ? current : keys));

    const csv = () => {
        if (data) downloadPurchaseEstimateCsv(data, visibleKeys);
    };
    // The print opens in the click task, before any await (L057).
    const print = () => {
        if (!data) return;
        printPurchaseEstimate(data, {
            visibleKeys,
            origin: window.location.origin,
            preparedBy: user
                ? { fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "), position: user.position?.name ?? user.role, division: user.division?.name ?? "" }
                : undefined,
        }).catch((error: unknown) => setError({ message: printFailureMessage(error) }));
    };

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <h1 className="text-lg font-bold text-foreground">Estimasi Pembelian</h1>
            <PurchaseEstimateFilters search={search} options={options} onChange={onSearchChange} />
            {query.isLoading && (
                <>
                    <PurchaseEstimateSummarySkeleton />
                    <TableSkeleton />
                </>
            )}
            {!query.isLoading && query.isError && <LoadFailure error={query.error} onRetry={() => void query.refetch()} />}
            {data && !query.isError && (
                <>
                    <PurchaseEstimateSummary data={data} />
                    <PurchaseEstimateTable
                        data={data}
                        isFetching={query.isFetching}
                        onRefresh={() => void query.refetch()}
                        onVisibleKeysChange={rememberVisibleKeys}
                        onCsv={csv}
                        onPrint={print}
                    />
                </>
            )}
        </div>
    );
}
