import {
    ITEM_STOCK_ADJUST_MAX_MONTHS_BACK,
    type RequestAdjustItemStockFgDTO,
    type RequestAdjustItemStockRmDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { toItemStockAdjustRequest, type ItemStockAdjustFormValues } from "../stock.schema";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";

export const ADJUST_MODE_OPTIONS: { value: string; label: string }[] = [
    { value: "IN", label: "IN" },
    { value: "OUT", label: "OUT" },
];

/** BR14: the current Asia/Jakarta month and the months before it, oldest first. No older month is offered. */
export function adjustPeriodOptions(now: Date): string[] {
    const [year, month] = currentPeriodMonth(now).split("-").map(Number);
    const current = year * 12 + (month - 1);
    return Array.from({ length: ITEM_STOCK_ADJUST_MAX_MONTHS_BACK + 1 }, (_, index) => {
        const total = current - ITEM_STOCK_ADJUST_MAX_MONTHS_BACK + index;
        return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
    });
}

/** The payload fields that a replay compares. The key is not part of the payload. */
export function adjustFingerprint(body: RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO): string {
    return JSON.stringify([body.item_id, body.location_slug, body.period_month, body.mode, body.qty, body.reason]);
}

export interface AdjustAttempt {
    key: string;
    fingerprint: string;
    body: RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO;
}

/** The form values of a sent body. A reopened panel shows the lost answer's values, so a resend matches the body. */
export function attemptFormValues(body: RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO): ItemStockAdjustFormValues {
    return {
        item_id: body.item_id,
        location_slug: body.location_slug,
        period_month: body.period_month,
        mode: body.mode,
        qty: String(body.qty),
        reason: body.reason,
    };
}

/**
 * The key of the next submit (FS10). The key stays while the payload is unchanged, so a repeat sends the same
 * body. A changed payload gets a new key. A lost answer keeps the attempt as it was sent (FS12), because the
 * panel is read-only until "Kirim Ulang" or a close.
 */
export function nextAdjustAttempt(previous: AdjustAttempt | null, values: ItemStockAdjustFormValues): AdjustAttempt {
    const fingerprint = adjustFingerprint(toItemStockAdjustRequest(values, ""));
    if (previous && previous.fingerprint === fingerprint) return previous;
    const key = crypto.randomUUID();
    return { key, fingerprint, body: toItemStockAdjustRequest(values, key) };
}
