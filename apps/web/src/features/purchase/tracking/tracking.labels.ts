import type { PurchaseTrackingProductionStageDTO } from "@erp/shared/enums";
import type {
    PURCHASE_TRACKING_ARRIVAL_STATUS,
    PURCHASE_TRACKING_DELIVERY_STATUS,
    PURCHASE_TRACKING_FOLLOW_UP,
    PURCHASE_TRACKING_TIMELINE_STATUS,
    QueryPurchaseTrackingDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

export type TrackingFollowUp = (typeof PURCHASE_TRACKING_FOLLOW_UP)[number];

export const TRACKING_TAB_LABELS: Record<QueryPurchaseTrackingDTO["tab"], string> = {
    active: "Aktif",
    history: "Riwayat",
};

/** Tabs of the PO Tracking list since S3: the per-item production list and the per-PO history. */
export const TRACKING_LIST_TAB_LABELS = {
    production: "Produksi",
    history: "Riwayat",
} as const;

export type TrackingTone = "neutral" | "info" | "success" | "warning";

/** Timeline status of a PO item in production (BR21): label and tone (ui.md → tab `Produksi`). */
export const TRACKING_TIMELINE_STATUS: Record<(typeof PURCHASE_TRACKING_TIMELINE_STATUS)[number], { label: string; tone: TrackingTone }> = {
    FINISHED: { label: "Selesai", tone: "success" },
    OVERDUE: { label: "Terlambat", tone: "warning" },
    NOT_STARTED: { label: "Belum Mulai", tone: "neutral" },
    NEAR_FINISH: { label: "Hampir Selesai", tone: "warning" },
    FOLLOW_UP: { label: "Perlu Follow Up", tone: "info" },
    IN_PRODUCTION: { label: "Dalam Produksi", tone: "info" },
};

/** Badge on the stage of an auto-started production that nobody has checked yet (BR30). */
export const TRACKING_CHECK_PRODUCTION_LABEL = "Cek Produksi";

/** Follow-up flags come from the server. The overdue label adds the server-computed day count. */
export function trackingFollowUpLabel(flag: TrackingFollowUp, overdueDays: number | null): string {
    switch (flag) {
        case "OVERDUE_ARRIVAL":
            return overdueDays === null ? "Terlambat" : `Terlambat ${overdueDays} hari`;
        case "PRODUCTION_BLOCKER":
            return "Kendala produksi";
        case "EXCESS_SHIPPED":
            return "Pengiriman melebihi pesanan";
    }
}

export const TRACKING_STAGE_LABELS: Record<PurchaseTrackingProductionStageDTO, string> = {
    WAITING: "Menunggu",
    IN_PRODUCTION: "Diproduksi supplier",
    READY_TO_SHIP: "Siap kirim",
};

export const TRACKING_TRANSPORT_OPTIONS = [
    { value: "SEA", label: "Laut (SEA)" },
    { value: "AIR", label: "Udara (AIR)" },
    { value: "ROAD", label: "Darat (Truk ekspedisi)" },
    { value: "COURIER", label: "Kurir" },
    { value: "PICKUP", label: "Diambil sendiri" },
    { value: "OTHER", label: "Lainnya" },
] as const;

export const TRACKING_MISSING_ETA_LABEL = "ETA belum diisi";
// BR27: a shipment saved before the release shows its stored ETA with this label.
export const TRACKING_LEGACY_ETA_LABEL = "(data lama)";
export const TRACKING_UNAVAILABLE_LABEL = "Riwayat tracking belum tersedia";

export const TRACKING_SHIPMENT_STATUS_LABELS = {
    notShipped: "Belum dikirim",
    shipped: "Dikirim",
    arrived: "Tiba",
} as const;

export const TRACKING_STATUS_PILL_CLASSES = {
    neutral: "border-border bg-muted text-muted-foreground",
    info: "border-info/25 bg-info/10 text-info",
    success: "border-success/25 bg-success/10 text-success",
    warning: "border-warning/25 bg-warning/10 text-warning",
} as const;

/** Tabs of PO Delivery (BR25). */
export const TRACKING_DELIVERY_TAB_LABELS = {
    in_transit: "Dalam Perjalanan",
    all: "Semua",
} as const;

/** Delivery status of one shipment (BR25): label and tone (ui.md → PO Delivery). */
export const TRACKING_DELIVERY_STATUS: Record<(typeof PURCHASE_TRACKING_DELIVERY_STATUS)[number], { label: string; tone: TrackingTone }> = {
    NOT_SHIPPED: { label: "Belum Dikirim", tone: "neutral" },
    IN_TRANSIT: { label: "Dalam Perjalanan", tone: "info" },
    LATE: { label: "Terlambat", tone: "warning" },
    ARRIVED: { label: "Tiba", tone: "success" },
};

export type TrackingArrivalStatus = (typeof PURCHASE_TRACKING_ARRIVAL_STATUS)[number];

/** Tone of a finish or arrival status (BR33, BR34): late is a warning, on time and early are good news. */
export const TRACKING_ARRIVAL_TONE: Record<TrackingArrivalStatus, TrackingTone> = {
    ON_TIME: "success",
    LATE: "warning",
    EARLY: "success",
};

/** "Tepat waktu", "Terlambat N hari", "Lebih cepat N hari". `days` is ATA − ETA: only its size counts. */
export function trackingArrivalLabel(status: TrackingArrivalStatus, days: number): string {
    if (status === "ON_TIME") return "Tepat waktu";
    return `${status === "LATE" ? "Terlambat" : "Lebih cepat"} ${Math.abs(days)} hari`;
}
