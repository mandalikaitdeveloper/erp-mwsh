import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { PackageCheck, RotateCcw } from "lucide-react";
import { PURCHASE_TRACKING_DELIVERY_TAB, type ResponsePurchaseTrackingDeliveryDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { usePageTitle } from "@/components/providers/page-title";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { formatNumber } from "@/lib/utils";
import { isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingNumericDate, formatTransitDays } from "../tracking-format";
import { trackingDeliveryQuery, trackingDetailSearchFromDelivery, type TrackingDeliverySearch } from "../tracking-search";
import { TRACKING_ARRIVAL_TONE, TRACKING_DELIVERY_STATUS, TRACKING_DELIVERY_TAB_LABELS, TRACKING_MISSING_ETA_LABEL, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { useTrackingDeliveryFeed, useTrackingDeliveryTableState } from "../use.tracking";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingFeedState } from "./tracking-feed-state";

const ALL = "ALL";
const EMPTY_CELL = "-";
const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";

const dateCell = (date: Date | null): string => (date === null ? EMPTY_CELL : formatTrackingNumericDate(date));
/**
 * Column `Ketepatan` (BR25, BR34): an arrived shipment shows its arrival status; a shipment in transit past its ETA shows
 * "Terlambat N hari" from `late_days`; anything else shows "-".
 */
function PunctualityCell({ row }: { row: ResponsePurchaseTrackingDeliveryDTO }) {
    if (row.arrived_on !== null) {
        if (row.arrival_status == null) return <span className="text-sm">{EMPTY_CELL}</span>;
        return <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[row.arrival_status]]}`}>{trackingArrivalLabel(row.arrival_status, row.arrival_deviation_days ?? 0)}</span>;
    }
    if (row.late_days != null && row.late_days > 0) return <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.warning}`}>{trackingArrivalLabel("LATE", row.late_days)}</span>;
    return <span className="text-sm">{EMPTY_CELL}</span>;
}

