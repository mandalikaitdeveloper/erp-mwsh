import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { ChevronRight, RotateCcw, Search } from "lucide-react";
import { PURCHASE_TRACKING_DELIVERY_TAB, type ResponsePurchaseTrackingDeliveryDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePageTitle } from "@/components/providers/page-title";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PurchaseOrderCategoryRadio } from "@/features/purchase/po/components/po-category-radio";
import { formatTrackingNumericDate, formatTransitDays } from "../tracking-format";
import { trackingDeliveryQuery, type TrackingDeliverySearch } from "../tracking-search";
import { TRACKING_ARRIVAL_TONE, TRACKING_DELIVERY_STATUS, TRACKING_DELIVERY_TAB_LABELS, TRACKING_MISSING_ETA_LABEL, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { useTrackingCategories, useTrackingDeliveryFeed, useTrackingDeliveryTableState } from "../use.tracking";
import { TrackingResults } from "./tracking-results";
import { TrackingQuantityFlags } from "./tracking-quantity-flag";

const EMPTY_CELL = "-";
const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[11px] font-medium";

const dateCell = (date: Date | null): string => (date === null ? EMPTY_CELL : formatTrackingNumericDate(date));
/**
 * Column `Ketepatan` (BR25, BR34): an arrived shipment shows its arrival status; a shipment in transit past its ETA shows
 * "Terlambat N hari" from `late_days`; anything else shows "-".
 */
function PunctualityCell({ row }: { row: ResponsePurchaseTrackingDeliveryDTO }) {
    if (row.arrived_on !== null) {
        if (row.arrival_status == null) return <span className="text-xs">{EMPTY_CELL}</span>;
        return <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[row.arrival_status]]}`}>{trackingArrivalLabel(row.arrival_status, row.arrival_deviation_days ?? 0)}</span>;
    }
    if (row.late_days != null && row.late_days > 0) return <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.warning}`}>{trackingArrivalLabel("LATE", row.late_days)}</span>;
    return <span className="text-xs">{EMPTY_CELL}</span>;
}

type DeliveryRow = ResponsePurchaseTrackingDeliveryDTO;

function DeliveryLink({ row, origin }: { row: DeliveryRow; origin: TrackingDeliverySearch }) {
    return (
        <Link className="flex min-h-11 min-w-32 items-center justify-between gap-2 whitespace-normal font-bold tabular-nums text-primary [overflow-wrap:anywhere] hover:underline lg:min-h-0 lg:max-w-48"
            to="/purchase/delivery/$poSlug" params={{ poSlug: row.po.slug }} search={origin}>
            {row.po.po_number ?? row.po.slug}
            <ChevronRight className="size-4 shrink-0 lg:hidden" aria-hidden="true" />
        </Link>
    );
}

/** `Kirim n dari N` under the PO number, outside its link (shipment-eta-list BR5). An old response shows nothing. */
function ShipmentNumber({ row }: { row: DeliveryRow }) {
    if (row.shipment_no === undefined || row.shipment_count === undefined) return null;
    return <p className="whitespace-nowrap text-xs text-muted-foreground">{`Kirim ${row.shipment_no} dari ${row.shipment_count}`}</p>;
}

function DeliveryStatus({ row }: { row: DeliveryRow }) {
    const { label, tone } = TRACKING_DELIVERY_STATUS[row.status];
    return <span className={PILL + " " + TRACKING_STATUS_PILL_CLASSES[tone]}>{label}</span>;
}

function DeliveryCard({ row, origin }: { row: DeliveryRow; origin: TrackingDeliverySearch }) {
    return (
        <>
            <DeliveryLink row={row} origin={origin} />
            <ShipmentNumber row={row} />
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{row.po.supplier.name}</span>
                <DeliveryStatus row={row} />
            </div>
            <p className="mt-1 text-muted-foreground">No. Referensi / BL · <span className="text-foreground">{row.reference ?? "Tanpa referensi"}</span></p>
            <dl className="mt-2 grid grid-cols-2 gap-2 border-t pt-2 tabular-nums sm:grid-cols-3 [&_dt]:mb-0.5 [&_dt]:text-muted-foreground">
                <div><dt>ETA</dt><dd className="font-semibold">{row.eta_date === null ? TRACKING_MISSING_ETA_LABEL : dateCell(row.eta_date)}</dd></div>
                <div><dt>Ketepatan</dt><dd><PunctualityCell row={row} /></dd></div>
                <div><dt>ATA</dt><dd>{dateCell(row.arrived_on)}</dd></div>
                <div><dt>Tanggal Kirim</dt><dd>{dateCell(row.shipped_on)}</dd></div>
                <div><dt>Lama Kirim</dt><dd>{row.transit_days === null ? EMPTY_CELL : formatTransitDays(row.transit_days)}</dd></div>
                <div><dt>Metode</dt><dd>{row.transport_method}</dd></div>
                {row.quantity_flags.length > 0 && <div className="col-span-full"><dt>Hasil QC</dt><dd><TrackingQuantityFlags flags={row.quantity_flags} /></dd></div>}
            </dl>
        </>
    );
}

