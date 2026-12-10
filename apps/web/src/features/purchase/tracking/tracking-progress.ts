import type { ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";

/** One part of the stacked progress bar of an item. `quantity` is `null` when the value is not available. */
export type ProgressSegment = {
    key: "received" | "shipping" | "open";
    label: string;
    quantity: number | null;
    /** Share of the net ordered quantity, from 0 to 100. The parts of one item never exceed 100 in total. */
    percent: number;
};

export type KpiKey = "ordered" | "shipped" | "inQc" | "received" | "open";

/** Header KPI order and labels (Indonesian UI text). */
export const KPI_ORDER: readonly KpiKey[] = ["ordered", "shipped", "inQc", "received", "open"];
export const KPI_LABELS: Record<KpiKey, string> = {
    ordered: "Dipesan",
    shipped: "Dikirim",
    inQc: "Dalam QC",
    received: "Diterima",
    open: "Open",
};

/** The sums of one unit group. A `null` value means one item of the group has no value. */
export type UnitKpis = { unit: string | null; itemCount: number; values: Record<KpiKey, number | null> };

const clampPercent = (value: number): number => Math.min(Math.max(value, 0), 100);

/** Sum of the values. Returns `null` when one value is missing, so an unknown part never shows as zero. */
const sumOf = (values: (number | null | undefined)[]): number | null => {
    let total = 0;
    for (const value of values) {
        if (value === null || value === undefined) return null;
        total += value;
    }
    return total;
};

/**
 * Stacked progress of one item in three disjoint parts: Diterima, Dikirim belum diterima and Belum dikirim.
 * Dikirim belum diterima is the shipped quantity that is not received yet (shipped minus received, never below 0).
 * Belum dikirim is the rest of the net ordered quantity (never below 0). Dalam QC is not a part: the bar shows it as
 * text, because a DIRECT receipt holds the same quantity in received and in QC. Without shipment data, Dikirim belum
 * diterima is `null` and Belum dikirim keeps the open quantity.
 */
export function itemProgressSegments(item: ResponsePurchaseTrackingItemDTO): ProgressSegment[] {
    const received = item.received_qty;
    const open = item.open_qty ?? item.supplier_open_qty;
    const shipping = item.shipped_qty === null ? null : Math.max(item.shipped_qty - received, 0);
    const rest = shipping === null ? open : Math.max(item.net_ordered_qty - received - shipping, 0);
    const parts: Omit<ProgressSegment, "percent">[] = [
        { key: "received", label: "Diterima", quantity: received },
        { key: "shipping", label: "Dikirim belum diterima", quantity: shipping },
        { key: "open", label: "Belum dikirim", quantity: rest },
    ];
    const base = item.net_ordered_qty;
    let offset = 0;
    return parts.map((part) => {
        const share = part.quantity === null || base <= 0 ? 0 : clampPercent((part.quantity / base) * 100);
        const percent = Math.min(share, 100 - offset);
        offset += percent;
        return { ...part, percent };
    });
}

/** Sums of the items, one value per header KPI. */
function sumKpis(items: ResponsePurchaseTrackingItemDTO[]): Record<KpiKey, number | null> {
    return {
        ordered: sumOf(items.map((item) => item.ordered_qty)),
        shipped: sumOf(items.map((item) => item.shipped_qty)),
        inQc: sumOf(items.map((item) => item.in_qc_qty)),
        received: sumOf(items.map((item) => item.received_qty)),
        open: sumOf(items.map((item) => item.open_qty ?? item.supplier_open_qty)),
    };
}

/** The header KPIs per unit group, in first-seen order. Units never mix in one sum (BR22). */
export function unitKpis(items: ResponsePurchaseTrackingItemDTO[]): UnitKpis[] {
    const groups = new Map<string | null, ResponsePurchaseTrackingItemDTO[]>();
    for (const item of items) groups.set(item.unit, [...(groups.get(item.unit) ?? []), item]);
    return Array.from(groups, ([unit, group]) => ({ unit, itemCount: group.length, values: sumKpis(group) }));
}
