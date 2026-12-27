import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponsePurchaseTrackingRowDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PurchaseOrderPaymentStatusBadge } from "@/features/purchase/po/components/po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "@/features/purchase/po/components/po-status-badge";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { formatNumber } from "@/lib/utils";
import { isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingDate } from "../tracking-format";
import { trackingHistoryQuery, type TrackingListSearch } from "../tracking-search";
import { TRACKING_UNAVAILABLE_LABEL } from "../tracking.labels";
import { useTrackingHistoryFeed } from "../use.tracking";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingFeedState } from "./tracking-feed-state";
import { TrackingQuantityFlags } from "./tracking-quantity-flag";
import { TrackingStatusPill } from "./tracking-status-pills";

const EMPTY_CELL = "-";

/** One line of the remark; a click opens the full text in a popover (BR23, DS-N04: no `title` tooltip). */
export function RemarkCell({ row }: { row: ResponsePurchaseTrackingRowDTO }) {
    const text = row.remark?.text ?? "";
    if (text === "") return <span className="text-sm text-muted-foreground">{EMPTY_CELL}</span>;
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="link" size="sm" aria-label={`Keterangan ${row.po_number ?? row.slug}`} className="block h-auto max-w-56 justify-start truncate p-0 text-left text-sm font-normal text-foreground">{text}</Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 whitespace-pre-wrap break-words text-sm">{text}</PopoverContent>
        </Popover>
    );
}

const dateCell = (date: Date | null | undefined): string => (date ? formatTrackingDate(date) : EMPTY_CELL);

function emptyText(search: TrackingListSearch): string {
    if (search.search) return "Tidak ada hasil untuk pencarian ini";
    if (search.status || search.tracking_status) return "Tidak ada PO yang cocok dengan filter";
    return "Belum ada riwayat PO";
}

export type TrackingHistoryListProps = { search: TrackingListSearch };

/** Tab `Riwayat` of PO Tracking: one row per finished or cancelled PO, loaded page by page (BR28). */
export function TrackingHistoryList({ search }: TrackingHistoryListProps) {
    const feed = useTrackingHistoryFeed(trackingHistoryQuery(search));
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const total = feed.data?.pages[0]?.total ?? 0;
    // A 401, 403 or 404 hides the cached rows and the count; a temporary failure keeps them.
    const terminal = feed.isError && isTerminalTrackingError(feed.error);

    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingRowDTO>[]>(
        () => [
            {
                id: "po_number",
                header: "Nomor PO",
                cell: ({ row }) => (
                    <Link className="font-mono text-sm font-bold tabular-nums text-info hover:underline" to="/purchase/tracking/$poSlug" params={{ poSlug: row.original.slug }} search={search}>
                        {row.original.po_number ?? row.original.slug}
                    </Link>
                ),
            },
            { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="text-sm font-medium">{row.original.supplier.name}</span> },
            { id: "category", header: "Kategori", cell: ({ row }) => <span className="text-sm">{PURCHASE_ORDER_CATEGORY_LABELS[row.original.category]}</span> },
            {
                id: "status",
                header: "Status Tracking",
                cell: ({ row }) => (
                    <div className="flex flex-col items-start gap-1">
                        {row.original.tracking_status === undefined ? <PurchaseOrderStatusBadge status={row.original.status} /> : <TrackingStatusPill status={row.original.tracking_status} />}
                        <TrackingQuantityFlags flags={row.original.quantity_flags} />
                        {!row.original.tracking_available && <span className="text-[11px] text-muted-foreground">{TRACKING_UNAVAILABLE_LABEL}</span>}
                    </div>
                ),
            },
            { id: "payment", header: "Status Pembayaran", cell: ({ row }) => <PurchaseOrderPaymentStatusBadge status={row.original.payment_status} /> },
            { id: "eta", header: "ETA", cell: ({ row }) => <span className="text-sm tabular-nums">{dateCell(row.original.eta_date)}</span> },
            { id: "ata", header: "ATA", cell: ({ row }) => <span className="text-sm tabular-nums">{dateCell(row.original.ata_date)}</span> },
            { id: "remark", header: "Keterangan", cell: ({ row }) => <RemarkCell row={row.original} /> },
        ],
        [search],
    );

    return (
        <Card className="gap-0 py-0 shadow-none">
            <CardHeader className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-sm font-bold text-foreground">Daftar PO</h2>
                {feed.data !== undefined && !feed.isError && !terminal && (
                    <span className="w-fit rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground" aria-live="polite">
                        {formatNumber(total)} hasil
                    </span>
                )}
            </CardHeader>
            <CardContent className="flex flex-col gap-3 p-4">
                <TrackingFeedState
                    feed={feed}
                    rowCount={rows.length}
                    loadingLabel="Memuat daftar PO"
                    failedText="Daftar PO gagal dimuat"
                    unavailableText="Daftar PO tidak tersedia: akses dicabut atau sesi berakhir"
                    emptyText={emptyText(search)}
                >
                    <TrackingDataTable
                        tableId="purchase-tracking-history"
                        columns={columns}
                        data={rows}
                        getRowId={(row) => row.slug}
                        loadMore={{ total, hasNextPage: feed.hasNextPage, isFetchingNextPage: feed.isFetchingNextPage, onLoadMore: () => void feed.fetchNextPage() }}
                    />
                </TrackingFeedState>
            </CardContent>
        </Card>
    );
}