// The PO number opens the PO Delivery detail with this list (its tab and filters): the back button returns here.
const columnsFor = (origin: TrackingDeliverySearch): ColumnDef<ResponsePurchaseTrackingDeliveryDTO>[] => [
    {
        id: "po_number",
        header: "Nomor PO",
        enableHiding: false,
        enablePinning: false,
        cell: ({ row }) => (
            <>
                <DeliveryLink row={row.original} origin={origin} />
                <ShipmentNumber row={row.original} />
            </>
        ),
    },
    { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="block min-w-28 max-w-44 whitespace-normal font-medium [overflow-wrap:anywhere]">{row.original.po.supplier.name}</span> },
    { id: "reference", header: "No. Referensi / BL", cell: ({ row }) => <span className="block max-w-36 whitespace-normal [overflow-wrap:anywhere]">{row.original.reference ?? EMPTY_CELL}</span> },
    {
        id: "status",
        header: "Status",
        cell: ({ row }) => <DeliveryStatus row={row.original} />,
    },
    {
        id: "eta",
        header: "ETA",
        cell: ({ row }) => <span className="text-xs tabular-nums">{row.original.eta_date === null ? TRACKING_MISSING_ETA_LABEL : formatTrackingNumericDate(row.original.eta_date)}</span>,
    },
    { id: "punctuality", header: "Ketepatan", cell: ({ row }) => <PunctualityCell row={row.original} /> },
    { id: "ata", header: "ATA", cell: ({ row }) => <span className="text-xs tabular-nums">{dateCell(row.original.arrived_on)}</span> },
    { id: "method", header: "Metode", cell: ({ row }) => <span className="block max-w-40 whitespace-normal [overflow-wrap:anywhere]">{row.original.transport_method}</span> },
    { id: "shipped_on", header: "Tanggal Kirim", cell: ({ row }) => <span className="text-xs tabular-nums">{dateCell(row.original.shipped_on)}</span> },
    { id: "transit_days", header: "Lama Kirim", meta: { getCellClassName: () => "text-right tabular-nums", headerClassName: "text-right" }, cell: ({ row }) => <span className="text-xs">{row.original.transit_days === null ? EMPTY_CELL : formatTransitDays(row.original.transit_days)}</span> },
    {
        id: "qc_result",
        header: "Hasil QC",
        cell: ({ row }) => row.original.quantity_flags.length > 0 ? <TrackingQuantityFlags flags={row.original.quantity_flags} /> : <span className="text-xs">{EMPTY_CELL}</span>,
    },
];

/**
 * PO Delivery (BR25): one row per shipment, tabs `Dalam Perjalanan` and `Semua`, loaded page by page (BR28). A list report
 * (DS-F02) without a primary action: the PO number opens the PO Delivery detail, where the shipment is changed.
 */
export function TrackingDeliveryList() {
    usePageTitle("PO Delivery");
    const table = useTrackingDeliveryTableState();
    // One category at a time, like the PO list: the feed reads the category in use, not only the one in the URL.
    const categories = useTrackingCategories(table.query.category);
    const search = { ...table.query, category: categories.active };
    const feed = useTrackingDeliveryFeed(trackingDeliveryQuery(search));
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const columns = useMemo(() => columnsFor(search), [search]);
    const filtered = Boolean(search.search || table.search);
    const emptyText = filtered ? "Tidak ada pengiriman yang cocok dengan filter." : search.tab === "in_transit" ? "Tidak ada pengiriman dalam perjalanan." : "Belum ada pengiriman.";

    return (
        <div className="flex w-full min-w-0 flex-col">
            <h1 className="mb-2 text-2xl font-bold tracking-tight text-primary max-sm:text-xl">PO Delivery</h1>
            <PurchaseOrderCategoryRadio compact category={categories.active} categories={categories.options} onCategoryChange={(category) => table.patch({ category })} />
            <Tabs className="mt-4 min-w-0 border-b bg-card px-2 sm:px-3" value={search.tab} onValueChange={(next) => table.setTab(PURCHASE_TRACKING_DELIVERY_TAB.find((candidate) => candidate === next) ?? "in_transit")}>
                <TabsList aria-label="Daftar pengiriman" className="h-auto w-full justify-start gap-4 rounded-none bg-transparent p-0">
                    {PURCHASE_TRACKING_DELIVERY_TAB.map((value) => (
                        <TabsTrigger key={value} value={value}
                            className="h-11 flex-none rounded-none border-0 border-b-2 border-transparent px-1 text-xs text-muted-foreground focus-visible:ring-inset sm:text-[13px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-primary data-[state=active]:shadow-none">
                            {TRACKING_DELIVERY_TAB_LABELS[value]}
                        </TabsTrigger>
                    ))}
                </TabsList>
            </Tabs>
            <TrackingResults
                tableId="purchase-delivery"
                title="Pengiriman"
                feed={feed}
                total={feed.data?.pages[0]?.total}
                columns={columns}
                centerPins={{ left: ["po_number"], right: [] }}
                data={rows}
                getRowId={(row) => row.slug}
                loadingLabel="Memuat daftar pengiriman"
                failedText="Daftar pengiriman gagal dimuat."
                unavailableText="Daftar pengiriman tidak tersedia: akses dicabut atau sesi berakhir"
                emptyText={emptyText}
                renderCard={(row) => <DeliveryCard row={row} origin={search} />}
                controls={
                    <>
                        <div className="relative w-full sm:w-80">
                            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                aria-label="Cari nomor PO / No. Referensi / BL"
                                placeholder="Cari nomor PO, referensi, atau BL"
                                value={table.search}
                                maxLength={100}
                                onChange={(event) => table.setSearch(event.target.value)}
                                className="h-11 border-muted-foreground bg-card pl-9 text-xs md:text-xs lg:h-9"
                            />
                        </div>
                        {filtered && <Button variant="outline" className="h-11 text-xs lg:h-9" onClick={table.reset}><RotateCcw className="size-4" />Reset</Button>}
                    </>
                }
            />
        </div>
    );
}
