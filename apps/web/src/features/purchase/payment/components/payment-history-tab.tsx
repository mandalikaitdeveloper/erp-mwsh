import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponsePurchasePaymentPaymentDTO } from "@erp/shared/purchase/payment/payment.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils/currency";
import { PAYMENT_RECORD_STATUS_LABELS, PAYMENT_RECORD_STATUS_TONE, PAYMENT_TONE_CLASSES } from "../payment.labels";
import type { PaymentPaymentsFeedQuery } from "../payment.queries";
import { usePaymentPaymentsFeed } from "../use.payment";
import { PaymentDataTable, PaymentSupplier } from "./payment-results";
import { formatPaymentDay, PaymentFeedState, PaymentPoLink } from "./payment-terms-tab";

const EMPTY_CELL = "–";
const RIGHT = { getCellClassName: () => "text-right tabular-nums", headerClassName: "text-right" } as const;

function RecordStatus({ row }: { row: ResponsePurchasePaymentPaymentDTO }) {
    return <StatusPill className={PAYMENT_TONE_CLASSES[PAYMENT_RECORD_STATUS_TONE[row.status]]}>{PAYMENT_RECORD_STATUS_LABELS[row.status]}</StatusPill>;
}

function RecordNote({ row }: { row: ResponsePurchasePaymentPaymentDTO }) {
    return (
        <div className="flex flex-col whitespace-normal [overflow-wrap:anywhere] lg:min-w-32 lg:max-w-80">
            <span>{row.note ?? EMPTY_CELL}</span>
            {row.status === "CANCELLED" && row.cancel_note && <span className="text-xs text-muted-foreground">{row.cancel_note}</span>}
        </div>
    );
}

function HistoryCard({ row }: { row: ResponsePurchasePaymentPaymentDTO }) {
    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 border-b">
                <PaymentPoLink po={row.po} />
                <RecordStatus row={row} />
            </div>
            <p className="font-semibold">{row.supplier.name} · {PURCHASE_ORDER_CATEGORY_LABELS[row.category]}</p>
            <dl className="grid grid-cols-2 gap-2 rounded bg-muted/50 p-2 tabular-nums sm:grid-cols-3 [&_dt]:text-muted-foreground">
                <div><dt>Tanggal Bayar</dt><dd>{formatPaymentDay(row.paid_on)}</dd></div>
                <div className="text-right"><dt>Nominal</dt><dd className="font-bold">{formatCurrencyAmount(row.amount, row.currency)}</dd></div>
                <div className="text-right max-sm:col-span-2 max-sm:flex max-sm:justify-between">
                    <dt>Ekuivalen IDR</dt><dd>{row.currency === "IDR" ? EMPTY_CELL : formatIdr(row.amount_idr)}</dd>
                </div>
            </dl>
            <div><span className="text-muted-foreground">Catatan</span><RecordNote row={row} /></div>
        </>
    );
}

/** Column order of ui.md → Tab `Riwayat Pembayaran`. The list is read-only: a cancel stays in the PO detail. */
const COLUMNS: ColumnDef<ResponsePurchasePaymentPaymentDTO>[] = [
    { id: "po_number", header: "No. PO", enableHiding: false, enablePinning: false, cell: ({ row }) => <PaymentPoLink po={row.original.po} /> },
    { id: "paid_on", header: "Tanggal Bayar", cell: ({ row }) => <span className="tabular-nums">{formatPaymentDay(row.original.paid_on)}</span> },
    { id: "supplier", header: "Supplier", cell: ({ row }) => <PaymentSupplier name={row.original.supplier.name} /> },
    { id: "category", header: "Kategori", cell: ({ row }) => <span>{PURCHASE_ORDER_CATEGORY_LABELS[row.original.category]}</span> },
    { id: "amount", header: "Nominal", meta: RIGHT, cell: ({ row }) => <strong>{formatCurrencyAmount(row.original.amount, row.original.currency)}</strong> },
    {
        id: "amount_idr",
        header: "Ekuivalen IDR",
        meta: RIGHT,
        cell: ({ row }) => <span>{row.original.currency === "IDR" ? EMPTY_CELL : formatIdr(row.original.amount_idr)}</span>,
    },
    { id: "status", header: "Status", cell: ({ row }) => <RecordStatus row={row.original} /> },
    { id: "note", header: "Catatan", cell: ({ row }) => <RecordNote row={row.original} /> },
];

const rowId = (row: ResponsePurchasePaymentPaymentDTO): string => row.slug;

/** Tab `Riwayat Pembayaran` (BR23): active and cancelled payments, loaded page by page. */
export function PaymentHistoryTab({ query, filtered, onReset }: { query: PaymentPaymentsFeedQuery; filtered: boolean; onReset: () => void }) {
    const feed = usePaymentPaymentsFeed(query);
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const total = feed.data?.pages.at(-1)?.total ?? 0;
    return (
        <PaymentFeedState
            feed={feed}
            rowCount={rows.length}
            loadingLabel="Memuat riwayat pembayaran"
            failedText="Riwayat pembayaran gagal dimuat."
            emptyText="Belum ada pembayaran."
            emptyFilteredText="Tidak ada pembayaran yang cocok dengan filter."
            filtered={filtered}
            onReset={onReset}
        >
            <PaymentDataTable
                title="Riwayat Pembayaran"
                tableId="purchase-payment-history"
                renderCard={(row) => <HistoryCard row={row} />}
                columns={COLUMNS}
                data={rows}
                getRowId={rowId}
                loadMore={{ total, hasNextPage: Boolean(feed.hasNextPage), isFetchingNextPage: feed.isFetchingNextPage, onLoadMore: () => { void feed.fetchNextPage(); } }}
            />
        </PaymentFeedState>
    );
}
