import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import type { PurchaseOrderCategory } from "../po-permissions";

interface PurchaseOrderListHeaderProps {
    category: PurchaseOrderCategory | undefined;
    categories: readonly { value: PurchaseOrderCategory; label: string }[];
    onCategoryChange: (value: PurchaseOrderCategory) => void;
    actions?: ReactNode;
}

export function PurchaseOrderListHeader({ category, categories, onCategoryChange, actions }: PurchaseOrderListHeaderProps) {
    const labelId = useId();
    return (
        <header className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
                <h1 className="min-w-0 text-balance text-2xl font-bold tracking-tight text-primary">Pesanan Pembelian (PO)</h1>
                {actions}
            </div>
            {categories.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                    <span id={labelId} className="font-semibold">Kategori PO</span>
                    {categories.length === 1 ? (
                        <span>{categories[0].label}</span>
                    ) : (
                        <RadioGroup
                            aria-labelledby={labelId}
                            orientation="horizontal"
                            value={category}
                            onValueChange={(value) => {
                                const choice = categories.find((option) => option.value === value);
                                if (choice) onCategoryChange(choice.value);
                            }}
                            className="grid w-full grid-flow-col auto-cols-fr gap-0 rounded-md border bg-card p-0.5 sm:w-auto"
                        >
                            {categories.map((option) => (
                                <label key={option.value} className="relative cursor-pointer">
                                    <RadioGroupItem value={option.value} aria-label={option.label} className="peer sr-only" />
                                    <span className={cn(
                                        "flex h-9 items-center justify-center gap-1.5 rounded-sm px-2 font-medium sm:min-w-24 pointer-coarse:h-11",
                                        "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-1",
                                        category === option.value ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                                    )}>
                                        {category === option.value && <Check className="size-4" aria-hidden />}
                                        {option.label}
                                    </span>
                                </label>
                            ))}
                        </RadioGroup>
                    )}
                </div>
            )}
        </header>
    );
}
