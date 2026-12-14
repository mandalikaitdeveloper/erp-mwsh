import type { ResponsePurchaseTrackingBatchDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { TRACKING_WRITE } from "../tracking-access";
import { arrivalOfDates, formatTrackingDate, formatTrackingQuantity } from "../tracking-format";
import { TRACKING_ARRIVAL_TONE, TRACKING_STAGE_LABELS, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { TrackingBatchStatusButton } from "./tracking-batch-status-button";
import type { TrackingStatusNotice } from "./tracking-status-notice";
import { trackingItemName } from "../tracking-item-display";

const PILL = "w-fit rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest";

export type TrackingBatchRowProps = {
    poSlug: string;
    item: ResponsePurchaseTrackingItemDTO;
    batch: ResponsePurchaseTrackingBatchDTO;
    /** The PO mode and the tracking write grant decide the buttons (IP-BR1, IP-BR5, IP-BR11). */
    mode: "EDIT" | "CORRECTION" | "READ_ONLY";
    writable: boolean;
    /** `Ubah Progres`: opens the batch dialog. `opener` takes the focus back when the dialog closes. */
    onEditBatch: (item: ResponsePurchaseTrackingItemDTO, batch: ResponsePurchaseTrackingBatchDTO, opener: HTMLElement) => void;
    onNotice: (notice: TrackingStatusNotice | null) => void;
    onReload?: () => Promise<unknown>;
    blocked: boolean;
};

/** One production batch of an item (PB-BR11): number and quantity, pills, one date line, the blocker, and at most two buttons. */
export function TrackingBatchRow({ poSlug, item, batch, mode, writable, onEditBatch, onNotice, onReload, blocked }: TrackingBatchRowProps) {
    const finish = arrivalOfDates(batch.planned_finish_date, batch.actual_finish_date);
    // PB-BR7: a finished batch whose quantity is in a shipment is read only. The server refuses the change too.
    const inDelivery = batch.in_delivery === true;
    const showStatus = writable && mode === "EDIT" && !inDelivery;
    const showEdit = writable && (mode === "EDIT" || mode === "CORRECTION") && !inDelivery;
    const dateLine = [
        batch.planned_start_date ? `Mulai ${formatTrackingDate(batch.planned_start_date)}` : "Belum dimulai",
        batch.production_days != null ? `${batch.production_days} hari` : null,
        batch.planned_finish_date ? `ETA ${formatTrackingDate(batch.planned_finish_date)}` : null,
        batch.actual_start_date ? `Aktual: ${formatTrackingDate(batch.actual_start_date)}${batch.actual_finish_date ? ` – ${formatTrackingDate(batch.actual_finish_date)}` : ""}` : null,
    ].filter((part): part is string => part !== null).join(" · ");
    const label = `batch ${batch.batch_no} ${trackingItemName(item)}`;
    return (
        <div className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-background/60 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-foreground">Batch {batch.batch_no} · {formatTrackingQuantity(batch.quantity, item.unit)}</span>
                    {!inDelivery && <span className={`${PILL} border-info/25 bg-info/10 text-info`}>{TRACKING_STAGE_LABELS[batch.stage]}</span>}
                    {inDelivery && <span className={`${PILL} border-border bg-muted text-muted-foreground`}>Sudah masuk pengiriman</span>}
                    {batch.check_required && <span className={`${PILL} border-warning/25 bg-warning/10 text-warning`}>Cek Produksi</span>}
                    {finish !== null && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[finish.status]]}`}>{trackingArrivalLabel(finish.status, finish.days)}</span>}
                </div>
                {(showStatus || showEdit) && (
                    <div role="group" aria-label={`Aksi ${label}`} className="flex flex-wrap items-center gap-2">
                        {showStatus && (
                            <Can perm={TRACKING_WRITE}>
                                <TrackingBatchStatusButton poSlug={poSlug} item={item} batch={batch} onNotice={onNotice} onReload={onReload} blocked={blocked} />
                            </Can>
                        )}
                        {showEdit && (
                            <Can perm={TRACKING_WRITE}>
                                <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Ubah progres ${label}`} onClick={(event) => onEditBatch(item, batch, event.currentTarget)}>
                                    Ubah Progres
                                </Button>
                            </Can>
                        )}
                    </div>
                )}
            </div>
            <span className="text-muted-foreground">{dateLine}</span>
            {batch.blocker_note && <span className="font-medium text-warning">Kendala: {batch.blocker_note}</span>}
        </div>
    );
}
