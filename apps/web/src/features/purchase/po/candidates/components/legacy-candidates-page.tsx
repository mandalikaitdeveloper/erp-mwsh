import { skipToken, useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError } from "@/lib/api";
import { PurchaseOrderCategoryRadio } from "@/features/purchase/po/components/po-category-radio";
import { PurchaseOrderEmptyState } from "@/features/purchase/po/components/po-list-states";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { legacyCandidateCategories } from "../candidates.access";
import { legacyCandidatesPeriod, type LegacyCandidatesSearchDTO } from "../candidates.legacy-search";
import { candidatesQueries } from "../candidates.queries";
import { isLegacyFlowRow } from "../candidates.source";
import { PurchaseOrderCandidatesCard } from "./candidates-card";

export const LEGACY_EMPTY_TITLE = "Tidak ada unit lama yang belum selesai";
export const LEGACY_EMPTY_HINT = "Semua unit lama sudah teralokasi penuh.";

type LegacyCandidatesPageProps = {
    search?: LegacyCandidatesSearchDTO;
    onPatchSearch: (next: Partial<LegacyCandidatesSearchDTO>) => void;
};

/**
 * "Kandidat WO Lama" (BR17, AC32): the legacy Kandidat WO card moved out of the PO list. It lists unfinished legacy units of
 * one category. With none, or when the category read answers 403 (no legacy unit is left to read), it shows the empty state.
 */
export function LegacyCandidatesPage({ search = {}, onPatchSearch }: LegacyCandidatesPageProps) {
    usePageTitle("Kandidat WO Lama");
    const { has } = usePermissions();
    const categories = legacyCandidateCategories(has).map((value) => ({ value, label: PURCHASE_ORDER_CATEGORY_LABELS[value] }));
    const active = categories.find((option) => option.value === search.category) ?? categories[0];
    const category: PurchaseOrderCategoryDTO | undefined = active?.value;
    const period = legacyCandidatesPeriod(search);

    // The same query as the card: one request, shared through the cache. Without a category it sends nothing (FD10).
    const options = candidatesQueries.list(category ?? "LOCAL", period);
    const query = useQuery({ queryKey: options.queryKey, queryFn: category === undefined ? skipToken : options.queryFn });
    const forbidden = query.error instanceof ApiClientError && query.error.status === 403;
    const isEmpty = category === undefined || forbidden || (query.isSuccess && !query.data.some(isLegacyFlowRow));

    return (
        <div className="flex w-full min-w-0 flex-col gap-4">
            <header className="flex min-w-0 flex-col gap-3">
                <h1 className="min-w-0 text-balance text-2xl font-bold tracking-tight text-primary">Kandidat WO Lama</h1>
                <Alert>
                    <Info aria-hidden />
                    <AlertDescription>Halaman ini hanya untuk unit lama yang belum selesai. Unit baru diproses di Rekomendasi.</AlertDescription>
                </Alert>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    <PurchaseOrderCategoryRadio category={category} categories={categories} onCategoryChange={(value) => onPatchSearch({ category: value })} />
                    <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold">Periode</span>
                        <MonthPicker value={period} onChange={(next) => onPatchSearch({ month: next.month, year: next.year })} placeholder="Pilih bulan" className="w-40 shrink-0" />
                    </div>
                </div>
            </header>
            {isEmpty || active === undefined ? (
                <PurchaseOrderEmptyState title={LEGACY_EMPTY_TITLE} hint={LEGACY_EMPTY_HINT} />
            ) : (
                <PurchaseOrderCandidatesCard
                    key={active.value}
                    category={active.value}
                    categoryLabel={active.label}
                    period={period}
                    onPeriodChange={(month, year) => onPatchSearch({ month, year })}
                    legacyOnly
                    showPeriodPicker={false}
                />
            )}
        </div>
    );
}
