import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { handleApiFormError } from "@/lib/utils/error";
import { CHARGE_BILLED_BY_LABELS, CHARGE_TREATMENT_LABELS } from "../charge-category.labels";
import { ChargeCategoryFormSchema, toChargeCategoryRequest, type ChargeCategoryFormValues } from "../charge-category-form.schema";
import { useChargeCategory, useFormChargeCategory } from "../use.charge-category";

interface Props {
    id: number | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const EMPTY: ChargeCategoryFormValues = {
    name: "", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "", default_percent_value: "", is_active: true,
};
const TREATMENT_OPTIONS = Object.entries(CHARGE_TREATMENT_LABELS).map(([value, meta]) => ({ value, label: meta.label, description: meta.description }));
const BILLED_BY_OPTIONS = Object.entries(CHARGE_BILLED_BY_LABELS).map(([value, meta]) => ({ value, label: meta.label, description: meta.description }));
const DEFAULT_TYPE_OPTIONS = [
    { value: "", label: "Tanpa default" },
    { value: "PERCENT", label: "Persentase" },
    { value: "FIXED", label: "Nominal" },
];

export function ChargeCategoryFormDialog({ id, open, onOpenChange }: Props) {
    const isEdit = id !== null;
    const { chargeCategory } = useChargeCategory(undefined, id ?? undefined);
    const { create, update } = useFormChargeCategory();
    const form = useForm<ChargeCategoryFormValues>({ resolver: zodResolver(ChargeCategoryFormSchema), defaultValues: EMPTY });
    const defaultType = useWatch({ control: form.control, name: "default_charge_type" });
    const treatment = useWatch({ control: form.control, name: "treatment" });
    const locked = isEdit && chargeCategory?.is_system === true;
    const isDiscount = treatment === "DISCOUNT";

    useEffect(() => {
        if (!open) return;
        // While the edited row loads, show an empty form rather than the previously opened row.
        form.reset(isEdit && chargeCategory ? {
            name: chargeCategory.name, treatment: chargeCategory.treatment, billed_by: chargeCategory.billed_by,
            default_charge_type: chargeCategory.default_charge_type ?? "",
            default_percent_value: chargeCategory.default_percent_value === null ? "" : String(chargeCategory.default_percent_value),
            is_active: chargeCategory.is_active,
        } : EMPTY);
    }, [open, isEdit, chargeCategory, form]);

    const onSubmit = async (values: ChargeCategoryFormValues) => {
        const body = toChargeCategoryRequest(values);
        try {
            if (isEdit && id !== null) await update.mutateAsync({ id, body });
            else await create.mutateAsync(body);
            onOpenChange(false);
        } catch (error) {
            handleApiFormError(error, form.setError);
        }
    };
    const pending = create.isPending || update.isPending;
    const detailLoading = isEdit && chargeCategory === undefined;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Receipt className="size-5 text-primary" /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">{isEdit ? "Ubah Jenis Biaya" : "Tambah Jenis Biaya"}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">Perlakuan akuntansi menentukan scope total PO.</DialogDescription>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <InputForm name="name" control={form.control} label="Nama jenis biaya" placeholder="Bea Masuk" readOnly={locked} error={form.formState.errors.name} />
                    <SelectForm name="treatment" control={form.control} label="Perlakuan" options={TREATMENT_OPTIONS} disabled={locked} error={form.formState.errors.treatment}
                        onValueChange={(next) => { if (next === "DISCOUNT") form.setValue("billed_by", "SUPPLIER"); }} />
                    <SelectForm name="billed_by" control={form.control} label="Ditagih oleh" options={BILLED_BY_OPTIONS} disabled={locked || isDiscount} error={form.formState.errors.billed_by} />
                    {isDiscount && <p className="text-[11px] text-muted-foreground">Diskon selalu ditagih oleh Supplier (terkunci).</p>}
                    <div className="grid gap-4 sm:grid-cols-2">
                        <SelectForm name="default_charge_type" control={form.control} label="Default tipe" options={DEFAULT_TYPE_OPTIONS}
                            onValueChange={(type) => { if (type !== "PERCENT") form.setValue("default_percent_value", ""); }} />
                        {defaultType === "PERCENT" && (
                            <InputForm name="default_percent_value" control={form.control} label="Default persen (%)" inputMode="decimal" numberAsString
                                error={form.formState.errors.default_percent_value} />
                        )}
                    </div>
                    <CheckboxForm name="is_active" control={form.control} label="Aktif (bisa dipilih di PO)" />
                    {locked && <p className="text-[11px] text-muted-foreground">Jenis biaya sistem: nama, perlakuan, dan penagih terkunci.</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" variant="success" disabled={pending || detailLoading}>{detailLoading ? "Memuat..." : pending ? "Menyimpan..." : isEdit ? "Simpan" : "Tambah"}</Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
