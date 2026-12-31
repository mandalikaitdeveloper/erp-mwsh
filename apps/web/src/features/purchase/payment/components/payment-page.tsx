import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import type { PurchasePaymentTermStatusDTO } from "@erp/shared/purchase/payment/payment-term-status";
import type { ResponsePurchasePaymentTermDTO } from "@erp/shared/purchase/payment/payment.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TermDocumentPanel } from "@/features/purchase/po/components/term-documents/term-document-panel";
import { usePurchaseOrderDetail } from "@/features/purchase/po/use.po";
import { errorAtom } from "@/shared/store";
import { PAYMENT_TAB_LABELS } from "../payment.labels";
import { invalidatePurchasePayment } from "../payment.queries";
import {
    PAYMENT_TABS,
    paymentDueFilters,
    paymentForecastFilters,
    paymentHistoryFilters,
    paymentSearchForTab,
    parsePaymentSearch,
    type PaymentSearch,
    type PaymentTab,
} from "../payment-search";
import { usePaymentSummary } from "../use.payment";
import { isPaymentFiltered, PaymentFilters } from "./payment-filters";
import { PaymentCards } from "./payment-cards";
import { PaymentForecastTab } from "./payment-forecast-tab";
import { PaymentHistoryTab } from "./payment-history-tab";
import { PaymentInvoicesTab } from "./payment-invoices-tab";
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
    // A period click opens the tab `Termin` with that due range and no status (ui.md → Tab `Forecast`).
    const selectPeriod = useCallback((from: string, to: string) => {
        go((previous) => parsePaymentSearch({ ...paymentSearchForTab(previous, "terms"), due_from: from, due_to: to }));
    }, [go]);
    return { search, patch, setTab, reset, selectStatus, selectPeriod };
}

/**
 * Purchase Payment (BR17): a list report with a summary header (DS-F02): title, tabs, filter row, cards, then the list of
 * the active tab. The page has no create action; the tab `Termin` has one direct row action.
 */
export function PaymentPage() {
    usePageTitle("Purchase Payment");
    const { search: urlSearch, patch, setTab, reset, selectStatus, selectPeriod } = usePaymentSearchState();
    const search = useMemo(() => parsePaymentSearch(urlSearch), [urlSearch]);
    const dueFilters = useMemo(() => paymentDueFilters(search), [search]);
    const historyQuery = useMemo(() => paymentHistoryFilters(search), [search]);
    const forecastQuery = useMemo(() => paymentForecastFilters(search), [search]);
    const invoicesQuery = useMemo(() => ({ ...dueFilters, invoice: search.invoice ?? ("all" as const) }), [dueFilters, search.invoice]);
    // `Unggah Invoice` holds the row; the PO detail gives the term that the side panel `Tambah Dokumen` needs (N5).
    const [invoiceTarget, setInvoiceTarget] = useState<ResponsePurchasePaymentTermDTO | null>(null);
    const queryClient = useQueryClient();
    const setError = useSetAtom(errorAtom);
    const invoiceDetail = usePurchaseOrderDetail(invoiceTarget?.po.slug ?? null);
    const invoiceDetailFailed = invoiceTarget !== null && invoiceDetail.isError;
    useEffect(() => {
        if (!invoiceDetailFailed) return;
        setError({ message: "PO gagal dimuat. Coba lagi." });
        setInvoiceTarget(null);
    }, [invoiceDetailFailed, setError]);
    const invoiceTermIndex = invoiceTarget === null ? -1 : (invoiceDetail.data?.payment_terms?.findIndex((term) => term.slug === invoiceTarget.term_slug) ?? -1);
    const invoiceTerm = invoiceTermIndex < 0 ? undefined : invoiceDetail.data?.payment_terms?.[invoiceTermIndex];
    const filtered = isPaymentFiltered(search);
    const showCards = search.tab !== "forecast";
    const summary = usePaymentSummary(dueFilters, showCards);
    const termsQuery = useMemo(
        () => ({
            ...dueFilters,
            ...(search.status ? { status: search.status } : {}),
            ...(search.due_from ? { due_from: search.due_from } : {}),
            ...(search.due_to ? { due_to: search.due_to } : {}),
        }),
        [dueFilters, search.status, search.due_from, search.due_to],
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-primary max-sm:text-xl">Purchase Payment</h1>
            <div className="min-w-0 bg-card">
                <Tabs className="border-b px-2 sm:px-3" value={search.tab} onValueChange={(next) => setTab(PAYMENT_TABS.find((candidate) => candidate === next) ?? "terms")}>
                    <TabsList aria-label="Tampilan pembayaran" className="h-auto w-full justify-start rounded-none bg-transparent p-0 max-sm:grid max-sm:grid-cols-2 sm:gap-4">
                        {PAYMENT_TABS.map((value) => (
                            <TabsTrigger key={value} value={value} className="h-11 flex-none whitespace-normal rounded-none border-0 border-b-2 border-transparent px-1 text-xs text-muted-foreground focus-visible:ring-inset max-[360px]:text-[11px] sm:text-[13px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-primary data-[state=active]:shadow-none">
                                {PAYMENT_TAB_LABELS[value]}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </Tabs>
                <PaymentFilters search={search} onChange={patch} onReset={reset} />
            </div>

            {showCards && (
                <PaymentCards
                    activeStatus={search.status}
                    summary={summary.data}
                    isLoading={summary.isLoading}
                    isError={summary.isError}
                    onRetry={() => { void summary.refetch(); }}
                    onSelectStatus={selectStatus}
                />
            )}

            {search.tab === "terms" && <PaymentTermsTab query={termsQuery} filtered={filtered} onReset={reset} />}
            {search.tab === "payments" && <PaymentHistoryTab query={historyQuery} filtered={filtered} onReset={reset} />}
            {search.tab === "invoices" && <PaymentInvoicesTab query={invoicesQuery} filtered={filtered} onReset={reset} onUploadInvoice={setInvoiceTarget} />}
            {search.tab === "forecast" && (
                <PaymentForecastTab query={forecastQuery} onMonthChange={(month) => patch({ month })} onSelectOverdue={() => selectStatus("OVERDUE")} onSelectPeriod={selectPeriod} />
            )}

            {invoiceTarget !== null && invoiceTerm !== undefined && (
                <TermDocumentPanel
                    open
                    onOpenChange={(open) => { if (!open) setInvoiceTarget(null); }}
                    poSlug={invoiceTarget.po.slug}
                    term={invoiceTerm}
                    index={invoiceTermIndex}
                    defaultType="SUPPLIER_INVOICE"
                    onUploaded={() => { void invalidatePurchasePayment(queryClient); }}
                />
            )}
        </div>
    );
}
