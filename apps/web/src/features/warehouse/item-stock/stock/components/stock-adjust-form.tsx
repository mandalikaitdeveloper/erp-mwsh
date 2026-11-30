import { ITEM_STOCK_ADJUST_MAX_MONTHS_BACK } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import type { ItemStockAdjustCommand, ItemStockAdjustFormValues } from "../stock.schema";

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

/** The form values of a sent command. A reopened panel shows the values of its lost answer, so a resend matches the body. */
export function attemptFormValues(command: ItemStockAdjustCommand): ItemStockAdjustFormValues {
    return {
        item_id: command.item_id,
        location_slug: command.location_slug,
        period_month: command.period_month,
        mode: command.mode,
        qty: String(command.qty),
        reason: command.reason,
    };
}

const UNCERTAIN_MESSAGE = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
const IDENTITY_MESSAGE = "Sesi berubah. Muat ulang halaman.";

/**
 * The text of the uncertain notice (DS-M07). A read that failed shows its own text. A refusal with a server message
 * (for example a 429 or a 409) shows that message: the save is still uncertain, the user decides on Kirim Ulang.
 */
export function adjustOutcomeDescription(reloadError: unknown, error: unknown): string {
    if (reloadError instanceof Error) return reloadError.message;
    if (error instanceof ApiOutcomeUnknownError && error.reason === "identity") return IDENTITY_MESSAGE;
    if (error instanceof ApiClientError && classifyMutationOutcome(error) === "failure") return error.message;
    return UNCERTAIN_MESSAGE;
}
