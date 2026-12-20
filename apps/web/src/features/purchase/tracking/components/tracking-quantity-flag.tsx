import { TRACKING_QUANTITY_FLAG_LABELS, TRACKING_STATUS_PILL_CLASSES, type TrackingQuantityFlag } from "../tracking.labels";

const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";

export type TrackingQuantityFlagsProps = { flags: readonly TrackingQuantityFlag[] };

/** The quantity flags of an item, a shipment, or a PO as pills with text (lot-inspection BR31). Nothing without a flag. */
export function TrackingQuantityFlags({ flags }: TrackingQuantityFlagsProps) {
    if (flags.length === 0) return null;
    return (
        <span className="flex flex-wrap items-center gap-1">
            {flags.map((flag) => <span key={flag} className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.warning}`}>{TRACKING_QUANTITY_FLAG_LABELS[flag]}</span>)}
        </span>
    );
}
