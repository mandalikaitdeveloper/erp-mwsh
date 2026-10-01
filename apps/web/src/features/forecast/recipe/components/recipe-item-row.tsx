import { Controller, useWatch, type Control } from "react-hook-form";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
import type { RmPickerQueryParams } from "@/features/inventory/rm/components/rm-picker";
import type { RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { recipeQueries } from "../recipe.queries";

interface Props {
    control: Control<RequestFGRecipeDTO>;
    index: number;
    onRemove: () => void;
    readOnly?: boolean;
    /** Display label for the saved RM (from recipe detail) when it isn't in the picker's loaded page. */
    rmLabel?: string;
    rmLabels?: ReadonlyMap<string, string>;
}

export const RECIPE_ITEM_GRID = "grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_112px_96px_32px] sm:items-center sm:gap-2";

export function RecipeItemRow({ control, index, onRemove, readOnly = false, rmLabel, rmLabels }: Props) {
    const rmSlug = useWatch({ control, name: `items.${index}.rm_slug`, exact: true });
    const selectedLabel = rmLabels?.get(rmSlug) ?? rmLabel;
    return (
        <div className={cn(RECIPE_ITEM_GRID, "rounded-md border border-border bg-card p-3 sm:p-2")}>
            <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground sm:hidden">Bahan Baku</span>
                <Controller
                    control={control}
                    name={`items.${index}.rm_slug`}
                    render={({ field, fieldState }) => (
                        <>
                            <RmPicker
                                value={field.value}
                                onChange={field.onChange}
                                disabled={readOnly}
                                selectedLabel={selectedLabel}
                                queryOptions={(params: RmPickerQueryParams) => recipeQueries.materials({
                                        search: params.search,
                                        page: params.page,
                                        take: params.take,
                                    })}
                            />
                            {fieldState.error?.message && (
                                <p className="text-xs text-destructive">{fieldState.error.message}</p>
                            )}
                        </>
                    )}
                />
            </div>
            <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground sm:hidden">Kuantitas</span>
                <Controller
                    control={control}
                    name={`items.${index}.quantity`}
                    render={({ field, fieldState }) => (
                        <>
                            <Input
                                type="number"
                                step="any"
                                className="h-9 text-xs"
                                value={field.value != null ? String(field.value) : ""}
                                // Empty → null (not 0, not undefined): RHF's Controller falls back to the
                                // default value when a field is `undefined`, which would re-display the old
                                // quantity. `null` still fails schema validation ("Kuantitas wajib berupa angka").
                                onChange={(e) => field.onChange(e.target.value === "" ? null : Number(e.target.value))}
                                disabled={readOnly}
                                aria-label="Kuantitas bahan baku"
                                aria-invalid={fieldState.error ? true : undefined}
                            />
                            {fieldState.error?.message && (
                                <p className="text-xs text-destructive">{fieldState.error.message}</p>
                            )}
                        </>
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
