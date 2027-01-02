import { type ReactNode, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponsePurchaseTrackingRowDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PurchaseOrderPaymentStatusBadge } from "@/features/purchase/po/components/po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "@/features/purchase/po/components/po-status-badge";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { formatTrackingDate } from "../tracking-format";
import { trackingHistoryQuery, type TrackingListSearch } from "../tracking-search";
import { TRACKING_UNAVAILABLE_LABEL } from "../tracking.labels";
import { useTrackingHistoryFeed } from "../use.tracking";
import { TrackingResults, TrackingCardLink } from "./tracking-results";
import { TrackingQuantityFlags } from "./tracking-quantity-flag";
import { TrackingShipmentEtaCell, TrackingShipmentEtaPairs } from "./tracking-shipment-eta-cell";
import { TrackingStatusPill } from "./tracking-status-pills";

const EMPTY_CELL = "-";

/** One line of the remark; a click opens the full text in a popover (BR23, DS-N04: no `title` tooltip). */
export function RemarkCell({ row }: { row: ResponsePurchaseTrackingRowDTO }) {
    const text = row.remark?.text ?? "";
    if (text === "") return <span className="text-xs text-muted-foreground">{EMPTY_CELL}</span>;
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="link" size="sm" aria-label={`Keterangan ${row.po_number ?? row.slug}`} className="block h-auto max-w-56 max-lg:min-h-11 max-lg:max-w-full justify-start truncate p-0 text-left text-xs font-normal text-foreground">{text}</Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] whitespace-pre-wrap [overflow-wrap:anywhere] text-sm">{text}</PopoverContent>
        </Popover>
    );
}

const dateCell = (date: Date | null | undefined): string => (date ? formatTrackingDate(date) : EMPTY_CELL);

function emptyText(search: TrackingListSearch): string {
    if (search.search) return "Tidak ada hasil untuk pencarian ini";
    if (search.status || search.tracking_status) return "Tidak ada PO yang cocok dengan filter";
    return "Belum ada riwayat PO";
}

function HistoryStatus({ order }: { order: ResponsePurchaseTrackingRowDTO }) {
    return (
        <div className="flex flex-col items-start gap-1">
            {order.tracking_status === undefined ? <PurchaseOrderStatusBadge status={order.status} /> : <TrackingStatusPill status={order.tracking_status} />}
            <TrackingQuantityFlags flags={order.quantity_flags} />
            {!order.tracking_available && <span className="text-[11px] text-muted-foreground">{TRACKING_UNAVAILABLE_LABEL}</span>}
        </div>
    );
}

export type TrackingHistoryListProps = { search: TrackingListSearch; controls?: ReactNode };

/** Tab `Riwayat` of PO Tracking: one row per finished or cancelled PO, loaded page by page (BR28). */
export function TrackingHistoryList({ search, controls }: TrackingHistoryListProps) {
    const feed = useTrackingHistoryFeed(trackingHistoryQuery(search));
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);

    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingRowDTO>[]>(
        () => [
            {
                id: "po_number",
                header: "Nomor PO",
                enableHiding: false,
                enablePinning: false,
                cell: ({ row }) => (
                    <Link className="block min-w-32 max-w-48 whitespace-normal font-bold tabular-nums text-primary [overflow-wrap:anywhere] hover:underline" to="/purchase/tracking/$poSlug" params={{ poSlug: row.original.slug }} search={search}>
                        {row.original.po_number ?? row.original.slug}
                    </Link>
                ),
            },
            { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="block min-w-28 max-w-44 whitespace-normal font-medium [overflow-wrap:anywhere]">{row.original.supplier.name}</span> },
            { id: "category", header: "Kategori", cell: ({ row }) => <span className="text-xs">{PURCHASE_ORDER_CATEGORY_LABELS[row.original.category]}</span> },
            {
                id: "status",
                header: "Status Tracking",
                cell: ({ row }) => <HistoryStatus order={row.original} />,
            },
            { id: "payment", header: "Status Pembayaran", cell: ({ row }) => <PurchaseOrderPaymentStatusBadge status={row.original.payment_status} /> },
            ...([0, 1, 2] as const).map((index): ColumnDef<ResponsePurchaseTrackingRowDTO> => ({
                id: `eta_${index + 1}`,
                header: `ETA ${index + 1}`,
                cell: ({ row }) => <TrackingShipmentEtaCell row={row.original} index={index} category={search.category} />,
            })),
            { id: "ata", header: "ATA", cell: ({ row }) => <span className="text-xs tabular-nums">{dateCell(row.original.ata_date)}</span> },
            { id: "remark", header: "Keterangan", cell: ({ row }) => <RemarkCell row={row.original} /> },
        ],
        [search],
    );

    return (
        <TrackingResults
            tableId="purchase-tracking-history"
            title="Daftar PO"
            controls={controls}
            columns={columns}
            data={rows}
            getRowId={(row) => row.slug}
            centerPins={{ left: ["po_number"], right: [] }}
            total={feed.data?.pages[0]?.total}
            feed={feed}
            loadingLabel="Memuat daftar PO"
            failedText="Daftar PO gagal dimuat"
            unavailableText="Daftar PO tidak tersedia: akses dicabut atau sesi berakhir"
            emptyText={emptyText(search)}
            renderCard={(row) => (
                <>
                    <TrackingCardLink order={row} search={search} />
                    <p className="font-bold">{row.supplier.name}</p>
                    <dl className="mt-3 grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-3 [&_dt]:mb-1 [&_dt]:text-muted-foreground">
                        <div><dt>Status Tracking</dt><dd><HistoryStatus order={row} /></dd></div>
                        <div><dt>Status Pembayaran</dt><dd><PurchaseOrderPaymentStatusBadge status={row.payment_status} /></dd></div>
                        <TrackingShipmentEtaPairs row={row} category={search.category} />
                        <div><dt>ATA</dt><dd>{dateCell(row.ata_date)}</dd></div>
                        <div><dt>Kategori</dt><dd>{PURCHASE_ORDER_CATEGORY_LABELS[row.category]}</dd></div>
                        <div className="col-span-full"><dt>Keterangan</dt><dd><RemarkCell row={row} /></dd></div>
                    </dl>
                </>
            )}
        />
    );
}
