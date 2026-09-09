import { cn } from "@/lib/utils";
import type { PurchaseOrderTableState } from "../use.po";

type LifecycleStatus = Extract<PurchaseOrderTableState, { mode: "lifecycle" }>["status"];

const OPTIONS = [
    { value: "ORDERED", label: "Ordered", tone: "border-primary text-primary" },
    { value: "PARTIALLY_RECEIVED", label: "Sebagian Diterima", tone: "border-warning text-warning" },
    { value: "RECEIVED", label: "Diterima", tone: "border-success text-success" },
    { value: "CANCELLED", label: "Dibatalkan", tone: "border-destructive text-destructive" },
] as const satisfies ReadonlyArray<{ value: LifecycleStatus; label: string; tone: string }>;

export const lifecycleStatusLabel = (status: LifecycleStatus): string =>
    OPTIONS.find((option) => option.value === status)?.label ?? status;

export function PurchaseOrderStatusRadio({
    status,
    onStatusChange,
}: {
    status: LifecycleStatus;
    onStatusChange: (status: LifecycleStatus) => void;
}) {
    return (
        <fieldset className="min-w-0">
            <legend className="sr-only">Status Purchase Order</legend>
            <div className="overflow-x-auto pb-1">
                <div className="flex min-w-max gap-2">
                    {OPTIONS.map((option) => (
                        <label
                            key={option.value}
                            className={cn(
                                "flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-bold focus-within:ring-2 focus-within:ring-ring",
                                status === option.value && option.tone,
                            )}
                        >
                            <input
                                type="radio"
                                name="purchase-order-status"
                                value={option.value}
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
