import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import type { ResponsePurchaseTrackingBatchDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { TRACKING_WRITE } from "../tracking-access";
import { PoItemTypeChip } from "@/features/purchase/po/components/po-item-type-chip";
import { canShipItem } from "../tracking-form.schema";
import { trackingItemEquivalent, trackingItemName, trackingItemSku } from "../tracking-item-display";
import { deliveryDetailSearchForItem } from "../tracking-search";
import { arrivalOfDates, formatTrackingDate, formatTrackingQuantity } from "../tracking-format";
import { TRACKING_ARRIVAL_TONE, TRACKING_STAGE_LABELS, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { TrackingProgressBar } from "./tracking-progress-bar";
import { TrackingBatchRow } from "./tracking-batch-row";
import { TrackingQuantityFlags } from "./tracking-quantity-flag";
import type { TrackingStatusNotice } from "./tracking-status-notice";

const PILL = "w-fit rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest";

type ProductionPartProps = { item: ResponsePurchaseTrackingItemDTO };

/** The supplier production of one item (IP-BR8): pills, one text line of dates, and the blocker. */
function ProductionPart({ item }: ProductionPartProps) {
    const production = item.production;
    if (production === null) return <p className="text-xs text-muted-foreground">Belum ada progres</p>;
    // BR33: ATA − ETA of the production row, from the detail dates. No status without the ETA or the ATA.
    const finish = arrivalOfDates(production.planned_finish_date, production.actual_finish_date);
    return (
        <div className="flex flex-col gap-1 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
                <span className={`${PILL} border-info/25 bg-info/10 text-info`}>{TRACKING_STAGE_LABELS[production.stage]}</span>
                {production.check_required === true && <span className={`${PILL} border-warning/25 bg-warning/10 text-warning`}>Cek Produksi</span>}
                {finish !== null && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[finish.status]]}`}>{trackingArrivalLabel(finish.status, finish.days)}</span>}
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

export type TrackingItemCardProps = {
    detail: ResponsePurchaseTrackingDetailDTO;
    item: ResponsePurchaseTrackingItemDTO;
    view: "production" | "delivery";
    /** Tracking write grant and a writable PO state (`useTrackingWriteAccess`). */
    writable: boolean;
    canShip: boolean;
    /** Opens the batch dialog: a batch to change, or null to add one (`Tambah Batch`, `Atur Produksi`). Only the `production` view uses it. */
    onEditBatch?: (item: ResponsePurchaseTrackingItemDTO, batch: ResponsePurchaseTrackingBatchDTO | null, opener: HTMLElement) => void;
    onShip?: (item: ResponsePurchaseTrackingItemDTO) => void;
    onNotice: (notice: TrackingStatusNotice | null) => void;
    onReload?: () => Promise<unknown>;
    /** An uncertain status answer is open: the status buttons wait for `Muat ulang` (IP-BR7). */
    blocked: boolean;
};

/**
 * One PO item (IP-BR8). Header: SKU, name with the item type, and `Dipesan` in the line unit with its item-unit
 * equivalent (BR18). Body: progress and, on PO Tracking, the production. Footer `Aksi`:
 * at most two buttons and, on PO Tracking, the link `PO Delivery` (IP-BR1). PO Delivery has the button `Kirim` (IP-BR9).
 */
export function TrackingItemCard({ detail, item, view, writable, canShip, onEditBatch, onShip, onNotice, onReload, blocked }: TrackingItemCardProps) {
    const mode = detail.capabilities.mode;
    const name = trackingItemName(item);
    const equivalent = trackingItemEquivalent(item);
    const batches = item.batches ?? [];
    const unallocated = item.unallocated_qty ?? 0;
    // Item level button (PB-BR11): `Atur Produksi` while the item has no batch, `Tambah Batch` while a quantity is unallocated.
    // Only EDIT mode adds a batch; a completed PO takes a correction of an existing batch (`Ubah Progres` of its row).
    const addLabel = batches.length === 0 ? "Atur Produksi" : unallocated > 0 ? "Tambah Batch" : null;
    const showAdd = onEditBatch !== undefined && writable && mode === "EDIT" && addLabel !== null;
    // BR38: the shipment form opens for an item that may be shipped, in an editable PO, by a user who may send.
    const canOpenShipment = writable && canShip && mode === "EDIT" && canShipItem(item);
    const showShip = view === "delivery" && onShip !== undefined && canOpenShipment;
    const compact = view === "production";
    const hasActions = compact || showShip;

    return (
        <li className={compact
            ? "grid min-w-0 grid-cols-1 items-start gap-3 px-3 py-4 [overflow-wrap:anywhere] @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] @2xl:gap-x-6 @2xl:px-5 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_17rem] max-lg:[&_button]:min-h-11"
            : "flex flex-col gap-3 rounded-md border border-border bg-card p-4"}>
            <div className={compact ? "flex min-w-0 justify-between gap-2 @2xl:flex-col" : "flex items-start justify-between gap-3"}>
                <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-mono text-[11px] font-bold text-muted-foreground">{trackingItemSku(item)}</span>
                    <span className="text-sm font-bold text-foreground">
                        {name}
                        <PoItemTypeChip type={item.item?.type} />
                    </span>
                    {item.quantity_flag && <TrackingQuantityFlags flags={[item.quantity_flag]} />}
                </div>
                <div className={compact ? "flex min-w-0 max-w-[44%] shrink-0 flex-col text-right @2xl:max-w-none @2xl:text-left" : "flex shrink-0 flex-col items-end text-right"}>
                    <span className={compact ? "text-xs text-muted-foreground" : "text-[10px] font-extrabold uppercase text-muted-foreground"}>Dipesan</span>
                    <span className="text-sm font-bold tabular-nums">{formatTrackingQuantity(item.net_ordered_qty, item.unit)}</span>
                    {equivalent !== null && <span className="text-[11px] text-muted-foreground">{equivalent}</span>}
                    {item.cancelled_qty > 0 && <span className="text-[11px] text-muted-foreground">Dibatalkan {formatTrackingQuantity(item.cancelled_qty, item.unit)}</span>}
                </div>
            </div>
            <TrackingProgressBar item={item} compact={compact} />
            <div className={compact ? "flex min-w-0 flex-col gap-2 @2xl:col-span-full @2xl:flex-row @2xl:items-center @2xl:justify-between @5xl:col-span-1 @5xl:flex-col @5xl:items-stretch @5xl:border-l @5xl:pl-4" : "contents"}>
                {compact && batches.length === 0 && <ProductionPart item={item} />}
                {hasActions && (
                    <div role="group" aria-label={`Aksi ${name}`} className={compact ? "flex flex-wrap items-center justify-between gap-2" : "flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"}>
                        <div className="flex flex-wrap items-center gap-2">
                            {showAdd && onEditBatch && (
                                <Can perm={TRACKING_WRITE}>
                                    <Button type="button" variant="outline" size="sm" className="h-8 shrink-0" aria-label={`${addLabel} ${name}`} onClick={(event) => onEditBatch(item, null, event.currentTarget)}>
                                        {addLabel}
                                    </Button>
                                </Can>
                            )}
                            {showShip && onShip && (
                                <Can perm={TRACKING_WRITE}>
                                    <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Kirim ${name}`} onClick={() => onShip(item)}>
                                        Kirim
                                    </Button>
                                </Can>
                            )}
                        </div>
                        {view === "production" && (
                            <Button asChild variant="link" size="sm" className="h-8 px-0 max-lg:h-11">
                                <Link
                                    to="/purchase/delivery/$poSlug"
                                    params={{ poSlug: detail.slug }}
                                    search={deliveryDetailSearchForItem(canOpenShipment ? item.slug : undefined, detail.category)}
                                    aria-label={`PO Delivery ${name}`}
                                >
                                    PO Delivery
                                    <ArrowRight className="size-3.5" aria-hidden="true" />
                                </Link>
                            </Button>
                        )}
                    </div>
                )}
            </div>
            {view === "production" && batches.length > 0 && (
                <div className="col-span-full flex min-w-0 flex-col gap-2">
                    {batches.map((batch) => (
                        <TrackingBatchRow
                            key={batch.slug}
                            poSlug={detail.slug}
                            item={item}
                            batch={batch}
                            mode={mode}
                            writable={writable && onEditBatch !== undefined}
                            onEditBatch={(row, selected, opener) => onEditBatch?.(row, selected, opener)}
                            onNotice={onNotice}
                            onReload={onReload}
                            blocked={blocked}
                        />
                    ))}
                    {unallocated > 0 && <p className="text-xs text-muted-foreground">Belum dialokasikan {formatTrackingQuantity(unallocated, item.unit)}</p>}
                </div>
            )}
        </li>
    );
}