// The PO number opens the tracking detail with the origin (this list, its tab and filters): the back button returns here.
const columnsFor = (origin: TrackingDeliverySearch): ColumnDef<ResponsePurchaseTrackingDeliveryDTO>[] => [
    {
        id: "po_number",
        header: "Nomor PO",
        cell: ({ row }) => (
            <Link className="font-mono text-sm font-bold tabular-nums text-info hover:underline" to="/purchase/tracking/$poSlug" params={{ poSlug: row.original.po.slug }} search={trackingDetailSearchFromDelivery(origin)}>
                {row.original.po.po_number ?? row.original.po.slug}
            </Link>
        ),
    },
    { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="text-sm font-medium">{row.original.po.supplier.name}</span> },
    { id: "method", header: "Metode", cell: ({ row }) => <span className="text-sm">{row.original.transport_method}</span> },
    { id: "reference", header: "Referensi", cell: ({ row }) => <span className="text-sm">{row.original.reference ?? EMPTY_CELL}</span> },
    { id: "shipped_on", header: "Tanggal Kirim", cell: ({ row }) => <span className="text-sm tabular-nums">{dateCell(row.original.shipped_on)}</span> },
    { id: "transit_days", header: "Lama Kirim", meta: { getCellClassName: () => "text-right tabular-nums", headerClassName: "text-right" }, cell: ({ row }) => <span className="text-sm">{row.original.transit_days === null ? EMPTY_CELL : formatTransitDays(row.original.transit_days)}</span> },
    {
        id: "eta",
        header: "ETA",
        cell: ({ row }) => <span className="text-sm tabular-nums">{row.original.eta_date === null ? TRACKING_MISSING_ETA_LABEL : formatTrackingNumericDate(row.original.eta_date)}</span>,
    },
    { id: "ata", header: "ATA", cell: ({ row }) => <span className="text-sm tabular-nums">{dateCell(row.original.arrived_on)}</span> },
    { id: "punctuality", header: "Ketepatan", cell: ({ row }) => <PunctualityCell row={row.original} /> },
    {
        id: "status",
        header: "Status",
        cell: ({ row }) => {
            const { label, tone } = TRACKING_DELIVERY_STATUS[row.original.status];
            return <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[tone]}`}>{label}</span>;
        },
    },
];

/**
 * PO Delivery (BR25): one row per shipment, tabs `Dalam Perjalanan` and `Semua`, loaded page by page (BR28). A list report
 * (DS-F02) without a primary action: the PO number opens the tracking detail, where the shipment is changed.
 */
export function TrackingDeliveryList() {
    usePageTitle("PO Delivery");
    const table = useTrackingDeliveryTableState();
    const search = table.query;
    const feed = useTrackingDeliveryFeed(trackingDeliveryQuery(search));
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const total = feed.data?.pages[0]?.total ?? 0;
    const terminal = feed.isError && isTerminalTrackingError(feed.error);
    const columns = useMemo(() => columnsFor(search), [search]);
    const filtered = Boolean(search.search || search.category || table.search);
    const emptyText = filtered ? "Tidak ada pengiriman yang cocok dengan filter." : search.tab === "in_transit" ? "Tidak ada pengiriman dalam perjalanan." : "Belum ada pengiriman.";

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2.5 text-primary"><PackageCheck className="size-5" aria-hidden="true" /></div>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">PO Delivery</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Pantau setiap pengiriman PO: tanggal kirim, ETA, kedatangan, dan keterlambatan.</p>
                </div>
            </div>

            <Tabs value={search.tab} onValueChange={(next) => table.setTab(PURCHASE_TRACKING_DELIVERY_TAB.find((candidate) => candidate === next) ?? "in_transit")}>
                <TabsList>
                    {PURCHASE_TRACKING_DELIVERY_TAB.map((value) => <TabsTrigger key={value} value={value}>{TRACKING_DELIVERY_TAB_LABELS[value]}</TabsTrigger>)}
                </TabsList>
            </Tabs>

            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-end">
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="delivery-search" className="text-[10px] font-extrabold uppercase text-muted-foreground">Cari nomor PO / referensi</label>
                    <Input
                        id="delivery-search"
                        placeholder="Cari nomor PO atau referensi…"
                        value={table.search}
                        maxLength={100}
                        onChange={(event) => table.setSearch(event.target.value)}
                        className="h-9 bg-card text-xs sm:w-72"
                    />
                </div>
                <Select value={search.category ?? ALL} onValueChange={(value) => table.patch({ category: value === ALL ? undefined : PurchaseOrderCategory.find((item) => item === value) })}>
                    <SelectTrigger aria-label="Kategori" className="h-9 w-full bg-card text-xs md:w-40"><SelectValue placeholder="Kategori" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Semua kategori</SelectItem>
                        {PurchaseOrderCategory.map((category) => <SelectItem key={category} value={category}>{PURCHASE_ORDER_CATEGORY_LABELS[category]}</SelectItem>)}
                    </SelectContent>
                </Select>
                {filtered && <Button variant="outline" className="h-9 text-xs" onClick={table.reset}><RotateCcw className="size-4" />Reset</Button>}
            </div>

            <Card className="gap-0 py-0 shadow-none">
                <CardHeader className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-sm font-bold text-foreground">Pengiriman</h2>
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
                        loadingLabel="Memuat daftar pengiriman"
                        failedText="Daftar pengiriman gagal dimuat."
                        unavailableText="Daftar pengiriman tidak tersedia: akses dicabut atau sesi berakhir"
                        emptyText={emptyText}
                    >
                        <TrackingDataTable
                            tableId="purchase-delivery"
                            columns={columns}
                            data={rows}
                            getRowId={(row) => row.slug}
                            loadMore={{ total, hasNextPage: feed.hasNextPage, isFetchingNextPage: feed.isFetchingNextPage, onLoadMore: () => void feed.fetchNextPage() }}
                        />
                    </TrackingFeedState>
                </CardContent>
            </Card>
        </div>
    );
}
