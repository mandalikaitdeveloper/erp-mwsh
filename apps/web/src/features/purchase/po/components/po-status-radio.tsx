import { cn } from "@/lib/utils";
import type { PurchaseOrderTableState } from "../use.po";
import {
    PURCHASE_ORDER_STATUS_LABELS,
    PURCHASE_ORDER_STATUS_TONES,
    purchaseOrderStatusLabel,
} from "../po.labels";

type LifecycleStatus = Extract<PurchaseOrderTableState, { mode: "lifecycle" }>["status"];

const OPTIONS = [
    { value: "ORDERED", label: PURCHASE_ORDER_STATUS_LABELS.ORDERED, tone: PURCHASE_ORDER_STATUS_TONES.ORDERED },
    { value: "PARTIALLY_RECEIVED", label: PURCHASE_ORDER_STATUS_LABELS.PARTIALLY_RECEIVED, tone: PURCHASE_ORDER_STATUS_TONES.PARTIALLY_RECEIVED },
    { value: "RECEIVED", label: PURCHASE_ORDER_STATUS_LABELS.RECEIVED, tone: PURCHASE_ORDER_STATUS_TONES.RECEIVED },
    { value: "CANCELLED", label: PURCHASE_ORDER_STATUS_LABELS.CANCELLED, tone: PURCHASE_ORDER_STATUS_TONES.CANCELLED },
] as const satisfies ReadonlyArray<{ value: LifecycleStatus; label: string; tone: string }>;

export const lifecycleStatusLabel = (status: LifecycleStatus): string =>
    purchaseOrderStatusLabel(status);

const ITEM_CLASS = "flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-medium pointer-coarse:h-11 focus-within:ring-2 focus-within:ring-ring";

export function PurchaseOrderStatusRadio({
    status,
    onStatusChange,
    statuses,
    allLabel,
}: {
    /** `undefined` selects the "all" option when `allLabel` is set. */
    status: LifecycleStatus | undefined;
    onStatusChange: (status: LifecycleStatus | undefined) => void;
    /** Show only these statuses (Ordered offers three); all four by default. */
    statuses?: readonly LifecycleStatus[];
    /** Adds a first option without a status, for a filter that may stay empty (tab Ordered, AC20). */
    allLabel?: string;
}) {
    const items: { value: LifecycleStatus | undefined; label: string; tone: string }[] = [
        ...(allLabel === undefined ? [] : [{ value: undefined, label: allLabel, tone: "border-primary/30 bg-primary/10 text-primary" }]),
        ...OPTIONS.filter((option) => statuses === undefined || statuses.includes(option.value)),
    ];
    return (
        <fieldset className="min-w-0">
            <legend className="sr-only">Status Pesanan Pembelian</legend>
            <div className="overflow-x-auto">
                <div className="flex min-w-max gap-2">
                    {items.map((option) => (
                        <label key={option.value ?? "all"} className={cn(ITEM_CLASS, status === option.value && option.tone)}>
                            <input
                                type="radio"
                                name="purchase-order-status"
                                value={option.value ?? ""}
                                checked={status === option.value}
                                onChange={() => onStatusChange(option.value)}
                                className="size-4 accent-primary"
                            />
                            {option.label}
                        </label>
                    ))}
                </div>
            </div>
        </fieldset>
    );
}
