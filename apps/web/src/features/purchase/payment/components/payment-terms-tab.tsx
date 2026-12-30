import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ColumnDef } from "@tanstack/react-table";
import { Banknote, CircleAlert, RefreshCw, RotateCcw } from "lucide-react";
import type { ResponsePurchasePaymentTermDTO } from "@erp/shared/purchase/payment/payment.schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { usePermissions } from "@/features/auth/use.permissions";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { RecordPaymentDialog } from "@/features/purchase/po/components/payment/record-payment-dialog";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { usePurchaseOrderDetail } from "@/features/purchase/po/use.po";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils/currency";
import { errorAtom } from "@/shared/store";
import { invalidatePurchasePayment, type PaymentTermsFeedQuery } from "../payment.queries";
import {
    PAYMENT_FLAG_MISSING_INVOICE,
    PAYMENT_FLAG_PARTIALLY_PAID,
    PAYMENT_STATUS_LABELS,
    PAYMENT_STATUS_TONE,
    PAYMENT_TONE_CLASSES,
    paymentDueHint,
} from "../payment.labels";
import { usePaymentTermsFeed } from "../use.payment";
import { PaymentDataTable, PaymentSupplier, paymentActionClass } from "./payment-results";

const EMPTY_CELL = "–";

/** The state of an infinite query that feeds a list. */
export type PaymentFeedStatus = { isLoading: boolean; isError: boolean; isFetching: boolean; refetch: () => Promise<unknown> };

/**
 * The shared states of the infinite lists of the page (DS-G06, FU04): a skeleton while the first page loads, an Alert with
 * `Muat Ulang` when it fails, an own text per empty case (with `Reset` under a filter), and a retry notice above the rows
 * when a later page fails.
 */
