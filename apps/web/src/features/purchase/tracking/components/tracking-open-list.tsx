import { type ReactNode, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponsePurchaseTrackingRowDTO, ResponsePurchaseTrackingTotalDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatTrackingNumericDate, formatTrackingQuantity } from "../tracking-format";
import { trackingOpenQuery, type TrackingListSearch } from "../tracking-search";
import { TRACKING_CARD_LABELS } from "../tracking.labels";
import { useTrackingOpenFeed } from "../use.tracking";
import { RemarkCell } from "./tracking-history-list";
import { TrackingNextAction } from "./tracking-next-action";
import { TrackingOpenCards, type TrackingOpenCardsProps } from "./tracking-open-cards";
import { TrackingResults, TrackingCardLink } from "./tracking-results";
import { TrackingShipmentEtaCell, TrackingShipmentEtaPairs } from "./tracking-shipment-eta-cell";
import { TrackingIndicatorBadges, TrackingStatusPill } from "./tracking-status-pills";

const NUMBER_COLUMN = { headerClassName: "[&_div]:justify-end", getCellClassName: () => "text-right" };
const FIXED_COLUMNS = { left: ["po_number"], right: ["action"] };

const EMPTY_CELL = "-";

/** Column `Sumber` (PU1 field). `Campuran` is a PO built from a forecast and by hand. */
const SOURCE_LABELS: Record<NonNullable<ResponsePurchaseTrackingRowDTO["source"]>, string> = {
    FORECAST_WORK_ORDER: "Forecast",
    MANUAL: "Manual",
    MIXED: "Campuran",
};

const dateCell = (date: Date | null | undefined): string => (date ? formatTrackingNumericDate(date) : EMPTY_CELL);

/** One line per unit (tracking BR8). A value the PO has no data for shows `-`. */
function QuantityLines({ totals, pick }: { totals: ResponsePurchaseTrackingTotalDTO[]; pick: (total: ResponsePurchaseTrackingTotalDTO) => number | null | undefined }) {
    if (totals.length === 0) return <span className="text-xs">{EMPTY_CELL}</span>;
    return (
        <div className="flex flex-col gap-0.5 font-semibold">
            {totals.map((total) => {
                const value = pick(total);
                return <p key={total.unit ?? "none"} className="text-xs tabular-nums">{value == null ? EMPTY_CELL : formatTrackingQuantity(value, total.unit)}</p>;
            })}
        </div>
    );
}

const share = (part: number, whole: number): number => (whole <= 0 ? 0 : Math.min(Math.max((part / whole) * 100, 0), 100));

/** Stacked bar per unit: received, in transit, not yet shipped. The numbers stay as text under the bar. */
function ProgressCell({ totals }: { totals: ResponsePurchaseTrackingTotalDTO[] }) {
    const withShipment = totals.filter((total) => total.shipped_qty !== null);
    if (withShipment.length === 0) return <span className="text-xs">{EMPTY_CELL}</span>;
    return (
        <div className="flex min-w-52 flex-col gap-2">
            {withShipment.map((total) => {
                const transit = total.in_transit_qty ?? 0;
                const rest = total.remaining_to_ship_qty ?? 0;
                const text = `Dalam perjalanan ${formatTrackingQuantity(transit, total.unit)} · Belum dikirim ${formatTrackingQuantity(rest, total.unit)}`;
                return (
                    <div key={total.unit ?? "none"} className="flex flex-col gap-1">
                        <div role="img" aria-label={`Progres${total.unit ? ` ${total.unit}` : ""}: ${text}`} className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                            <span className="h-full bg-success" style={{ width: `${share(total.received_qty, total.ordered_qty)}%` }} />
                            <span className="h-full bg-primary" style={{ width: `${share(transit, total.ordered_qty)}%` }} />
                        </div>
                        <p className="text-xs text-muted-foreground">{text}</p>
                    </div>
                );
            })}
        </div>
    );
}

function emptyText(search: TrackingListSearch): string {
    if (search.search) return "Tidak ada hasil untuk pencarian ini.";
    if (search.tracking_status || search.indicator) return "Tidak ada PO yang cocok dengan filter.";
    return "Belum ada PO terbuka.";
}

