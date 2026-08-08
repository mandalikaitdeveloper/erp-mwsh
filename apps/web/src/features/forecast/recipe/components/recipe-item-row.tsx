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

export const RECIPE_ITEM_GRID = "grid grid-cols-[1fr_92px_84px_32px] items-center gap-2";

export function RecipeItemRow({ control, index, onRemove, excludeSlugs, readOnly = false }: Props) {
    return (
        <div className={cn(RECIPE_ITEM_GRID, "rounded-md border border-border bg-card p-2")}>
            <Controller
                control={control}
                name={`items.${index}.rm_slug`}
                render={({ field }) => (
                    <RmPicker value={field.value} onChange={field.onChange} excludeSlugs={excludeSlugs} disabled={readOnly} />
                )}
            />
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
                    />
                )}
            />
            <Controller
                control={control}
                name={`items.${index}.use_size_calc`}
                render={({ field }) => (
                    <Switch
                        checked={field.value ?? false}
                        onCheckedChange={field.onChange}
                        disabled={readOnly}
                        aria-label="Pakai size-calc"
                        className="justify-self-center"
                    />
                )}
            />
            {readOnly ? (
                <span />
            ) : (
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 rounded-md text-destructive hover:bg-destructive/10 justify-self-center"
                    onClick={onRemove}
                >
                    <X className="size-4" />
                </Button>
            )}
        </div>
    );
}
