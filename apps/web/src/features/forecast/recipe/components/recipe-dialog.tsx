import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FlaskConical } from "lucide-react";
import {
    Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { cn } from "@/lib/utils";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { handleApiFormError } from "@/lib/utils/error";
import { RequestFGRecipeSchema, type RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { useRecipeDetail, useFormRecipe } from "../use.recipe";
import { RecipeItemRow, RECIPE_ITEM_GRID } from "./recipe-item-row";

interface Props {
    fgSlug: string;
    fgName: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function RecipeDialog({ fgSlug, fgName, open, onOpenChange }: Props) {
    const { data: recipe } = useRecipeDetail(open ? fgSlug : null);
    const { upsert } = useFormRecipe();
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.forecastRecipe.write);

    const form = useForm<RequestFGRecipeDTO>({
        resolver: zodResolver(RequestFGRecipeSchema),
        values: recipe
            ? {
                description: recipe.description ?? undefined,
                items: recipe.items.map((i) => ({ rm_slug: i.rm_slug, quantity: i.quantity, use_size_calc: i.use_size_calc })),
              }
            : { description: undefined, items: [] },
    });
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
    const selectedSlugs = form.watch("items").map((i) => i.rm_slug).filter(Boolean);

    const onSubmit = form.handleSubmit((body) => {
        upsert.mutate({ fgSlug, body }, {
            onSuccess: () => onOpenChange(false),
            onError: (err) => handleApiFormError(err, form.setError),
        });
    });

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
                <SheetHeader className="flex-row items-center gap-3 border-b border-border px-5 py-4">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <FlaskConical className="size-5 text-primary" />
                    </div>
                    <div>
                        <SheetTitle className="text-base font-bold text-foreground">Resep — {fgName}</SheetTitle>
                        <p className="text-[11px] text-muted-foreground">Kelola bahan baku (BOM) untuk produk ini</p>
                    </div>
                </SheetHeader>

                <Form methods={form} onSubmit={onSubmit} className="flex flex-1 flex-col overflow-hidden">
                    <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
                        <TextareaForm
                            name="description"
                            control={form.control}
                            label="Keterangan"
                            placeholder="Opsional — catatan singkat soal resep ini"
                            error={form.formState.errors.description}
                            maxLength={500}
                            disabled={!canWrite}
                        />

                        <div className="flex flex-col gap-2">
                            <div className="flex items-center justify-between">
                                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                    Bahan Baku ({fields.length})
                                </p>
                                <Can perm={PERMISSIONS.forecastRecipe.write}>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => append({ rm_slug: "", quantity: 0, use_size_calc: false })}
                                    >
                                        + Tambah Bahan Baku
                                    </Button>
                                </Can>
                            </div>

                            {fields.length === 0 ? (
                                <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                                    Belum ada bahan baku di resep ini.
                                </p>
                            ) : (
                                <div className="flex flex-col gap-2">
                                    <div className={cn(RECIPE_ITEM_GRID, "px-2 text-[9px] uppercase text-muted-foreground")}>
                                        <span>Bahan Baku</span>
                                        <span>Kuantitas</span>
                                        <span className="justify-self-center">Size-Calc</span>
                                        <span />
                                    </div>
                                    {fields.map((field, idx) => (
                                        <RecipeItemRow
                                            key={field.id}
                                            control={form.control}
                                            index={idx}
                                            onRemove={() => remove(idx)}
                                            excludeSlugs={selectedSlugs.filter((_, i) => i !== idx)}
                                            readOnly={!canWrite}
                                        />
                                    ))}
                                </div>
                            )}

                            {form.formState.errors.items?.root?.message && (
                                <p className="text-xs text-destructive">{form.formState.errors.items.root.message}</p>
                            )}
                        </div>
                    </div>

                    <SheetFooter className="flex-row justify-end gap-2 border-t border-border px-5 py-3">
                        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Can perm={PERMISSIONS.forecastRecipe.write}>
                            <Button
                                type="submit"
                                disabled={upsert.isPending}
                                className="bg-success text-success-foreground hover:bg-success/90"
                            >
                                {upsert.isPending ? "Menyimpan..." : "Simpan Resep"}
                            </Button>
                        </Can>
                    </SheetFooter>
                </Form>
            </SheetContent>
        </Sheet>
    );
}
