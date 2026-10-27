import { FileText, Rows3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PurchaseOrderViewMode } from "../po-view-mode";

const OPTIONS = [
    { value: "po", label: "Per PO", icon: FileText },
    { value: "item", label: "Per Item", icon: Rows3 },
] as const satisfies ReadonlyArray<{ value: PurchaseOrderViewMode; label: string; icon: typeof FileText }>;

export function PurchaseOrderViewModeToggle({
    mode,
    onModeChange,
}: {
    mode: PurchaseOrderViewMode;
    onModeChange: (mode: PurchaseOrderViewMode) => void;
}) {
    return (
        <div role="group" aria-label="Tampilan daftar Pesanan Pembelian (PO)" className="inline-flex w-fit gap-1 rounded-md border border-border bg-card p-1">
            {OPTIONS.map((option) => {
                const active = mode === option.value;
                const Icon = option.icon;
                return (
                    <Button
                        key={option.value}
                        type="button"
                        size="sm"
                        variant={active ? "secondary" : "ghost"}
                        aria-pressed={active}
                        onClick={() => onModeChange(option.value)}
                        className={cn("min-h-11 gap-1.5 px-3 text-xs font-bold", active && "text-foreground")}
                    >
                        <Icon className="size-3.5" aria-hidden />
                        {option.label}
                    </Button>
                );
            })}
        </div>
    );
}
