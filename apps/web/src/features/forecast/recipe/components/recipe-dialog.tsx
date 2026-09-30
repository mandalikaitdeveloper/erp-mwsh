import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FlaskConical, Loader2, Plus } from "lucide-react";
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
    const { data: recipe, isLoading, isError } = useRecipeDetail(open ? fgSlug : null);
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
        resetOptions: { keepDirtyValues: true },
    });
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
    const watchedItems = form.watch("items");
    const selectedSlugs = watchedItems.map((i) => i.rm_slug).filter(Boolean);
    const labelBySlug = new Map(
        (recipe?.items ?? []).map((i) => [i.rm_slug, i.rm_barcode ? `${i.rm_barcode} — ${i.rm_name}` : i.rm_name]),
    );
    // Backend answers 200 with `items: []` for an FG without a recipe, so `recipe` is defined once loaded.
    const isReady = recipe !== undefined;
    const itemsError = form.formState.errors.items?.root?.message ?? form.formState.errors.items?.message;

    const onSubmit = form.handleSubmit((body) => {
        upsert.mutate({ fgSlug, body }, {
            onSuccess: () => onOpenChange(false),
            onError: (err) => handleApiFormError(err, form.setError),
        });
    });

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl lg:max-w-4xl">
                <SheetHeader className="flex-row items-start gap-3 border-b border-border bg-card px-5 py-4 text-left">
                    <div className="rounded-md bg-primary/10 p-2.5 ring-1 ring-primary/20">
                        <FlaskConical className="size-5 text-primary" />
                    </div>
                    <div className="min-w-0 space-y-1">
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

                        <div className="flex flex-col gap-3">
                            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                    Bahan Baku ({fields.length})
                                </p>
                                <Can perm={PERMISSIONS.forecastRecipe.write}>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="w-full bg-card font-bold sm:w-auto"
                                        disabled={!isReady}
                                        onClick={() => append({ rm_slug: "", quantity: 0, use_size_calc: false })}
                                    >
                                        <Plus className="size-4" aria-hidden />
                                        Tambah Bahan Baku
                                    </Button>
                                </Can>
                            </div>

                            {isLoading ? (
                                <div className="flex items-center justify-center gap-2 rounded-md border border-dashed border-border bg-card p-6 text-xs text-muted-foreground">
                                    <Loader2 className="size-4 animate-spin" aria-hidden />
                                    Memuat resep...
                                </div>
                            ) : isError && !isReady ? (
                                <div className="rounded-md border border-dashed border-destructive/40 bg-destructive/5 p-6 text-center">
                                    <p className="text-sm font-bold text-destructive">Gagal memuat resep.</p>
                                </div>
                            ) : fields.length === 0 ? (
                                <div className="rounded-md border border-dashed border-border bg-card p-6 text-center">
                                    <p className="text-sm font-bold text-foreground">Belum ada bahan baku</p>
                                    <p className="mt-1 text-xs text-muted-foreground">Tambahkan RM, kuantitas, dan status size-calc untuk membentuk resep.</p>
                                </div>
                            ) : (
                                <div className="flex flex-col gap-2">
                                    <div className={cn(RECIPE_ITEM_GRID, "hidden px-2 text-[9px] font-black uppercase tracking-widest text-muted-foreground sm:grid")}>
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
                                            rmLabel={labelBySlug.get(watchedItems[idx]?.rm_slug ?? "")}
                                        />
                                    ))}
                                </div>
                            )}

                            {itemsError && (
                                <p className="text-xs text-destructive">{itemsError}</p>
                            )}
                        </div>
                    </div>

                    <SheetFooter className="gap-2 border-t border-border bg-card px-5 py-3 sm:flex-row sm:justify-end">
                        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Can perm={PERMISSIONS.forecastRecipe.write}>
                            <Button
                                type="submit"
                                disabled={upsert.isPending || !isReady}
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
