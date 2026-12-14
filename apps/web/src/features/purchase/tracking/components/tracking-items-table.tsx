import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { CircleAlert, Pencil } from "lucide-react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { TRACKING_WRITE } from "../tracking-access";
import { canShipItem } from "../tracking-form.schema";
import { deliveryDetailSearchForItem } from "../tracking-search";
import { arrivalOfDates, formatTrackingDate, formatTrackingQuantity } from "../tracking-format";
import { TRACKING_ARRIVAL_TONE, TRACKING_STAGE_LABELS, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingIconButton } from "./tracking-icon-button";
import { TrackingProgressBar } from "./tracking-progress-bar";
import { TrackingStatusButton, type TrackingStatusNotice } from "./tracking-status-button";

// Quantity columns align to the right, header and cells.
const NUMERIC = { headerClassName: "text-right", getCellClassName: () => "text-right tabular-nums" } as const;

const PILL = "w-fit rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest";

type ProductionCellProps ={ item: ResponsePurchaseTrackingItemDTO };

function ProductionCell({ item }: ProductionCellProps) {
    const production = item.production;
    if (production === null) return <span className="text-xs text-muted-foreground">Belum ada progres</span>;
    // BR33: ATA − ETA of the production row, from the detail dates. No status without the ETA or the ATA.
    const finish = arrivalOfDates(production.planned_finish_date, production.actual_finish_date);
    return (
        <div className="flex flex-col gap-1 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-fit rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-info">
                    {TRACKING_STAGE_LABELS[production.stage]}
                </span>
                {production.check_required === true && (
                    <span className="w-fit rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">
                        Cek Produksi
                    </span>
                )}
                {finish !== null && (
                    <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[finish.status]]}`}>{trackingArrivalLabel(finish.status, finish.days)}</span>
                )}
            </div>
            <span className="text-muted-foreground">
                Mulai {formatTrackingDate(production.planned_start_date)}
                {production.production_days != null && ` · ${production.production_days} hari`}
                {` · ETA ${formatTrackingDate(production.planned_finish_date)}`}
                {` · Aktual: ${formatTrackingDate(production.actual_start_date)} – ${formatTrackingDate(production.actual_finish_date)}`}
            </span>
            {production.blocker_note && <span className="font-medium text-warning">Kendala: {production.blocker_note}</span>}
        </div>
    );
}

export type TrackingItemsTableProps = {
    detail: ResponsePurchaseTrackingDetailDTO;
    /** `production` is the PO Tracking page (progress edit, `PO Delivery` link); `delivery` is the PO Delivery page (`Kirim`). */
    view: "production" | "delivery";
    /** Tracking write grant and a writable PO state (`useTrackingWriteAccess`). */
    writable: boolean;
    /** `opener` is the button that was used: the dialog returns focus to it when it closes. Only the `production` view uses it. */
    onEditProduction?: (item: ResponsePurchaseTrackingItemDTO, opener: HTMLElement) => void;
    /** BR38: opens the shipment sheet for one item. Missing while a shipment save is pending: no `Kirim` shows. Only the `delivery` view uses it. */
    onShip?: (item: ResponsePurchaseTrackingItemDTO) => void;
    /** The user may send a shipment (write grant and document keys): the `PO Delivery` link then opens the form of that item. */
    canShip?: boolean;
    /** Reads the detail again (`Muat ulang` of the status notice, and after a stale status save). Only the `production` view uses it. */
    onReload?: () => Promise<unknown>;
};

/**
 * PO items: name and code, ordered quantity, one progress bar, then the action of the page. PO Tracking edits the
 * supplier production and leads each item to PO Delivery; PO Delivery sends the shipment. Production stays visible
 * when shipment data is unavailable.
 */
export function TrackingItemsTable({ detail, view, writable, onEditProduction, onShip, canShip = false, onReload }: TrackingItemsTableProps) {
    const mode = detail.capabilities.mode;
    const [notice, setNotice] = useState<TrackingStatusNotice | null>(null);
    const [reloading, setReloading] = useState(false);
    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingItemDTO>[]>(() => {
        // An active PO takes a first progress record. A completed PO only corrects a record that exists.
        const canEditItem = (item: ResponsePurchaseTrackingItemDTO): boolean =>
            writable && (mode === "EDIT" || (mode === "CORRECTION" && item.production !== null));
        // BR38: the shipment form opens for an item that may be shipped, in an editable PO, by a user who may send.
        const canOpenShipment = (item: ResponsePurchaseTrackingItemDTO): boolean => writable && canShip && mode === "EDIT" && canShipItem(item);
        const base: ColumnDef<ResponsePurchaseTrackingItemDTO>[] = [
            {
                id: "item",
                header: "Item PO",
                cell: ({ row }) => (
                    <div className="flex flex-col">
                        <span className="text-sm font-bold">{row.original.rm.name}</span>
                        {row.original.rm.code && <span className="font-mono text-[11px] text-muted-foreground">{row.original.rm.code}</span>}
                    </div>
                ),
            },
            {
                id: "ordered",
                header: "Dipesan",
                meta: NUMERIC,
                cell: ({ row }) => (
                    <>
                        {formatTrackingQuantity(row.original.net_ordered_qty, row.original.unit)}
                        {row.original.cancelled_qty > 0 && <span className="block text-[11px] text-muted-foreground">Dibatalkan {formatTrackingQuantity(row.original.cancelled_qty, row.original.unit)}</span>}
                    </>
                ),
            },
            { id: "progress", header: "Progres", cell: ({ row }) => <TrackingProgressBar item={row.original} /> },
        ];
        if (view === "delivery") {
            return [
                ...base,
                {
                    id: "shipment",
                    header: "Aksi",
                    cell: ({ row }) =>
                        onShip && canOpenShipment(row.original) ? (
                            <Can perm={TRACKING_WRITE}>
                                <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Kirim ${row.original.rm.name}`} onClick={() => onShip(row.original)}>
                                    Kirim
                                </Button>
                            </Can>
                        ) : null,
                },
            ];
        }
        return [
            ...base,
            {
                id: "production",
                header: "Produksi Supplier",
                cell: ({ row }) => (
                    <div className="flex items-start gap-2">
                        <ProductionCell item={row.original} />
                        {onEditProduction && canEditItem(row.original) && (
                            <Can perm={TRACKING_WRITE}>
                                <TrackingIconButton label={`Ubah progres ${row.original.rm.name}`} className="size-7 shrink-0" onClick={(event) => onEditProduction(row.original, event.currentTarget)}>
                                    <Pencil className="size-3.5" />
                                </TrackingIconButton>
                            </Can>
                        )}
                    </div>
                ),
            },
            {
                id: "delivery",
                header: "Aksi",
                cell: ({ row }) => (
                    <div className="flex flex-wrap items-center gap-2">
                        {onEditProduction && writable && mode === "EDIT" && (
                            <Can perm={TRACKING_WRITE}>
                                <TrackingStatusButton poSlug={detail.slug} item={row.original} onAdjust={onEditProduction} onNotice={setNotice} onReload={onReload} blocked={notice?.reload === true} />
                            </Can>
                        )}
                        <Button asChild variant="outline" size="sm" className="h-7 shrink-0">
                            <Link
                                to="/purchase/delivery/$poSlug"
                                params={{ poSlug: detail.slug }}
                                search={deliveryDetailSearchForItem(canOpenShipment(row.original) ? row.original.slug : undefined, detail.category)}
                                aria-label={`PO Delivery ${row.original.rm.name}`}
                            >
                                PO Delivery
                            </Link>
                        </Button>
                    </div>
                ),
            },
        ];
    }, [view, writable, canShip, mode, detail.slug, detail.category, onEditProduction, onShip, onReload, notice?.reload]);
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader><h2 className="text-sm font-bold text-foreground">Item PO</h2></CardHeader>
            <CardContent className="space-y-3">
                {notice !== null && (
                    <div role="alert" className="flex items-start gap-3 rounded-md border border-warning/25 bg-warning/10 p-3 text-warning">
                        <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                        <div className="flex flex-col items-start gap-2">
                            <p className="text-sm font-bold">{notice.message}</p>
                            {notice.reload && onReload && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={reloading}
                                    onClick={() => {
                                        setReloading(true);
                                        void onReload().then(() => setNotice(null), () => undefined).finally(() => setReloading(false));
                                    }}
                                >
                                    Muat ulang
                                </Button>
                            )}
                        </div>
                    </div>
                )}
                <TrackingDataTable tableId={view === "delivery" ? "purchase-delivery-items" : "purchase-tracking-items"} columns={columns} data={detail.items} getRowId={(row) => row.slug} />
            </CardContent>
        </Card>
    );
}
