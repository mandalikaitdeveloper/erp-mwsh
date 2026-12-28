import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponsePurchasePaymentPaymentDTO } from "@erp/shared/purchase/payment/payment.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils/currency";
import { PAYMENT_RECORD_STATUS_LABELS, PAYMENT_RECORD_STATUS_TONE, PAYMENT_TONE_CLASSES } from "../payment.labels";
import type { PaymentPaymentsFeedQuery } from "../payment.queries";
import { usePaymentPaymentsFeed } from "../use.payment";
import { formatPaymentDay, PaymentDataTable, PaymentFeedState, PaymentPoLink } from "./payment-terms-tab";

const EMPTY_CELL = "–";
const RIGHT = { getCellClassName: () => "text-right tabular-nums", headerClassName: "text-right" } as const;

/** Column order of ui.md → Tab `Riwayat Pembayaran`. The list is read-only: a cancel stays in the PO detail. */
const COLUMNS: ColumnDef<ResponsePurchasePaymentPaymentDTO>[] = [
    { id: "po_number", header: "No. PO", cell: ({ row }) => <PaymentPoLink po={row.original.po} /> },
    { id: "paid_on", header: "Tanggal Bayar", cell: ({ row }) => <span className="text-sm tabular-nums">{formatPaymentDay(row.original.paid_on)}</span> },
    { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="text-sm font-medium">{row.original.supplier.name}</span> },
    { id: "category", header: "Kategori", cell: ({ row }) => <span className="text-sm">{PURCHASE_ORDER_CATEGORY_LABELS[row.original.category]}</span> },
    { id: "amount", header: "Nominal", meta: RIGHT, cell: ({ row }) => <span className="text-sm">{formatCurrencyAmount(row.original.amount, row.original.currency)}</span> },
    {
        id: "amount_idr",
        header: "Ekuivalen IDR",
        meta: RIGHT,
        cell: ({ row }) => <span className="text-sm">{row.original.currency === "IDR" ? EMPTY_CELL : formatIdr(row.original.amount_idr)}</span>,
    },
    {
        id: "status",
        header: "Status",
        cell: ({ row }) => (
            <StatusPill className={PAYMENT_TONE_CLASSES[PAYMENT_RECORD_STATUS_TONE[row.original.status]]}>{PAYMENT_RECORD_STATUS_LABELS[row.original.status]}</StatusPill>
        ),
    },
    {
        id: "note",
        header: "Catatan",
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm">{row.original.note ?? EMPTY_CELL}</span>
                {row.original.status === "CANCELLED" && row.original.cancel_note && <span className="text-xs text-muted-foreground">{row.original.cancel_note}</span>}
            </div>
        ),
    },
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
                tableId="purchase-payment-history"
                columns={COLUMNS}
                data={rows}
                getRowId={rowId}
                loadMore={{ total, hasNextPage: Boolean(feed.hasNextPage), isFetchingNextPage: feed.isFetchingNextPage, onLoadMore: () => { void feed.fetchNextPage(); } }}
            />
        </PaymentFeedState>
    );
}
