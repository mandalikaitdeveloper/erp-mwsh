import { useCallback, useMemo } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { Banknote } from "lucide-react";
import type { PurchasePaymentTermStatusDTO } from "@erp/shared/purchase/payment/payment-term-status";
import { usePageTitle } from "@/components/providers/page-title";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PAYMENT_TAB_LABELS } from "../payment.labels";
import {
    PAYMENT_TABS,
    paymentListFilters,
    paymentSearchForTab,
    parsePaymentSearch,
    type PaymentSearch,
    type PaymentTab,
} from "../payment-search";
import { usePaymentSummary } from "../use.payment";
import { isPaymentFiltered, PaymentFilters } from "./payment-filters";
import { PaymentCards } from "./payment-cards";
import { PaymentTermsTab } from "./payment-terms-tab";

const route = getRouteApi("/(application)/purchase/payment/");

/** Search state of the page: the URL holds the tab and every filter (FD04). A change keeps the tab and drops invalid values. */
function usePaymentSearchState() {
    const search = route.useSearch();
    const navigate = route.useNavigate();
    const go = useCallback((update: (previous: PaymentSearch) => PaymentSearch) => {
        void navigate({ search: (previous) => update(parsePaymentSearch(previous)) });
    }, [navigate]);
    const patch = useCallback((next: Partial<PaymentSearch>) => go((previous) => parsePaymentSearch({ ...previous, ...next })), [go]);
    const setTab = useCallback((tab: PaymentTab) => go((previous) => paymentSearchForTab(previous, tab)), [go]);
    const reset = useCallback(() => go((previous) => parsePaymentSearch({ tab: previous.tab })), [go]);
    // A card click opens the tab `Termin` with that status; Outstanding clears it (ui.md → Cards).
    const selectStatus = useCallback((status: PurchasePaymentTermStatusDTO | undefined) => {
        go((previous) => parsePaymentSearch({ ...paymentSearchForTab(previous, "terms"), ...(status === undefined ? {} : { status }) }));
    }, [go]);
    return { search, patch, setTab, reset, selectStatus };
}

/**
 * Purchase Payment (BR17): a list report with a summary header (DS-F02): title, tabs, filter row, cards, then the list of
 * the active tab. The page has no create action; the tab `Termin` has one direct row action.
 */
export function PaymentPage() {
    usePageTitle("Purchase Payment");
    const { search: urlSearch, patch, setTab, reset, selectStatus } = usePaymentSearchState();
    const search = useMemo(() => parsePaymentSearch(urlSearch), [urlSearch]);
    const filters = useMemo(() => paymentListFilters(search), [search]);
    const showCards = search.tab !== "forecast";
    const summary = usePaymentSummary(filters, showCards);
    const termsQuery = useMemo(
        () => ({
            ...filters,
            ...(search.status ? { status: search.status } : {}),
            ...(search.due_from ? { due_from: search.due_from } : {}),
            ...(search.due_to ? { due_to: search.due_to } : {}),
        }),
        [filters, search.status, search.due_from, search.due_to],
    );

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2.5 text-primary"><Banknote className="size-5" aria-hidden="true" /></div>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Purchase Payment</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Pantau termin, riwayat pembayaran, invoice, dan jadwal pembayaran PO.</p>
                </div>
            </div>

            <Tabs value={search.tab} onValueChange={(next) => setTab(PAYMENT_TABS.find((candidate) => candidate === next) ?? "terms")}>
                <TabsList>
                    {PAYMENT_TABS.map((value) => <TabsTrigger key={value} value={value}>{PAYMENT_TAB_LABELS[value]}</TabsTrigger>)}
                </TabsList>
            </Tabs>

            <PaymentFilters search={search} onChange={patch} onReset={reset} />

            {showCards && (
                <PaymentCards
                    summary={summary.data}
                    isLoading={summary.isLoading}
                    isError={summary.isError}
                    onRetry={() => { void summary.refetch(); }}
                    onSelectStatus={selectStatus}
                />
            )}

            {search.tab === "terms" && <PaymentTermsTab query={termsQuery} filtered={isPaymentFiltered(search)} onReset={reset} />}
            {/* The tabs Riwayat Pembayaran, Monitoring Invoice, and Forecast mount here in T30. */}
            {search.tab !== "terms" && <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">Tab {PAYMENT_TAB_LABELS[search.tab]} belum tersedia.</p>}
        </div>
    );
}
