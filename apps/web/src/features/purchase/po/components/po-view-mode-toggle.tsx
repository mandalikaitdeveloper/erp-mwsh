import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PurchaseOrderViewMode } from "../po-view-mode";

const OPTIONS = [
    { value: "po", label: "Per PO" },
    { value: "item", label: "Per Item" },
] as const satisfies ReadonlyArray<{ value: PurchaseOrderViewMode; label: string }>;

export function PurchaseOrderViewModeToggle({
    mode,
    onModeChange,
}: {
    mode: PurchaseOrderViewMode;
    onModeChange: (mode: PurchaseOrderViewMode) => void;
}) {
    return (
        <div role="group" aria-label="Tampilan daftar Pesanan Pembelian (PO)" className="inline-flex h-9 w-fit gap-1 rounded-md border border-border bg-card p-1 pointer-coarse:h-11">
            {OPTIONS.map((option) => {
                const active = mode === option.value;
                return (
                    <Button
                        key={option.value}
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-pressed={active}
                        onClick={() => onModeChange(option.value)}
                        className={cn("h-7 px-2 sm:px-3 text-xs font-medium pointer-coarse:h-9", active && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground")}
                    >
                        {option.label}
                    </Button>
                );
            })}
        </div>
    );
}
