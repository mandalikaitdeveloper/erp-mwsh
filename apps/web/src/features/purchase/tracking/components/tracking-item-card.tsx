import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { TRACKING_WRITE } from "../tracking-access";
import { canShipItem } from "../tracking-form.schema";
import { deliveryDetailSearchForItem } from "../tracking-search";
import { arrivalOfDates, formatTrackingDate, formatTrackingQuantity } from "../tracking-format";
import { TRACKING_ARRIVAL_TONE, TRACKING_STAGE_LABELS, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { TrackingProgressBar } from "./tracking-progress-bar";
import { TrackingStatusButton, type TrackingStatusNotice } from "./tracking-status-button";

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
    onEditProduction?: (item: ResponsePurchaseTrackingItemDTO, opener: HTMLElement) => void;
    onShip?: (item: ResponsePurchaseTrackingItemDTO) => void;
    onNotice: (notice: TrackingStatusNotice | null) => void;
    onReload?: () => Promise<unknown>;
    /** An uncertain status answer is open: the status buttons wait for `Muat ulang` (IP-BR7). */
    blocked: boolean;
};

/**
 * One PO item (IP-BR8). Header: name, code, and `Dipesan`. Body: progress and, on PO Tracking, the production. Footer `Aksi`:
 * at most two buttons and, on PO Tracking, the link `PO Delivery` (IP-BR1). PO Delivery has the button `Kirim` (IP-BR9).
 */
export function TrackingItemCard({ detail, item, view, writable, canShip, onEditProduction, onShip, onNotice, onReload, blocked }: TrackingItemCardProps) {
    const mode = detail.capabilities.mode;
    const name = item.rm.name;
    const started = item.production !== null && item.production.planned_start_date !== null;
    // IP-BR1 to IP-BR5, IP-BR11: EDIT shows the status button and, once started, `Ubah Progres`. CORRECTION (a completed PO)
    // shows `Ubah Progres` for an item that has a record. A read-only PO and a reader show no button.
    const showStatus = onEditProduction !== undefined && writable && mode === "EDIT";
    const showEdit = onEditProduction !== undefined && writable && ((mode === "EDIT" && started) || (mode === "CORRECTION" && item.production !== null));
    // BR38: the shipment form opens for an item that may be shipped, in an editable PO, by a user who may send.
    const canOpenShipment = writable && canShip && mode === "EDIT" && canShipItem(item);
    const showShip = view === "delivery" && onShip !== undefined && canOpenShipment;
    const hasActions = view === "production" || showShip;

    return (
        <li className="flex flex-col gap-3 rounded-md border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col">
                    <span className="text-sm font-bold text-foreground">{name}</span>
                    {item.rm.code && <span className="font-mono text-[11px] text-muted-foreground">{item.rm.code}</span>}
                </div>
                <div className="flex shrink-0 flex-col items-end text-right">
                    <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Dipesan</span>
                    <span className="text-sm font-bold tabular-nums">{formatTrackingQuantity(item.net_ordered_qty, item.unit)}</span>
                    {item.cancelled_qty > 0 && <span className="text-[11px] text-muted-foreground">Dibatalkan {formatTrackingQuantity(item.cancelled_qty, item.unit)}</span>}
                </div>
            </div>
            <TrackingProgressBar item={item} />
            {view === "production" && <ProductionPart item={item} />}
            {hasActions && (
                <div role="group" aria-label={`Aksi ${name}`} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                        {showStatus && onEditProduction && (
                            <Can perm={TRACKING_WRITE}>
                                <TrackingStatusButton poSlug={detail.slug} item={item} onAdjust={onEditProduction} onNotice={onNotice} onReload={onReload} blocked={blocked} />
                            </Can>
                        )}
                        {showEdit && onEditProduction && (
                            <Can perm={TRACKING_WRITE}>
                                <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Ubah progres ${name}`} onClick={(event) => onEditProduction(item, event.currentTarget)}>
                                    Ubah Progres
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
                        <Button asChild variant="link" size="sm" className="h-7 px-0">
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
        </li>
    );
}
