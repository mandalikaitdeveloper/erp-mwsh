// po-eta-lead-time BR11: one arrival estimate per item line. It picks between backend values by `null` and computes no date and no sum (FA10).
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

type Line = Pick<NonNullable<ResponsePurchaseOrderDTO["items"]>[number], "estimated_arrival_date" | "lead_time_days" | "arrival_segments">;

/** `DETAIL` is the complete segment chain (BR7); `GLOBAL` is the master lead time estimate (BR1). */
export type ArrivalBasis = "DETAIL" | "GLOBAL";

export type ArrivalEstimate = {
    date: Line["estimated_arrival_date"] | null;
    basis: ArrivalBasis | null;
    days: number | null;
    /** The global estimate next to the detailed one; null with any other basis. */
    comparison: { date: Line["estimated_arrival_date"] | null; days: number } | null;
};

export function arrivalEstimate({ estimated_arrival_date, lead_time_days, arrival_segments }: Line): ArrivalEstimate {
    const global = estimated_arrival_date ?? null;
    const leadTime = lead_time_days ?? null;
    const detailed = arrival_segments?.estimated_arrival_date ?? null;
    if (detailed !== null) {
        return {
            date: detailed,
            basis: "DETAIL",
            days: arrival_segments?.total_days ?? null,
            comparison: leadTime === null ? null : { date: global, days: leadTime },
        };
    }
    return { date: global, basis: leadTime === null ? null : "GLOBAL", days: leadTime, comparison: null };
}
