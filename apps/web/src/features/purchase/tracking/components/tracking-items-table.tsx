import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { TRACKING_WRITE } from "../tracking-access";
import { PoItemTypeChip } from "@/features/purchase/po/components/po-item-type-chip";
import { canShipItem } from "../tracking-form.schema";
import { trackingItemEquivalent, trackingItemName, trackingItemSku } from "../tracking-item-display";
import { deliveryDetailSearchForItem } from "../tracking-search";
import { arrivalOfDates, formatTrackingDate, formatTrackingQuantity } from "../tracking-format";
import { TRACKING_ARRIVAL_TONE, TRACKING_STAGE_LABELS, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingIconButton } from "./tracking-icon-button";
import { TrackingProgressBar } from "./tracking-progress-bar";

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
        <div className="flex flex-col gap-0.5 text-xs">
            <span className="w-fit rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-info">
                {TRACKING_STAGE_LABELS[production.stage]}
            </span>
            {production.check_required === true && (
                <span className="w-fit rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">
                    Cek Produksi
                </span>
            )}
            <span className="text-muted-foreground">
                Mulai {formatTrackingDate(production.planned_start_date)}
                {production.production_days != null && ` · ${production.production_days} hari`}
                {` · ETA ${formatTrackingDate(production.planned_finish_date)}`}
            </span>
            <span className="text-muted-foreground">Aktual: {formatTrackingDate(production.actual_start_date)} – {formatTrackingDate(production.actual_finish_date)}</span>
            {finish !== null && (
                <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[finish.status]]}`}>{trackingArrivalLabel(finish.status, finish.days)}</span>
            )}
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
};

/**
 * PO items: SKU and name, ordered quantity with its item-unit equivalent, one progress bar, then the action of the page. PO Tracking edits the
 * supplier production and leads each item to PO Delivery; PO Delivery sends the shipment. Production stays visible
 * when shipment data is unavailable.
 */
export function TrackingItemsTable({ detail, view, writable, onEditProduction, onShip, canShip = false }: TrackingItemsTableProps) {
    const mode = detail.capabilities.mode;
    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingItemDTO>[]>(() => {
        // An active PO takes a first progress record. A completed PO only corrects a record that exists.
        const canEditItem = (item: ResponsePurchaseTrackingItemDTO): boolean =>
            writable && (mode === "EDIT" || (mode === "CORRECTION" && item.production !== null));
        // BR38: the shipment form opens for an item that may be shipped, in an editable PO, by a user who may send.
        const canOpenShipment = (item: ResponsePurchaseTrackingItemDTO): boolean => writable && canShip && mode === "EDIT" && canShipItem(item);
        const base: ColumnDef<ResponsePurchaseTrackingItemDTO>[] = [
            { id: "sku", header: "SKU", cell: ({ row }) => <span className="font-mono text-sm font-bold">{trackingItemSku(row.original)}</span> },
            {
                id: "item",
                header: "Nama",
                cell: ({ row }) => (
                    <span className="text-sm font-bold">
                        {trackingItemName(row.original)}
                        <PoItemTypeChip type={row.original.item?.type} />
                    </span>
                ),
            },
            {
                id: "ordered",
                header: "Dipesan",
                meta: NUMERIC,
                cell: ({ row }) => (
                    <>
                        {formatTrackingQuantity(row.original.net_ordered_qty, row.original.unit)}
                        {trackingItemEquivalent(row.original) !== null && <span className="block text-[11px] text-muted-foreground">{trackingItemEquivalent(row.original)}</span>}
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
                    header: "Pengiriman",
                    cell: ({ row }) =>
                        onShip && canOpenShipment(row.original) ? (
                            <Can perm={TRACKING_WRITE}>
                                <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Kirim ${trackingItemName(row.original)}`} onClick={() => onShip(row.original)}>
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
                                <TrackingIconButton label={`Ubah progres ${trackingItemName(row.original)}`} className="size-7 shrink-0" onClick={(event) => onEditProduction(row.original, event.currentTarget)}>
                                    <Pencil className="size-3.5" />
                                </TrackingIconButton>
                            </Can>
                        )}
                    </div>
                ),
            },
            {
                id: "delivery",
                header: "Pengiriman",
                cell: ({ row }) => (
                    <Button asChild variant="outline" size="sm" className="h-7 shrink-0">
                        <Link
                            to="/purchase/delivery/$poSlug"
                            params={{ poSlug: detail.slug }}
                            search={deliveryDetailSearchForItem(canOpenShipment(row.original) ? row.original.slug : undefined, detail.category)}
                            aria-label={`PO Delivery ${trackingItemName(row.original)}`}
                        >
                            PO Delivery
                        </Link>
                    </Button>
                ),
            },
        ];
    }, [view, writable, canShip, mode, detail.slug, detail.category, onEditProduction, onShip]);
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader><h2 className="text-sm font-bold text-foreground">Item PO</h2></CardHeader>
            <CardContent>
                <TrackingDataTable tableId={view === "delivery" ? "purchase-delivery-items" : "purchase-tracking-items"} columns={columns} data={detail.items} getRowId={(row) => row.slug} />
            </CardContent>
        </Card>
    );
}
