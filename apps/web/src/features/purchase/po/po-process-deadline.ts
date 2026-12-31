import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatCalendarDate } from "@/lib/utils";
import { poCreatedDayInJakarta, todayInJakarta } from "./payment-form.schema";

/** A draft PO must reach `ORDERED` within this many Asia/Jakarta calendar days after its creation day. */
export const PO_PROCESS_DEADLINE_DAYS = 7;

const DAY_MS = 86_400_000;

export type PoProcessDeadlineResult = {
    /** The deadline day as `YYYY-MM-DD` (Asia/Jakarta). */
    day: string;
    daysLeft: number;
    tone: "normal" | "soon" | "overdue";
};

const utcMidnight = (day: string): number => Date.parse(`${day}T00:00:00.000Z`);

/** Display only: `null` for a status that needs no more processing. */
export function poProcessDeadline(
    { status, created_at }: Pick<ResponsePurchaseOrderDTO, "status"> & { created_at: Date | string },
    now: Date,
): PoProcessDeadlineResult | null {
    if (status !== "DRAFT" && status !== "PENDING_APPROVAL") return null;
    const deadline = utcMidnight(poCreatedDayInJakarta(created_at)) + PO_PROCESS_DEADLINE_DAYS * DAY_MS;
    const daysLeft = (deadline - utcMidnight(todayInJakarta(now))) / DAY_MS;
    const tone = daysLeft < 0 ? "overdue" : daysLeft <= 2 ? "soon" : "normal";
    return { day: new Date(deadline).toISOString().slice(0, 10), daysLeft, tone };
}

/** The one wording of the list, the card, and the detail. */
export function poProcessDeadlineText({ day, daysLeft, tone }: PoProcessDeadlineResult) {
    const suffix = tone === "normal" ? null
        : daysLeft < 0 ? `Lewat ${-daysLeft} hari`
            : daysLeft === 0 ? "Batas hari ini" : `Sisa ${daysLeft} hari`;
    return { label: "Batas Ordered", date: formatCalendarDate(new Date(utcMidnight(day))), suffix };
}