export function PaymentFeedState({ feed, rowCount, loadingLabel, failedText, emptyText, emptyFilteredText, filtered, onReset, children }: {
    feed: PaymentFeedStatus;
    rowCount: number;
    loadingLabel: string;
    failedText: string;
    emptyText: string;
    emptyFilteredText: string;
    filtered: boolean;
    onReset: () => void;
    children: ReactNode;
}) {
    const retry = () => { void feed.refetch(); };
    const retryButton = (
        <Button variant="outline" size="sm" disabled={feed.isFetching} onClick={retry}>
            <RefreshCw className={`size-4 ${feed.isFetching ? "animate-spin" : ""}`} aria-hidden="true" />Muat Ulang
        </Button>
    );
    if (feed.isError && rowCount === 0) {
        return (
            <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                <div className="flex flex-col items-start gap-2">
                    <p className="text-sm font-bold">{failedText}</p>
                    {retryButton}
                </div>
            </div>
        );
    }
    if (feed.isLoading && rowCount === 0) {
        return (
            <div role="status" aria-label={loadingLabel} className="flex flex-col gap-2">
                {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
            </div>
        );
    }
    if (rowCount === 0) {
        return (
            <div className="flex flex-col items-center gap-3 rounded-md border border-border bg-card px-4 py-8 text-center">
                <p className="text-sm text-muted-foreground">{filtered ? emptyFilteredText : emptyText}</p>
                {filtered && <Button variant="outline" size="sm" onClick={onReset}><RotateCcw className="size-4" aria-hidden="true" />Reset</Button>}
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-3">
            {feed.isError && (
                <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive">
                    <span>{failedText}</span>
                    {retryButton}
                </div>
            )}
            {children}
        </div>
    );
}

/** `DD/MM/YYYY` from a calendar day `YYYY-MM-DD`. No Date object: a day has no time zone. */
export const formatPaymentDay = (day: string): string => day.split("-").reverse().join("/");

const RIGHT = { getCellClassName: () => "text-right tabular-nums", headerClassName: "text-right" } as const;

/** The first column of every list of the page (DS-G02): the PO number, a link to the PO detail. */
export function PaymentPoLink({ po }: { po: { slug: string; po_number: string | null } }) {
    return (
        <Link className="inline-flex items-center text-[13px] font-bold tabular-nums text-primary hover:underline max-lg:min-h-11 lg:text-xs 2xl:text-[13px] lg:w-max lg:max-w-40 lg:whitespace-normal [overflow-wrap:anywhere]" to="/purchase/po/$slug" params={{ slug: po.slug }}>
            {po.po_number ?? po.slug}
        </Link>
    );
}

export function StatusCell({ row }: { row: ResponsePurchasePaymentTermDTO }) {
    return (
        <div className="flex flex-wrap items-center gap-1 lg:w-32 2xl:w-36">
            <StatusPill className={PAYMENT_TONE_CLASSES[PAYMENT_STATUS_TONE[row.status]]}>{PAYMENT_STATUS_LABELS[row.status]}</StatusPill>
            {row.flags.partially_paid && <StatusPill className={PAYMENT_TONE_CLASSES.info}>{PAYMENT_FLAG_PARTIALLY_PAID}</StatusPill>}
            {row.flags.missing_invoice && <StatusPill className={PAYMENT_TONE_CLASSES.warning}>{PAYMENT_FLAG_MISSING_INVOICE}</StatusPill>}
        </div>
    );
}

/** The row action (DS-G04, BR19): shown only with the pay key of the row category and a PO remainder above 0. */
function PayAction({ row, loadingSlug, onPay }: { row: ResponsePurchasePaymentTermDTO; loadingSlug: string | null; onPay: (poSlug: string) => void }) {
    const { has } = usePermissions();
    if (!has(poPermission(row.category, "pay")) || row.po_remaining_amount <= 0) return null;
    const busy = loadingSlug === row.po.slug;
    return (
        <Button variant="outline" size="sm" className={paymentActionClass} disabled={busy} onClick={() => onPay(row.po.slug)}>
            <Banknote className="lg:max-2xl:hidden" aria-hidden="true" />
            {busy ? "Memuat..." : "Catat Pembayaran"}
        </Button>
    );
}

export function TermNumber({ row }: { row: ResponsePurchasePaymentTermDTO }) {
    return <span className="tabular-nums">{row.term_number === null ? EMPTY_CELL : `${row.term_number} / ${row.term_count}`}</span>;
}

function DueDate({ row }: { row: ResponsePurchasePaymentTermDTO }) {
    if (row.due_date === null) return EMPTY_CELL;
    return (
        <div className="flex flex-col tabular-nums">
            <span>{formatPaymentDay(row.due_date)}</span>
            <span className={row.status === "OVERDUE" ? "text-destructive" : "text-muted-foreground"}>{paymentDueHint(row.days_to_due)}</span>
        </div>
    );
}

function Balance({ row }: { row: ResponsePurchasePaymentTermDTO }) {
    return (
        <div className="flex flex-col items-end tabular-nums">
            <strong>{formatCurrencyAmount(row.remaining_amount, row.currency)}</strong>
            {row.currency !== "IDR" && <span className="text-muted-foreground">({formatIdr(row.remaining_amount_idr)})</span>}
        </div>
    );
}

export function PaymentTermCard({ row, invoice, action }: { row: ResponsePurchasePaymentTermDTO; invoice?: ReactNode; action: ReactNode }) {
    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 border-b">
                <PaymentPoLink po={row.po} />
                <span>Termin <TermNumber row={row} /></span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{row.supplier.name} · {PURCHASE_ORDER_CATEGORY_LABELS[row.category]}</span>
                <StatusCell row={row} />
            </div>
            <dl className="grid grid-cols-2 gap-2 rounded bg-muted/50 p-2 tabular-nums sm:grid-cols-4 [&_dt]:text-muted-foreground">
                <div><dt>Jatuh Tempo</dt><dd><DueDate row={row} /></dd></div>
                <div className="text-right max-sm:order-3"><dt>Nominal</dt><dd>{formatCurrencyAmount(row.amount, row.currency)}</dd></div>
                <div className="text-right max-sm:order-4"><dt>Dibayar</dt><dd>{formatCurrencyAmount(row.paid_amount, row.currency)}</dd></div>
                <div className="text-right"><dt>Sisa</dt><dd><Balance row={row} /></dd></div>
            </dl>
            {invoice}
            {action}
        </>
    );
}

function columnsFor(loadingSlug: string | null, onPay: (poSlug: string) => void): ColumnDef<ResponsePurchasePaymentTermDTO>[] {
    return [
        { id: "po_number", header: "No. PO", enableHiding: false, enablePinning: false, cell: ({ row }) => <PaymentPoLink po={row.original.po} /> },
        { id: "supplier", header: "Supplier", cell: ({ row }) => <PaymentSupplier name={row.original.supplier.name} /> },
        { id: "category", header: "Kategori", cell: ({ row }) => PURCHASE_ORDER_CATEGORY_LABELS[row.original.category] },
        { id: "term", header: "Termin", cell: ({ row }) => <TermNumber row={row.original} /> },
        { id: "due_date", header: "Jatuh Tempo", cell: ({ row }) => <DueDate row={row.original} /> },
        { id: "amount", header: "Nominal", meta: RIGHT, cell: ({ row }) => formatCurrencyAmount(row.original.amount, row.original.currency) },
        { id: "paid", header: "Dibayar", meta: RIGHT, cell: ({ row }) => formatCurrencyAmount(row.original.paid_amount, row.original.currency) },
        { id: "remaining", header: "Sisa", meta: RIGHT, cell: ({ row }) => <Balance row={row.original} /> },
        { id: "status", header: "Status", cell: ({ row }) => <StatusCell row={row.original} /> },
        { id: "actions", header: "Aksi", meta: { getCellClassName: () => "text-center", headerClassName: "[&>div>div]:justify-center" }, enableHiding: false, enablePinning: false, cell: ({ row }) => <PayAction row={row.original} loadingSlug={loadingSlug} onPay={onPay} /> },
    ];
}

/** A row without a term is the PO itself (`Not Scheduled`), so its identity is the PO slug. */
export const paymentTermId = (row: ResponsePurchasePaymentTermDTO): string => row.term_slug ?? `po:${row.po.slug}`;

/**
 * Tab `Termin` (BR22, BR23): one row per term, loaded page by page. `Catat Pembayaran` loads the PO detail through the PO
 * query hook and opens the existing dialog (BR18); a saved payment refreshes the four page reads.
 */
export function PaymentTermsTab({ query, filtered, onReset }: { query: PaymentTermsFeedQuery; filtered: boolean; onReset: () => void }) {
    const feed = usePaymentTermsFeed(query);
    const queryClient = useQueryClient();
    const setError = useSetAtom(errorAtom);
    const [payTarget, setPayTarget] = useState<string | null>(null);
    const detail = usePurchaseOrderDetail(payTarget);
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const total = feed.data?.pages.at(-1)?.total ?? 0;
    const loadingSlug = detail.data === undefined ? payTarget : null;
    const columns = useMemo(() => columnsFor(loadingSlug, setPayTarget), [loadingSlug]);

    const detailFailed = payTarget !== null && detail.isError;
    useEffect(() => {
        if (!detailFailed) return;
        setError({ message: "PO gagal dimuat. Coba lagi." });
        setPayTarget(null);
    }, [detailFailed, setError]);

    return (
        <>
            <PaymentFeedState
                feed={feed}
                rowCount={rows.length}
                loadingLabel="Memuat daftar termin"
                failedText="Daftar termin gagal dimuat."
                emptyText="Belum ada termin pembayaran untuk PO yang sedang berjalan."
                emptyFilteredText="Tidak ada termin yang cocok dengan filter."
                filtered={filtered}
                onReset={onReset}
            >
                <PaymentDataTable
                    title="Termin Pembayaran"
                    tableId="purchase-payment-terms"
                    renderCard={(row) => <PaymentTermCard row={row} action={<PayAction row={row} loadingSlug={loadingSlug} onPay={setPayTarget} />} />}
                    columns={columns}
                    data={rows}
                    getRowId={paymentTermId}
                    loadMore={{ total, hasNextPage: Boolean(feed.hasNextPage), isFetchingNextPage: feed.isFetchingNextPage, onLoadMore: () => { void feed.fetchNextPage(); } }}
                />
            </PaymentFeedState>
            {payTarget !== null && detail.data !== undefined && (
                <RecordPaymentDialog
                    open
                    onOpenChange={(open) => { if (!open) setPayTarget(null); }}
                    po={detail.data}
                    onRecorded={() => { void invalidatePurchasePayment(queryClient); }}
                />
            )}
        </>
    );
}
