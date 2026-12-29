import type { ResponsePurchaseTrackingRowDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import {
    TRACKING_INDICATOR,
    TRACKING_PO_STATUS,
    TRACKING_STATUS_PILL_CLASSES,
    trackingIndicatorLabel,
    type TrackingIndicatorTone,
} from "../tracking.labels";

const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";

const INDICATOR_PILL_CLASSES: Record<TrackingIndicatorTone, string> = {
    ...TRACKING_STATUS_PILL_CLASSES,
    destructive: "border-destructive/25 bg-destructive/10 text-destructive",
};

/** The tracking status of a PO (BR2) as one pill. Nothing for a row from a server that does not send the status yet (H06). */
export function TrackingStatusPill({ status }: { status: ResponsePurchaseTrackingRowDTO["tracking_status"] }) {
    if (status === undefined) return null;
    const { label, tone } = TRACKING_PO_STATUS[status];
    return <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[tone]}`}>{label}</span>;
}

/** The indicators of a PO (BR6), one badge each in the order of the API. `Terlambat` shows its day count. */
export function TrackingIndicatorBadges({
    indicators,
    overdueDays,
}: {
    indicators: ResponsePurchaseTrackingRowDTO["indicators"];
    overdueDays?: number | null;
}) {
    if (indicators === undefined || indicators.length === 0) return null;
    return (
        <span className="inline-flex flex-wrap gap-1">
            {indicators.map((indicator) => (
                <span key={indicator} className={`${PILL} ${INDICATOR_PILL_CLASSES[TRACKING_INDICATOR[indicator].tone]}`}>
                    {trackingIndicatorLabel(indicator, overdueDays)}
                </span>
            ))}
        </span>
    );
}
