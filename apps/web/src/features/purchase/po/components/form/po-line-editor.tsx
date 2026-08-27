import { useState, useEffect } from "react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { EditRMDialog } from "@/features/inventory/rm/components/rm-form-dialog";
import { EditRMBody } from "@/features/inventory/rm/components/form/edit";
import { useInventoryRMQuery } from "@/features/inventory/rm/use.rm";
import { useDebounce } from "@/shared/hooks";
import type { PurchaseOrderFormValues } from "./po.form.schema";

export function PoLineEditor({
    index,
    onRemove,
    selectedRmSlugs,
    currency,
    exchangeRate,
}: {
    index: number;
    onRemove?: () => void;
    selectedRmSlugs: string[];
    currency: string;
    exchangeRate?: number;
}) {
    const { control, watch, formState } = useFormContext<PurchaseOrderFormValues>();
    const errors = formState.errors.items?.[index];
    const rm = watch(`items.${index}.rm_slug`);
    const orderedQty = watch(`items.${index}.ordered_qty`);
    const unitPrice = watch(`items.${index}.unit_price`);
    const [search, setSearch] = useState("");
    const [rmEditOpen, setRmEditOpen] = useState(false);
    const debouncedSearch = useDebounce(search, 300);
    const { data: rms, isLoading, isError, refetch } = useInventoryRMQuery({ take: 50, search: debouncedSearch || undefined });
    const [selectedRmOption, setSelectedRmOption] = useState<(typeof rms)[number] | undefined>();
    const selectedRm = rms.find((item) => item.slug === rm) ?? selectedRmOption;
    useEffect(() => {
        const selected = rms.find((item) => item.slug === rm);
        if (selected) setSelectedRmOption(selected);
    }, [rm, rms]);
    const calculatedSubtotal = typeof orderedQty === "number" && typeof unitPrice === "number" && Number.isFinite(orderedQty) && Number.isFinite(unitPrice)
        ? orderedQty * unitPrice
        : 0;
    const subtotal = Number.isFinite(calculatedSubtotal) ? calculatedSubtotal : 0;
    const subtotalDisplay = new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency,
        maximumFractionDigits: 2,
    }).format(subtotal);
    const rmMasterOptions = rms
        .filter((item) => item.slug === rm || !selectedRmSlugs.includes(item.slug))
        .map((item) => ({
            value: item.slug,
            label: [item.barcode, item.name].filter(Boolean).join(" - "),
        }));
    const rmOptions = selectedRm && !rmMasterOptions.some((option) => option.value === selectedRm.slug)
        ? [{ value: selectedRm.slug, label: [selectedRm.barcode, selectedRm.name].filter(Boolean).join(" - ") }, ...rmMasterOptions]
        : rmMasterOptions;
    const subtotalIdrDisplay = exchangeRate && Number.isFinite(exchangeRate)
        ? new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 2 }).format(subtotal * exchangeRate)
        : null;

    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-foreground">Baris {index + 1}</p>
                {onRemove && (
                    <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label={`Hapus baris ${index + 1}`}>
                        Hapus
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="col-span-2">
                    <EnhancedCreatableCombobox
                        name={`items.${index}.rm_slug`}
                        label={`RM baris ${index + 1}`}
                        placeholder="Pilih RM dari master data"
                        options={rmOptions}
                        isLoading={isLoading}
                        isError={isError}
                        refetch={refetch}
                        onSearchChange={setSearch}
                        allowCreate={false}
                        required
                    />
                    {rm && selectedRm && (
                        <>
                            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setRmEditOpen(true)}>
                                Update RM ↔ Supplier baris {index + 1}
                            </Button>
                            <EditRMDialog open={rmEditOpen} onOpenChange={setRmEditOpen}>
                                <EditRMBody slug={selectedRm.slug} onSuccess={() => setRmEditOpen(false)} onCancel={() => setRmEditOpen(false)} />
                            </EditRMDialog>
                        </>
                    )}
                    {errors?.rm_slug && (
                        <p className="text-xs text-destructive">{errors.rm_slug.message}</p>
                    )}
                </div>
                <InputForm
                    name={`items.${index}.ordered_qty`}
                    control={control}
                    label="Qty Order"
                    type="number"
                    step="any"
                    min="0.01"
                    blankNumberValue={null}
                    suffix={selectedRm?.unit}
                    error={errors?.ordered_qty}
                />
                <InputForm
                    name={`items.${index}.unit_price`}
                    control={control}
                    label="Harga Satuan"
                    type="number"
                    step="any"
                    min="0"
                    blankNumberValue={null}
                    error={errors?.unit_price}
                />
                <div className="col-span-2">
                    <TextareaForm
                        name={`items.${index}.override_reason`}
                        control={control}
                        label="Alasan Override"
                        placeholder="Alasan perubahan supplier/harga/qty..."
                        error={errors?.override_reason}
                        maxLength={500}
                    />
                </div>
            </div>

            <p className="text-right text-xs font-mono text-muted-foreground">Subtotal: {subtotalDisplay}{subtotalIdrDisplay && <span className="ml-2">≈ {subtotalIdrDisplay}</span>}</p>
        </div>
    );
}
