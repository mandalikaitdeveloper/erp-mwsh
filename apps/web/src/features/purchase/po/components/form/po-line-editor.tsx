import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const fieldId = (index: number, field: string) => `po-line-${index}-${field}`;

export function PoLineEditor({ index, onRemove }: { index: number; onRemove?: () => void }) {
    const { register, watch, setValue, formState } = useFormContext<PurchaseOrderFormValues>();
    const errors = formState.errors.items?.[index];
    const rm = watch(`items.${index}.rm_slug`);

    return (
        <div className="flex flex-col gap-3 rounded-md border border-border p-3">
            <div className="flex items-center justify-between gap-2">
                <Label className="text-sm font-semibold">Baris {index + 1}</Label>
                {onRemove && (
                    <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
                        Hapus
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                    <Label htmlFor={fieldId(index, "rm")}>RM</Label>
                    <Input id={fieldId(index, "rm")} {...register(`items.${index}.rm_slug`)} placeholder="rm-slug" />
                    {errors?.rm_slug && (
                        <p className="text-xs text-destructive">{errors.rm_slug.message}</p>
                    )}
                </div>
                <div>
                    <Label htmlFor={fieldId(index, "ordered")}>Qty Order</Label>
                    <Input
                        id={fieldId(index, "ordered")}
                        type="number"
                        step="0.01"
                        min="0.01"
                        {...register(`items.${index}.ordered_qty`, { valueAsNumber: true })}
                    />
                    {errors?.ordered_qty && (
                        <p className="text-xs text-destructive">{errors.ordered_qty.message}</p>
                    )}
                </div>
                <div>
                    <Label htmlFor={fieldId(index, "manual")}>Manual Qty</Label>
                    <Input
                        id={fieldId(index, "manual")}
                        type="number"
                        step="0.01"
                        min="0"
                        {...register(`items.${index}.manual_qty`, { valueAsNumber: true })}
                    />
                    {errors?.manual_qty && (
                        <p className="text-xs text-destructive">{errors.manual_qty.message}</p>
                    )}
                </div>
                <div>
                    <Label htmlFor={fieldId(index, "price")}>Harga Satuan</Label>
                    <Input
                        id={fieldId(index, "price")}
                        type="number"
                        step="0.01"
                        min="0.01"
                        {...register(`items.${index}.unit_price`, { valueAsNumber: true })}
                    />
                    {errors?.unit_price && (
                        <p className="text-xs text-destructive">{errors.unit_price.message}</p>
                    )}
                </div>
                <div className="col-span-2">
                    <Label htmlFor={fieldId(index, "reason")}>Alasan Override (wajib jika ada perubahan)</Label>
                    <Textarea
                        id={fieldId(index, "reason")}
                        {...register(`items.${index}.override_reason`)}
                        placeholder="Alasan perubahan supplier/harga/qty..."
                    />
                    {errors?.override_reason && (
                        <p className="text-xs text-destructive">{errors.override_reason.message}</p>
                    )}
                </div>
            </div>

            <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <label className="flex items-center gap-2">
                    <input
                        type="checkbox"
                        checked={watch(`items.${index}.supplier_overridden`) ?? false}
                        onChange={(e) => setValue(`items.${index}.supplier_overridden`, e.target.checked)}
                    />
                    Supplier diganti
                </label>
                <label className="flex items-center gap-2">
                    <input
                        type="checkbox"
                        checked={watch(`items.${index}.price_overridden`) ?? false}
                        onChange={(e) => setValue(`items.${index}.price_overridden`, e.target.checked)}
                    />
                    Harga diganti
                </label>
            </div>

            <p className="text-xs text-muted-foreground">RM saat ini: {rm || "-"}</p>
        </div>
    );
}