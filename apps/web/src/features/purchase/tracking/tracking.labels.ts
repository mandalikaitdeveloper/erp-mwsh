import type { PurchaseTrackingProductionStageDTO } from "@erp/shared/enums";
import type {
    PURCHASE_TRACKING_ARRIVAL_STATUS,
    PURCHASE_TRACKING_DELIVERY_STATUS,
    PURCHASE_TRACKING_ETA_HISTORY_KIND,
    PURCHASE_TRACKING_ETA_HISTORY_SOURCE,
    PURCHASE_TRACKING_INDICATOR,
    PURCHASE_TRACKING_NEXT_ACTION,
    PURCHASE_TRACKING_PO_STATUS,
    PURCHASE_TRACKING_QUANTITY_FLAG,
    PURCHASE_TRACKING_TIMELINE_STATUS,
    QueryPurchaseTrackingDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

export const TRACKING_TAB_LABELS: Record<QueryPurchaseTrackingDTO["tab"], string> = {
    active: "Aktif",
    history: "Riwayat",
};

/** Tabs of the PO Tracking list: the open POs (PU4, first), the per-item production list, and the per-PO history. */
export const TRACKING_LIST_TAB_LABELS = {
    open: "PO Terbuka",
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

/* ─── PU4: tracking status, indicators, next action, ETA history (tracking-simplify ui.md) ─────────────────────────── */

export type TrackingIndicatorTone = TrackingTone | "destructive";

/** Tracking status of a PO (BR1, BR2): label and tone. `Ordered` is neutral, the receipt states warm up to success. */
export const TRACKING_PO_STATUS: Record<(typeof PURCHASE_TRACKING_PO_STATUS)[number], { label: string; tone: TrackingTone }> = {
    ORDERED: { label: "Ordered", tone: "neutral" },
    WAITING_SHIPMENT: { label: "Menunggu Pengiriman", tone: "info" },
    IN_TRANSIT: { label: "Dalam Perjalanan", tone: "info" },
    PARTIALLY_RECEIVED: { label: "Diterima Sebagian", tone: "warning" },
    FULLY_RECEIVED: { label: "Diterima Seluruhnya", tone: "success" },
    COMPLETED: { label: "Selesai", tone: "success" },
    CANCELLED: { label: "Dibatalkan", tone: "neutral" },
};

/** Indicators of a PO (BR6), in the order of the API. `Terlambat` takes its day count from `overdue_days` (`trackingIndicatorLabel`). */
export const TRACKING_INDICATOR: Record<(typeof PURCHASE_TRACKING_INDICATOR)[number], { label: string; tone: TrackingIndicatorTone }> = {
    OVERDUE: { label: "Terlambat", tone: "destructive" },
    UPCOMING_ETA: { label: "ETA Mendekati", tone: "warning" },
    MISSING_PACKING_LIST: { label: "PL Belum Ada", tone: "warning" },
    PENDING_QC: { label: "Menunggu QC", tone: "info" },
    DELIVERY_ISSUE: { label: "Masalah Pengiriman", tone: "destructive" },
    ON_SCHEDULE: { label: "Sesuai Jadwal", tone: "success" },
};

/** "Terlambat 2 hari" for an overdue PO with a day count; the plain label otherwise. */
export function trackingIndicatorLabel(indicator: (typeof PURCHASE_TRACKING_INDICATOR)[number], overdueDays?: number | null): string {
    const { label } = TRACKING_INDICATOR[indicator];
    return indicator === "OVERDUE" && overdueDays != null ? `${label} ${overdueDays} hari` : label;
}

/** Cards of the tab `PO Terbuka` (BR4): label, and the filter a click sends (`Total PO Terbuka` clears it, `Selesai` opens `Riwayat`). */
export const TRACKING_CARD_LABELS = {
    open: "Total PO Terbuka",
    waiting_shipment: "Menunggu Pengiriman",
    in_transit: "Dalam Perjalanan",
    upcoming_eta: "ETA Mendekati",
    overdue: "Terlambat",
    partially_received: "Diterima Sebagian",
    completed: "Selesai",
} as const;

/** The one button of column `Tindakan` per `next_action` (ui.md → Tindakan). The target of each button is a T18 matter. */
export const TRACKING_NEXT_ACTION_LABELS: Record<(typeof PURCHASE_TRACKING_NEXT_ACTION)[number], string> = {
    FOLLOW_UP_SUPPLIER: "Follow-up Supplier",
    COMPLETE_PACKING_LIST: "Lengkapi PL",
    DECIDE_REJECT_FOLLOWUP: "Putuskan REJECT",
    CREATE_DELIVERY: "Buat Pengiriman",
    MONITOR_QC: "Pantau QC",
    MONITOR: "Lihat",
};

/** First column of `Riwayat ETA`: only a revision has a number (BR8); the first ETA is `Awal`; a first shipment ETA is not a revision. */
export function trackingEtaKindLabel(kind: (typeof PURCHASE_TRACKING_ETA_HISTORY_KIND)[number], revisionNo: number | null): string {
    if (kind === "INITIAL") return "Awal";
    if (kind === "SHIPMENT_SET") return "ETA pengiriman";
    return revisionNo === null ? "Revisi" : `Revisi ${revisionNo}`;
}

/** Column `Sumber` of `Riwayat ETA`. A shipment entry also names the shipment (`trackingEtaSourceLabel`). */
export const TRACKING_ETA_SOURCE_LABELS: Record<(typeof PURCHASE_TRACKING_ETA_HISTORY_SOURCE)[number], string> = {
    PO: "PO",
    TRACKING: "PO Tracking",
    PO_AMEND: "Amend PO",
    SHIPMENT: "Pengiriman",
};

export const TRACKING_NO_REFERENCE_LABEL = "Tanpa referensi";

/** "Pengiriman BL-2027-0001"; a shipment without a reference is `Pengiriman Tanpa referensi` (ui.md → ETA). */
export function trackingEtaSourceLabel(
    source: (typeof PURCHASE_TRACKING_ETA_HISTORY_SOURCE)[number],
    shipment: { reference: string | null } | null,
): string {
    if (source === "SHIPMENT" && shipment !== null) return `${TRACKING_ETA_SOURCE_LABELS.SHIPMENT} ${shipment.reference ?? TRACKING_NO_REFERENCE_LABEL}`;
    return TRACKING_ETA_SOURCE_LABELS[source];
}

/** `Selisih dari ETA Awal` (BR7): latest minus first ETA in whole days. */
export function trackingInitialDelayLabel(days: number | null): string {
    if (days === null) return "-";
    if (days === 0) return "Sesuai ETA Awal";
    return days > 0 ? `${days} hari lebih lambat` : `${Math.abs(days)} hari lebih cepat`;
}

export type TrackingQuantityFlag = (typeof PURCHASE_TRACKING_QUANTITY_FLAG)[number];

/** Quantity flag of a PO item from the QC count (lot-inspection BR28 to BR30). The numbers show in the shipment card. */
export const TRACKING_QUANTITY_FLAG_LABELS: Record<TrackingQuantityFlag, string> = {
    SURPLUS: "Ada kelebihan",
    SURPLUS_OVER_TOLERANCE: "Kelebihan lebih dari 10%",
    SHORTAGE: "Ada kekurangan",
};

/** A shipped item without a complete count (lot-inspection BR33). */
export const TRACKING_NOT_COUNTED_LABEL = "Belum dihitung";
