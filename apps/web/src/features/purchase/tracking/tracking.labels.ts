import type { PurchaseTrackingProductionStageDTO } from "@erp/shared/enums";
import type {
    PURCHASE_TRACKING_FOLLOW_UP,
    QueryPurchaseTrackingDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

export type TrackingFollowUp = (typeof PURCHASE_TRACKING_FOLLOW_UP)[number];

export const TRACKING_TAB_LABELS: Record<QueryPurchaseTrackingDTO["tab"], string> = {
    active: "Aktif",
    history: "Riwayat",
};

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
