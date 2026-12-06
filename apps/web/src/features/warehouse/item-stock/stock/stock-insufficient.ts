import { formatQuantity } from "@/lib/utils";

export function stockInsufficientAvailable(error: unknown, fallback: number | null | undefined): number {
    const body = typeof error === "object" && error !== null && "body" in error ? error.body : null;
    const details = typeof body === "object" && body !== null && "details" in body && Array.isArray(body.details) ? body.details : [];
    return typeof details[0]?.available_qty === "number" ? details[0].available_qty : fallback ?? 0;
}

export function stockInsufficientMessage(quantity: number): string {
    return `Melebihi stok tersedia (Tersedia: ${formatQuantity(quantity)})`;
}

/** The refusal for a source condition that has a Sisa instead of a Tersedia (S7e Messages), for example Return. */
export function stockInsufficientRemainderMessage(conditionLabel: string, quantity: number): string {
    return `Melebihi sisa ${conditionLabel} (Sisa: ${formatQuantity(quantity)})`;
}
