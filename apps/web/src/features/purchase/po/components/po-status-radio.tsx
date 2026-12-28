import { useId } from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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

/** Radix needs a string value; this sentinel stands for `undefined` and never leaves the component. */
const ALL_VALUE = "ALL";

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
    const idPrefix = useId();
    return (
        <div className="min-w-0 overflow-x-auto">
            <RadioGroup
                aria-label="Status Pesanan Pembelian"
                orientation="horizontal"
                value={status ?? ALL_VALUE}
                onValueChange={(value) => onStatusChange(value === ALL_VALUE ? undefined : (value as LifecycleStatus))}
                className="flex min-w-max gap-2"
            >
                {items.map((option) => {
                    const value = option.value ?? ALL_VALUE;
                    const id = `${idPrefix}-${value}`;
                    return (
                        <label key={value} htmlFor={id} className={cn(ITEM_CLASS, status === option.value && option.tone)}>
                            <RadioGroupItem id={id} value={value} />
                            {option.label}
                        </label>
                    );
                })}
            </RadioGroup>
        </div>
    );
}
