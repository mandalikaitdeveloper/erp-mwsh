import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponsePurchaseTrackingProductionItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatNumber } from "@/lib/utils";
import { TRACKING_WRITE } from "../tracking-access";
import { TRACKING_DENIED_MESSAGE, isTerminalTrackingError } from "../tracking-errors";
import { PoItemTypeChip } from "@/features/purchase/po/components/po-item-type-chip";
import { formatTrackingNumericDate, formatTrackingQuantity } from "../tracking-format";
import { trackingItemEquivalent, trackingItemName, trackingItemSku } from "../tracking-item-display";
import { trackingProductionQuery, type TrackingListSearch } from "../tracking-search";
import { TRACKING_ARRIVAL_TONE, TRACKING_CHECK_PRODUCTION_LABEL, TRACKING_STAGE_LABELS, TRACKING_STATUS_PILL_CLASSES, TRACKING_TIMELINE_STATUS, trackingArrivalLabel } from "../tracking.labels";
import { useTrackingDetail, useTrackingProductionFeed } from "../use.tracking";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingFeedState } from "./tracking-feed-state";
import { TrackingBatchDialog } from "./tracking-batch-dialog";
import { TrackingProductionTotals } from "./tracking-production-totals";

const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";
const EMPTY_CELL = "-";
const RIGHT = { getCellClassName: () => "text-right tabular-nums", headerClassName: "text-right" } as const;

type RowTarget = { poSlug: string; poItemSlug: string; opener: HTMLElement | null };

type RowDialogProps = { target: RowTarget; onClose: () => void };

/**
 * The production dialog of one row. It reads the PO detail of that row: the dialog needs the item with its revision and
 * the live capabilities of the PO, and the detail is the one place that holds them (BR17, FS11). The list refetches
 * after the save, because a production save invalidates every tracking read.
 */
function TrackingProductionRowDialog({ target, onClose }: RowDialogProps) {
    const query = useTrackingDetail(target.poSlug);
    if (query.isPending) return <p role="status" aria-label="Memuat progres produksi" className="text-sm text-muted-foreground">Memuat progres produksi...</p>;
    const detail = query.data;
    const item = detail?.items.find((entry) => entry.slug === target.poItemSlug) ?? null;
    if (detail === undefined || item === null) {
        // A denial (401, 403, 404) ends access to the PO: a retry cannot succeed, so only Tutup is offered, as the detail page does.
        const terminal = query.isError && isTerminalTrackingError(query.error);
        return (
            <div role="alert" className="flex items-center gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive">
                <span>{terminal ? TRACKING_DENIED_MESSAGE : "Progres produksi tidak dapat dimuat."}</span>
                {!terminal && <Button type="button" variant="outline" size="sm" onClick={() => { void query.refetch(); }}>Coba lagi</Button>}
                <Button type="button" variant="outline" size="sm" onClick={onClose}>Tutup</Button>
            </div>
        );
    }
    // The list row has one action. An item with one batch (or none) opens its dialog here; with several batches the progress
    // belongs to a batch, so the user goes to the detail (PB-AC16).
    const batches = item.batches ?? [];
    if (batches.length > 1) {
        return (
            <div role="alert" className="flex items-center gap-3 rounded-md border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
                <span>Item ini punya lebih dari satu batch. Ubah progres lewat detail PO Tracking.</span>
                <Button type="button" variant="outline" size="sm" onClick={onClose}>Tutup</Button>
            </div>
        );
    }
    return (
        <TrackingBatchDialog
            open
            onOpenChange={(open) => { if (!open) onClose(); }}
            poSlug={target.poSlug}
            item={item}
            batch={batches[0] ?? null}
            liveItem={item}
            restoreFocusTo={target.opener}
            capabilities={detail.capabilities}
            onReload={async (itemSlug) => {
                const fresh = await query.refetch({ throwOnError: true });
                return fresh.data?.items.find((entry) => entry.slug === itemSlug) ?? null;
            }}
        />
    );
}

export type TrackingProductionListProps = {
    /** The URL search of the route: category and search filter the feed; the row links carry it back. */
    search: TrackingListSearch;
    /** A filter or a search is active: an empty list then says that nothing matches (DS-G06). */
    filtered: boolean;
};

