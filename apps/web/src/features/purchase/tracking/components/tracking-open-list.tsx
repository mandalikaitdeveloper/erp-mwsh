import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponsePurchaseTrackingRowDTO, ResponsePurchaseTrackingTotalDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatNumber } from "@/lib/utils";
import { isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingNumericDate, formatTrackingQuantity } from "../tracking-format";
import { trackingOpenQuery, type TrackingListSearch } from "../tracking-search";
import { TRACKING_CARD_LABELS } from "../tracking.labels";
import { useTrackingOpenFeed } from "../use.tracking";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingFeedState } from "./tracking-feed-state";
import { RemarkCell } from "./tracking-history-list";
import { TrackingNextAction } from "./tracking-next-action";
import { TrackingOpenCards, type TrackingOpenCardsProps } from "./tracking-open-cards";
import { TrackingIndicatorBadges, TrackingStatusPill } from "./tracking-status-pills";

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
    if (totals.length === 0) return <span className="text-sm">{EMPTY_CELL}</span>;
    return (
        <div className="flex flex-col gap-0.5 text-right">
            {totals.map((total) => {
                const value = pick(total);
                return <p key={total.unit ?? "none"} className="text-sm tabular-nums">{value == null ? EMPTY_CELL : formatTrackingQuantity(value, total.unit)}</p>;
            })}
        </div>
    );
}

const share = (part: number, whole: number): number => (whole <= 0 ? 0 : Math.min(Math.max((part / whole) * 100, 0), 100));

/** Stacked bar per unit: received, in transit, not yet shipped. The numbers stay as text under the bar. */
function ProgressCell({ totals }: { totals: ResponsePurchaseTrackingTotalDTO[] }) {
    const withShipment = totals.filter((total) => total.shipped_qty !== null);
    if (withShipment.length === 0) return <span className="text-sm">{EMPTY_CELL}</span>;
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

export type TrackingOpenListProps = { search: TrackingListSearch; onSelectCard: TrackingOpenCardsProps["onSelect"] };

/** Tab `PO Terbuka` of PO Tracking: seven cards as filters, then one row per open PO, loaded page by page (BR24, BR28). */
export function TrackingOpenList({ search, onSelectCard }: TrackingOpenListProps) {
    const feed = useTrackingOpenFeed(trackingOpenQuery(search));
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const total = feed.data?.pages[0]?.total ?? 0;
    // A 401, 403 or 404 hides the cached rows, the cards and the count; a temporary failure keeps them.
    const terminal = feed.isError && isTerminalTrackingError(feed.error);
    const cards = feed.data?.pages[0]?.summary?.cards;
    const showCards = !feed.isError && !terminal && (feed.isLoading || cards !== undefined);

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
            { id: "source", header: "Sumber", cell: ({ row }) => <span className="text-sm">{row.original.source ? SOURCE_LABELS[row.original.source] : EMPTY_CELL}</span> },
            { id: "priority", header: "Prioritas", cell: ({ row }) => <span className="text-sm">{row.original.priority ?? EMPTY_CELL}</span> },
            { id: "po_date", header: "Tanggal PO", cell: ({ row }) => <span className="text-sm tabular-nums">{dateCell(row.original.po_date)}</span> },
            { id: "latest_eta", header: "ETA Terbaru", cell: ({ row }) => <span className="text-sm tabular-nums">{dateCell(row.original.latest_eta_date)}</span> },
            { id: "item_count", header: "Total Item", cell: ({ row }) => <span className="block text-right text-sm tabular-nums">{row.original.item_count ?? EMPTY_CELL}</span> },
            { id: "ordered", header: "Dipesan", cell: ({ row }) => <QuantityLines totals={row.original.totals} pick={(item) => item.ordered_qty} /> },
            { id: "shipped", header: "Dikirim", cell: ({ row }) => <QuantityLines totals={row.original.totals} pick={(item) => item.shipped_qty} /> },
            { id: "received", header: "Diterima", cell: ({ row }) => <QuantityLines totals={row.original.totals} pick={(item) => item.received_qty} /> },
            { id: "outstanding", header: "Outstanding", cell: ({ row }) => <QuantityLines totals={row.original.totals} pick={(item) => item.supplier_open_qty} /> },
            { id: "progress", header: "Progres Pengiriman", cell: ({ row }) => <ProgressCell totals={row.original.totals} /> },
            { id: "tracking_status", header: "Status Tracking", cell: ({ row }) => <TrackingStatusPill status={row.original.tracking_status} /> },
            { id: "indicators", header: "Indikator", cell: ({ row }) => <TrackingIndicatorBadges indicators={row.original.indicators} overdueDays={row.original.overdue_days} /> },
            { id: "remark", header: "Keterangan", cell: ({ row }) => <RemarkCell row={row.original} /> },
            { id: "action", header: "Tindakan", cell: ({ row }) => <TrackingNextAction row={row.original} search={search} /> },
        ],
        [search],
    );

    const label = filterLabel(search);
    return (
        <div className="flex flex-col gap-4">
            {showCards && <TrackingOpenCards cards={cards} search={search} onSelect={onSelectCard} />}
            <Card className="gap-0 py-0 shadow-none">
                <CardHeader className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-sm font-bold text-foreground">{label ? `PO Terbuka · ${label}` : "PO Terbuka"}</h2>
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
                            tableId="purchase-tracking-open"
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
