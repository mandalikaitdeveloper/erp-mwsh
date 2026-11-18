import type { ResponsePurchaseTrackingChangeDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { TRACKING_STAGE_LABELS } from "./tracking.labels";

const EMPTY = "—";

const TITLES: Record<ResponsePurchaseTrackingChangeDTO["target"], Record<ResponsePurchaseTrackingChangeDTO["operation"], string>> = {
    PRODUCTION: { SET: "Progres produksi diatur", CREATE: "Progres produksi dibuat", UPDATE: "Progres produksi diubah" },
    SHIPMENT: { SET: "Pengiriman diatur", CREATE: "Pengiriman dibuat", UPDATE: "Pengiriman diubah" },
};

const FIELD_LABELS: Record<string, string> = {
    stage: "Tahap",
    planned_start_date: "Tanggal mulai rencana",
    planned_finish_date: "Tanggal selesai rencana",
    actual_start_date: "Tanggal mulai aktual",
    actual_finish_date: "Tanggal selesai aktual",
    blocker_note: "Kendala",
    transport_method: "Metode",
    reference: "Referensi",
    shipped_on: "Tanggal kirim",
    eta_date: "ETA",
    arrived_on: "Tanggal tiba",
    items: "Item",
};

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T/;

function allocationSummary(value: unknown[]): string {
    const total = value.reduce<number>((sum, entry) => {
        const quantity = typeof entry === "object" && entry !== null && "quantity" in entry ? Number(entry.quantity) : 0;
        return sum + Math.round((Number.isNaN(quantity) ? 0 : quantity) * 100);
    }, 0);
    return `${value.length} item (${total / 100})`;
}

function formatValue(field: string, value: unknown): string {
    if (value === null || value === undefined) return EMPTY;
    if (Array.isArray(value)) return allocationSummary(value);
    if (field === "stage" && typeof value === "string") return (TRACKING_STAGE_LABELS as Record<string, string>)[value] ?? value;
    if (typeof value === "string") return ISO_TIMESTAMP.test(value) ? value.slice(0, 10) : value;
    return String(value);
}

export type TrackingChangeDescription = { title: string; lines: string[] };

/** One readable line per field that changed. A first save lists the values that were set. */
export function describeTrackingChange(change: ResponsePurchaseTrackingChangeDTO): TrackingChangeDescription {
    const before = change.before;
    const lines: string[] = [];
    for (const [field, next] of Object.entries(change.after)) {
        const label = FIELD_LABELS[field] ?? field;
        if (before === null) {
            if (next !== null && next !== undefined) lines.push(`${label}: ${formatValue(field, next)}`);
            continue;
        }
        const previous = before[field];
        if (JSON.stringify(previous) === JSON.stringify(next)) continue;
        lines.push(`${label}: ${formatValue(field, previous)} → ${formatValue(field, next)}`);
    }
    return { title: TITLES[change.target][change.operation], lines };
}
