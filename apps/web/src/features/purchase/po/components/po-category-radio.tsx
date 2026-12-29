import { useId } from "react";
import { Check } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import type { PurchaseOrderCategory } from "../po-permissions";

export interface PurchaseOrderCategoryRadioProps {
    compact?: boolean;
    category: PurchaseOrderCategory | undefined;
    categories: readonly { value: PurchaseOrderCategory; label: string }[];
    onCategoryChange: (value: PurchaseOrderCategory) => void;
}

/** The "Kategori PO" row: one category at a time (user decision 2026-12-02, no "Semua kategori"). Shared by the PO list and the tracking lists. */
export function PurchaseOrderCategoryRadio({ category, categories, onCategoryChange, compact }: PurchaseOrderCategoryRadioProps) {
    const labelId = useId();
    if (categories.length === 0) return null;
    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            <span id={labelId} className={cn("font-semibold", compact && categories.length > 1 && "max-sm:sr-only")}>Kategori PO</span>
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
                                compact && "h-8 gap-1 px-1 text-xs max-lg:h-11 sm:min-w-26 sm:px-2",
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
    );
}
