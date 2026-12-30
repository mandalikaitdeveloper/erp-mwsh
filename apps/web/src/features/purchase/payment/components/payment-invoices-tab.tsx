import { useMemo } from "react";
import { Upload } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponsePurchasePaymentTermDTO } from "@erp/shared/purchase/payment/payment.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import type { PaymentTermsFeedQuery } from "../payment.queries";
import { usePaymentTermsFeed } from "../use.payment";
import { formatPaymentDay, PaymentFeedState, PaymentPoLink, PaymentTermCard, paymentTermId, StatusCell, TermNumber } from "./payment-terms-tab";
import { PaymentDataTable, PaymentSupplier, paymentActionClass } from "./payment-results";

const EMPTY_CELL = "–";
const RIGHT = { getCellClassName: () => "text-right tabular-nums", headerClassName: "text-right" } as const;

/** Invoices of a term: `number · date`, or the old document without invoice fields (A4), or a dash. */
function InvoiceCell({ row }: { row: ResponsePurchasePaymentTermDTO }) {
    if (row.invoices.length === 0) return <span>{EMPTY_CELL}</span>;
    return (
        <div className="flex flex-col gap-0.5 whitespace-normal [overflow-wrap:anywhere] lg:min-w-36 lg:max-w-64">
            {row.invoices.map((invoice) =>
                invoice.invoice_number === null || invoice.invoice_date === null ? (
                    <div key={invoice.slug} className="flex flex-col">
                        <span>Invoice lama (tanpa nomor)</span>
                        <span className="text-xs text-muted-foreground">{invoice.title}</span>
                    </div>
                ) : (
                    <span key={invoice.slug} className="tabular-nums">{invoice.invoice_number} · {formatPaymentDay(invoice.invoice_date)}</span>
                ),
            )}
        </div>
    );
}

/** The row action: shown with the document key of the row category (AC27). The panel is mounted by the page. */
function UploadInvoiceAction({ row, onUploadInvoice }: { row: ResponsePurchasePaymentTermDTO; onUploadInvoice: (row: ResponsePurchasePaymentTermDTO) => void }) {
    const { has } = usePermissions();
    if (row.term_slug === null || !has(poPermission(row.category, "document"))) return null;
    return <Button variant="outline" size="sm" className={paymentActionClass} onClick={() => onUploadInvoice(row)}><Upload aria-hidden="true" />Unggah Invoice</Button>;
}

/** Column order of ui.md → Tab `Monitoring Invoice`. */
function columnsFor(onUploadInvoice: (row: ResponsePurchasePaymentTermDTO) => void): ColumnDef<ResponsePurchasePaymentTermDTO>[] {
    return [
        { id: "po_number", header: "No. PO", enableHiding: false, enablePinning: false, cell: ({ row }) => <PaymentPoLink po={row.original.po} /> },
        { id: "supplier", header: "Supplier", cell: ({ row }) => <PaymentSupplier name={row.original.supplier.name} /> },
        { id: "term", header: "Termin", cell: ({ row }) => <TermNumber row={row.original} /> },
        { id: "due_date", header: "Jatuh Tempo", cell: ({ row }) => <span className="tabular-nums">{row.original.due_date === null ? EMPTY_CELL : formatPaymentDay(row.original.due_date)}</span> },
        { id: "remaining", header: "Sisa", meta: RIGHT, cell: ({ row }) => <strong>{formatCurrencyAmount(row.original.remaining_amount, row.original.currency)}</strong> },
        { id: "status", header: "Status", cell: ({ row }) => <StatusCell row={row.original} /> },
        { id: "invoice", header: "Invoice", cell: ({ row }) => <InvoiceCell row={row.original} /> },
        { id: "actions", header: "Aksi", enableHiding: false, enablePinning: false, cell: ({ row }) => <UploadInvoiceAction row={row.original} onUploadInvoice={onUploadInvoice} /> },
    ];
}

/**
 * Tab `Monitoring Invoice` (BR9, BR23): the terms with their invoices, loaded page by page. `Unggah Invoice` hands the row
 * to the page, which opens the side panel `Tambah Dokumen` with the type `Invoice Supplier`.
 */
export function PaymentInvoicesTab({ query, filtered, onReset, onUploadInvoice }: {
    query: PaymentTermsFeedQuery;
    filtered: boolean;
    onReset: () => void;
    onUploadInvoice: (row: ResponsePurchasePaymentTermDTO) => void;
}) {
    const feed = usePaymentTermsFeed(query);
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const total = feed.data?.pages.at(-1)?.total ?? 0;
    const columns = useMemo(() => columnsFor(onUploadInvoice), [onUploadInvoice]);
    return (
        <PaymentFeedState
            feed={feed}
            rowCount={rows.length}
            loadingLabel="Memuat monitoring invoice"
            failedText="Monitoring invoice gagal dimuat."
            emptyText="Belum ada termin pembayaran untuk PO yang sedang berjalan."
            emptyFilteredText="Tidak ada termin yang cocok dengan filter."
            filtered={filtered}
            onReset={onReset}
        >
            <PaymentDataTable
                title="Monitoring Invoice"
                tableId="purchase-payment-invoices"
                renderCard={(row) => (
                    <PaymentTermCard
                        row={row}
                        invoice={<div className="flex flex-col gap-1"><span className="text-muted-foreground">Invoice</span><InvoiceCell row={row} /></div>}
                        action={<UploadInvoiceAction row={row} onUploadInvoice={onUploadInvoice} />}
                    />
                )}
                columns={columns}
                data={rows}
                getRowId={paymentTermId}
                loadMore={{ total, hasNextPage: Boolean(feed.hasNextPage), isFetchingNextPage: feed.isFetchingNextPage, onLoadMore: () => { void feed.fetchNextPage(); } }}
            />
        </PaymentFeedState>
    );
}
