import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FlaskConical } from "lucide-react";
import {
    Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { handleApiFormError } from "@/lib/utils/error";
import { RequestFGRecipeSchema, type RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { useRecipe, useFormRecipe } from "../use.recipe";
import { RecipeItemRow } from "./recipe-item-row";

interface Props {
    fgSlug: string;
    fgName: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function RecipeDialog({ fgSlug, fgName, open, onOpenChange }: Props) {
    const { recipe } = useRecipe(undefined, open ? fgSlug : undefined);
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
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <FlaskConical className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Resep — {fgName}</DialogTitle>
                        <p className="text-[11px] text-muted-foreground">Kelola bahan baku (BOM) untuk produk ini</p>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="flex flex-col gap-4">
                        <div className="flex flex-col gap-2">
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
                        {form.formState.errors.items?.root?.message && (
                            <p className="text-xs text-destructive">{form.formState.errors.items.root.message}</p>
                        )}
                        <Can perm={PERMISSIONS.forecastRecipe.write}>
                            <Button
                                type="submit"
                                disabled={upsert.isPending}
                                className="bg-success text-success-foreground hover:bg-success/90"
                            >
                                Simpan Resep
                            </Button>
                        </Can>
                    </Form>
            </DialogContent>
        </Dialog>
    );
}