/** The label of the filter in the result line: `PO Terbuka · Terlambat`. */
function filterLabel(search: TrackingListSearch): string | undefined {
    if (search.indicator === "OVERDUE") return TRACKING_CARD_LABELS.overdue;
    if (search.indicator === "UPCOMING_ETA") return TRACKING_CARD_LABELS.upcoming_eta;
    if (search.tracking_status === "WAITING_SHIPMENT") return TRACKING_CARD_LABELS.waiting_shipment;
    if (search.tracking_status === "IN_TRANSIT") return TRACKING_CARD_LABELS.in_transit;
    if (search.tracking_status === "PARTIALLY_RECEIVED") return TRACKING_CARD_LABELS.partially_received;
    return undefined;
}

export type TrackingOpenListProps = { controls: ReactNode; search: TrackingListSearch; onSelectCard: TrackingOpenCardsProps["onSelect"] };

/** Tab `PO Terbuka` of PO Tracking: seven cards as filters, then one row per open PO, loaded page by page (BR24, BR28). */
export function TrackingOpenList({ search, onSelectCard, controls }: TrackingOpenListProps) {
    const feed = useTrackingOpenFeed(trackingOpenQuery(search));
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const cards = feed.data?.pages[0]?.summary?.cards;
    const showCards = !feed.isError && (feed.isLoading || cards !== undefined);

    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingRowDTO>[]>(
        () => [
            {
                id: "po_number",
                header: "Nomor PO",
                enableHiding: false,
                enablePinning: false,
                cell: ({ row }) => (
                    <div className="min-w-32 max-w-48 whitespace-normal [overflow-wrap:anywhere]">
                        <Link className="font-bold tabular-nums text-primary hover:underline" to="/purchase/tracking/$poSlug" params={{ poSlug: row.original.slug }} search={search}>
                            {row.original.po_number ?? row.original.slug}
                        </Link>
                        <p className="text-[10px] text-muted-foreground">{dateCell(row.original.po_date)}</p>
                    </div>
                ),
            },
            { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="block max-w-44 whitespace-normal font-medium [overflow-wrap:anywhere]">{row.original.supplier.name}</span> },
            ...([0, 1, 2] as const).map((index): ColumnDef<ResponsePurchaseTrackingRowDTO> => ({
                id: `eta_${index + 1}`,
                header: `ETA ${index + 1}`,
                cell: ({ row }) => <TrackingShipmentEtaCell row={row.original} index={index} category={search.category} />,
            })),
            { id: "tracking_status", header: "Status Tracking", cell: ({ row }) => <TrackingStatusPill status={row.original.tracking_status} /> },
            { id: "indicators", header: "Indikator", cell: ({ row }) => <TrackingIndicatorBadges indicators={row.original.indicators} overdueDays={row.original.overdue_days} /> },
            { id: "ordered", header: "Dipesan", meta: NUMBER_COLUMN, cell: ({ row }) => <QuantityLines totals={row.original.totals} pick={(item) => item.ordered_qty} /> },
            { id: "shipped", header: "Dikirim", meta: NUMBER_COLUMN, cell: ({ row }) => <QuantityLines totals={row.original.totals} pick={(item) => item.shipped_qty} /> },
            { id: "received", header: "Diterima", meta: NUMBER_COLUMN, cell: ({ row }) => <QuantityLines totals={row.original.totals} pick={(item) => item.received_qty} /> },
            { id: "outstanding", header: "Outstanding", meta: NUMBER_COLUMN, cell: ({ row }) => <QuantityLines totals={row.original.totals} pick={(item) => item.supplier_open_qty} /> },
            { id: "progress", header: "Progres Pengiriman", cell: ({ row }) => <ProgressCell totals={row.original.totals} /> },
            { id: "source", header: "Sumber", cell: ({ row }) => <span className="text-xs">{row.original.source ? SOURCE_LABELS[row.original.source] : EMPTY_CELL}</span> },
            { id: "priority", header: "Prioritas", cell: ({ row }) => <span className="text-xs">{row.original.priority ?? EMPTY_CELL}</span> },
            { id: "po_date", header: "Tanggal PO", cell: ({ row }) => <span className="text-xs tabular-nums">{dateCell(row.original.po_date)}</span> },
            { id: "item_count", header: "Total Item", meta: NUMBER_COLUMN, cell: ({ row }) => <span className="block text-right text-xs tabular-nums">{row.original.item_count ?? EMPTY_CELL}</span> },
            { id: "remark", header: "Keterangan", cell: ({ row }) => <RemarkCell row={row.original} /> },
            { id: "action", header: "Tindakan", enableHiding: false, enablePinning: false, meta: { headerClassName: "[&_div]:justify-center", getCellClassName: () => "text-center" }, cell: ({ row }) => <TrackingNextAction row={row.original} search={search} /> },
        ],
        [search],
    );

    const label = filterLabel(search);
    return (
        <TrackingResults
            tableId="purchase-tracking-open"
            title={label ? `PO Terbuka · ${label}` : "PO Terbuka"}
            controls={controls}
            summary={(narrow) => showCards && <TrackingOpenCards cards={cards} search={search} narrow={narrow} onSelect={onSelectCard} />}
            columns={columns}
            data={rows}
            getRowId={(row) => row.slug}
            centerPins={FIXED_COLUMNS}
            total={feed.data?.pages[0]?.total}
            feed={feed}
            loadingLabel="Memuat daftar PO"
            failedText="Daftar PO gagal dimuat"
            unavailableText="Daftar PO tidak tersedia: akses dicabut atau sesi berakhir"
            emptyText={emptyText(search)}
            renderCard={(row) => <OpenOrderCard row={row} search={search} />}
        />
    );
}

