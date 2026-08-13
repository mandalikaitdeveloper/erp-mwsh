import { Controller, type Control } from "react-hook-form";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
import type { RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

interface Props {
    control: Control<RequestFGRecipeDTO>;
    index: number;
    onRemove: () => void;
    excludeSlugs: string[];
    readOnly?: boolean;
}

export const RECIPE_ITEM_GRID = "grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_112px_96px_32px] sm:items-center sm:gap-2";

export function RecipeItemRow({ control, index, onRemove, excludeSlugs, readOnly = false }: Props) {
    return (
        <div className={cn(RECIPE_ITEM_GRID, "rounded-md border border-border bg-card p-3 sm:p-2")}>
            <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground sm:hidden">Bahan Baku</span>
                <Controller
                    control={control}
                    name={`items.${index}.rm_slug`}
                    render={({ field }) => (
                        <RmPicker value={field.value} onChange={field.onChange} excludeSlugs={excludeSlugs} disabled={readOnly} />
                    )}
                />
            </div>
            <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground sm:hidden">Kuantitas</span>
                <Controller
                    control={control}
                    name={`items.${index}.quantity`}
                    render={({ field }) => (
                        <Input
                            type="number"
                            step="any"
                            className="h-9 text-xs"
                            value={field.value != null ? String(field.value) : ""}
                            onChange={(e) => field.onChange(Number(e.target.value))}
                            disabled={readOnly}
                            aria-label="Kuantitas bahan baku"
                        />
                    )}
                />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/50 px-3 py-2 sm:justify-center sm:border-0 sm:bg-transparent sm:p-0">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground sm:hidden">Size-Calc</span>
                <Controller
                    control={control}
                    name={`items.${index}.use_size_calc`}
                    render={({ field }) => (
                        <Switch
                            checked={field.value ?? false}
                            onCheckedChange={field.onChange}
                            disabled={readOnly}
                            aria-label="Pakai size-calc"
                            className="sm:justify-self-center"
                        />
                    )}
                />
            </div>
            {readOnly ? (
                <span />
            ) : (
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-full rounded-md text-destructive hover:bg-destructive/10 sm:size-8 sm:justify-self-center"
                    aria-label="Hapus bahan baku"
                    onClick={onRemove}
                >
                    <X className="size-4" />
                    <span className="text-xs font-bold sm:hidden">Hapus Bahan</span>
                </Button>
            )}
        </div>
    );
}