/** Tab `Produksi` of PO Tracking: the totals, then one row per outstanding PO item, loaded page by page (BR23, BR24, BR28). */
export function TrackingProductionList({ search, filtered }: TrackingProductionListProps) {
    const feed = useTrackingProductionFeed(trackingProductionQuery(search));
    const [editing, setEditing] = useState<RowTarget | null>(null);
    const rows = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);
    const first = feed.data?.pages[0];
    const total = first?.total ?? 0;
    const terminal = feed.isError && isTerminalTrackingError(feed.error);
    const canWrite = usePermissions().has(TRACKING_WRITE);

    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingProductionItemDTO>[]>(
        () => [
            {
                id: "po_number",
                header: "Nomor PO",
                cell: ({ row }) => (
                    <Link className="font-mono text-sm font-bold tabular-nums text-info hover:underline" to="/purchase/tracking/$poSlug" params={{ poSlug: row.original.po.slug }} search={search}>
                        {row.original.po.po_number ?? row.original.po.slug}
                    </Link>
                ),
            },
            { id: "po_date", header: "Tanggal PO", cell: ({ row }) => <span className="text-sm tabular-nums">{formatTrackingNumericDate(row.original.po.po_date)}</span> },
            { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="text-sm font-medium">{row.original.po.supplier.name}</span> },
            { id: "sku", header: "SKU", cell: ({ row }) => <span className="font-mono text-sm font-bold">{trackingItemSku(row.original)}</span> },
            {
                id: "item_name",
                header: "Nama",
                cell: ({ row }) => <span className="text-sm">{trackingItemName(row.original)}<PoItemTypeChip type={row.original.item?.type} /></span>,
            },
            {
                id: "ordered",
                header: "Qty Order",
                meta: RIGHT,
                cell: ({ row }) => (
                    <span className="text-sm">
                        {formatTrackingQuantity(row.original.net_ordered_qty, row.original.unit)}
                        {/* BR26: the quantities stay in the line unit; the item unit follows as "= n PCS". */}
                        {trackingItemEquivalent(row.original) !== null && <span className="block text-[11px] text-muted-foreground">{trackingItemEquivalent(row.original)}</span>}
                    </span>
                ),
            },
            { id: "shipped", header: "Qty Dikirim", meta: RIGHT, cell: ({ row }) => <span className="text-sm">{formatTrackingQuantity(row.original.shipped_qty, row.original.unit)}</span> },
            { id: "outstanding", header: "Outstanding", meta: RIGHT, cell: ({ row }) => <span className="text-sm font-bold text-warning">{formatTrackingQuantity(row.original.outstanding_qty, row.original.unit)}</span> },
            {
                id: "stage",
                header: "Tahap",
                cell: ({ row }) => {
                    const production = row.original.production;
                    if (production === null) return <span className="text-sm text-muted-foreground">{EMPTY_CELL}</span>;
                    return (
                        <div className="flex flex-col items-start gap-1">
                            <span className="text-sm">{TRACKING_STAGE_LABELS[production.stage]}</span>
                            {production.check_required === true && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.warning}`}>{TRACKING_CHECK_PRODUCTION_LABEL}</span>}
                        </div>
                    );
                },
            },
            {
                id: "timeline",
                header: "Status Timeline",
                cell: ({ row }) => {
                    const status = row.original.timeline_status;
                    if (status === null) return <span className="text-sm text-muted-foreground">{EMPTY_CELL}</span>;
                    const timeline = TRACKING_TIMELINE_STATUS[status];
                    // A finished item adds the finish status (BR33): "Selesai · Terlambat 3 hari". Its tone follows the deviation.
                    const finish = row.original.finish_status;
                    if (status === "FINISHED" && finish != null) {
                        const text = `${timeline.label} · ${trackingArrivalLabel(finish, row.original.finish_deviation_days ?? 0)}`;
                        return <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[finish]]}`}>{text}</span>;
                    }
                    return <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[timeline.tone]}`}>{timeline.label}</span>;
                },
            },
            { id: "days_left", header: "Sisa Hari", meta: RIGHT, cell: ({ row }) => <span className="text-sm">{row.original.days_left ?? EMPTY_CELL}</span> },
            // The action column exists only for a writer; the server flag decides per row (UX only, the API checks the key).
            ...(canWrite
                ? [{
                    id: "actions",
                    header: "Aksi",
                    cell: ({ row }: { row: { original: ResponsePurchaseTrackingProductionItemDTO } }) => {
                        const item = row.original;
                        if (!item.can_edit_production) return null;
                        const name = `${item.po.po_number ?? item.po.slug} ${trackingItemName(item)}`;
                        return (
                            <Can perm={TRACKING_WRITE}>
                                <Button type="button" variant="outline" size="sm" aria-label={`Ubah Progres ${name}`} onClick={(event) => setEditing({ poSlug: item.po.slug, poItemSlug: item.po_item_slug, opener: event.currentTarget })}>Ubah Progres</Button>
                            </Can>
                        );
                    },
                }]
                : []),
        ],
        [search, canWrite],
    );

    return (
        <div className="flex flex-col gap-4">
            {first !== undefined && !terminal && <TrackingProductionTotals summary={first.summary} />}
            <Card className="gap-0 py-0 shadow-none">
                <CardHeader className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-sm font-bold text-foreground">Item Outstanding</h2>
                    {first !== undefined && !terminal && (
                        <span className="w-fit rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground" aria-live="polite">
                            {formatNumber(total)} hasil
                        </span>
                    )}
                </CardHeader>
                <CardContent className="flex flex-col gap-3 p-4">
                    <TrackingFeedState
                        feed={feed}
                        rowCount={rows.length}
                        loadingLabel="Memuat daftar item outstanding"
                        failedText="Daftar item outstanding gagal dimuat."
                        unavailableText="Daftar item outstanding tidak tersedia: akses dicabut atau sesi berakhir"
                        emptyText={filtered ? "Tidak ada item yang cocok dengan filter." : "Tidak ada item outstanding."}
                    >
                        <TrackingDataTable
                            tableId="purchase-tracking-production"
                            columns={columns}
                            data={rows}
                            getRowId={(row) => `${row.po.slug}:${row.po_item_slug}`}
                            loadMore={{ total, hasNextPage: feed.hasNextPage, isFetchingNextPage: feed.isFetchingNextPage, onLoadMore: () => void feed.fetchNextPage() }}
                        />
                    </TrackingFeedState>
                    {editing !== null && <TrackingProductionRowDialog key={`${editing.poSlug}:${editing.poItemSlug}`} target={editing} onClose={() => setEditing(null)} />}
                </CardContent>
            </Card>
        </div>
    );
}
