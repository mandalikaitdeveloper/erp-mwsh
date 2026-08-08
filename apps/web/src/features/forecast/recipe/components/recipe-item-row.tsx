import { Controller, type Control } from "react-hook-form";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
import type { RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

interface Props {
    control: Control<RequestFGRecipeDTO>;
    index: number;
    onRemove: () => void;
    excludeSlugs: string[];
    readOnly?: boolean;
}

export function RecipeItemRow({ control, index, onRemove, excludeSlugs, readOnly = false }: Props) {
    return (
        <div className="flex items-center gap-2 rounded-md border border-border bg-card p-2">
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
                        className="h-9 w-28 text-xs"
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
                    <label className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase text-muted-foreground">
                        <Switch checked={field.value ?? false} onCheckedChange={field.onChange} disabled={readOnly} />
                        Size-calc
                    </label>
                )}
            />
            {!readOnly && (
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 rounded-md text-destructive hover:bg-destructive/10"
                    onClick={onRemove}
                >
                    <X className="size-4" />
                </Button>
            )}
        </div>
    );
}