function OpenOrderCard({ row, search }: { row: ResponsePurchaseTrackingRowDTO; search: TrackingListSearch }) {
    return (
        <>
            <TrackingCardLink order={row} search={search} />
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{row.supplier.name}</span>
                <TrackingStatusPill status={row.tracking_status} />
                <TrackingIndicatorBadges indicators={row.indicators} overdueDays={row.overdue_days} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 font-bold sm:grid-cols-3 [&_dt]:mb-0.5 [&_dt]:text-[11px] [&_dt]:font-medium [&_dt]:text-muted-foreground">
                <TrackingShipmentEtaPairs row={row} category={search.category} />
            </dl>
            <dl className="my-3 grid grid-cols-2 gap-2 border-b pb-3 text-right font-bold sm:grid-cols-3 [&_dt]:mb-0.5 [&_dt]:text-[11px] [&_dt]:font-medium [&_dt]:text-muted-foreground">
                <div><dt>Dipesan</dt><dd><QuantityLines totals={row.totals} pick={(item) => item.ordered_qty} /></dd></div>
                <div className="max-sm:text-left"><dt>Dikirim</dt><dd><QuantityLines totals={row.totals} pick={(item) => item.shipped_qty} /></dd></div>
                <div><dt>Diterima</dt><dd><QuantityLines totals={row.totals} pick={(item) => item.received_qty} /></dd></div>
            </dl>
            <Collapsible>
                <div className="flex flex-wrap items-center justify-between gap-1">
                    <CollapsibleTrigger asChild>
                        <Button variant="ghost" className="h-11 gap-1 px-0 text-[11px] text-muted-foreground" aria-label={`Rincian ${row.po_number ?? row.slug}`}>
                            PO · {dateCell(row.po_date)} <ChevronDown aria-hidden="true" />
                        </Button>
                    </CollapsibleTrigger>
                    <TrackingNextAction row={row} search={search} />
                </div>
                <CollapsibleContent className="mt-2 space-y-2 border-t pt-2">
                    <dl className="grid grid-cols-2 gap-2 [&_dt]:text-muted-foreground">
                        <div><dt>Sumber</dt><dd>{row.source ? SOURCE_LABELS[row.source] : EMPTY_CELL}</dd></div>
                        <div><dt>Prioritas</dt><dd>{row.priority ?? EMPTY_CELL}</dd></div>
                        <div><dt>Total Item</dt><dd>{row.item_count ?? EMPTY_CELL}</dd></div>
                        <div><dt>Outstanding</dt><dd><QuantityLines totals={row.totals} pick={(item) => item.supplier_open_qty} /></dd></div>
                    </dl>
                    <ProgressCell totals={row.totals} />
                    <p className="text-muted-foreground">Keterangan</p>
                    <RemarkCell row={row} />
                </CollapsibleContent>
            </Collapsible>
        </>
    );
}
