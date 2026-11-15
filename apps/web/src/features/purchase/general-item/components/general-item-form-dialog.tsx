import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { GENERAL_ITEM_STATUS, type ResponseGeneralItemDTO } from "@erp/shared/purchase/general-item/general-item.schema";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { apiErrorCode } from "@/lib/api";
import { handleApiFormError, itemErrorMessage } from "@/lib/utils/error";
import {
    EMPTY_GENERAL_ITEM_FORM,
    GeneralItemFormSchema,
    toGeneralItemFormValues,
    toGeneralItemRequest,
    type GeneralItemFormValues,
} from "../general-item-form.schema";
import { GENERAL_ITEM_STATUS_LABEL } from "../general-item.labels";
import { useFormGeneralItem } from "../use.general-item";

const STATUS_OPTIONS = GENERAL_ITEM_STATUS.map((value) => ({ value, label: GENERAL_ITEM_STATUS_LABEL[value] }));

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The item to edit. `null` opens the create form. */
    item: ResponseGeneralItemDTO | null;
    onCloseAutoFocus?: (event: Event) => void;
}

// Create and edit share one form: 5 fields in one group, so a dialog (DS-F04). Radix unmounts the body on close,
// so each open starts from fresh defaults. The dialog closes only after a successful save.
function GeneralItemFormBody({ item, onOpenChange }: Pick<Props, "item" | "onOpenChange">) {
    const { create, update } = useFormGeneralItem();
    const form = useForm<GeneralItemFormValues>({
        resolver: zodResolver(GeneralItemFormSchema),
        defaultValues: item ? toGeneralItemFormValues(item) : EMPTY_GENERAL_ITEM_FORM,
    });
    const pending = create.isPending || update.isPending;

    const onSubmit: SubmitHandler<GeneralItemFormValues> = async (values) => {
        const body = toGeneralItemRequest(values);
        try {
            if (item) await update.mutateAsync({ slug: item.slug, body });
            else await create.mutateAsync(body);
            onOpenChange(false);
        } catch (error) {
            if (apiErrorCode(error) === ITEM_ERROR_CODE.ITEM_SKU_TAKEN) {
                // ui.md "Forms": a taken SKU (409) shows at the sku field.
                form.setError("sku", { type: "server", message: itemErrorMessage(error) ?? "SKU sudah dipakai barang lain." });
            } else if (!handleApiFormError(error, form.setError)) {
                form.setError("root", { type: "server", message: itemErrorMessage(error) ?? (error instanceof Error ? error.message : "Gagal menyimpan barang umum") });
            }
        }
    };

    const rootError = form.formState.errors.root?.message;

    return (
        <Form methods={form} noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
            <p className="text-xs text-muted-foreground">Kolom bertanda <span className="font-semibold text-destructive">*</span> wajib diisi.</p>
            <InputForm control={form.control} name="sku" label="SKU" required error={form.formState.errors.sku} />
            <InputForm control={form.control} name="name" label="Nama" required error={form.formState.errors.name} />
            <InputForm control={form.control} name="unit" label="Satuan" required placeholder="Contoh: PCS, RIM" error={form.formState.errors.unit} />
            <InputForm control={form.control} name="category" label="Kategori" placeholder="Contoh: ATK" error={form.formState.errors.category} />
            <SelectForm control={form.control} name="status" label="Status" options={STATUS_OPTIONS} error={form.formState.errors.status} />
            {rootError && <p role="alert" className="text-xs text-destructive">{rootError}</p>}
            <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                <Button type="submit" disabled={pending}>
                    {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
                    {pending ? "Menyimpan..." : "Simpan"}
                </Button>
            </DialogFooter>
        </Form>
    );
}

export function GeneralItemFormDialog({ open, onOpenChange, item, onCloseAutoFocus }: Props) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
                <DialogHeader>
                    <DialogTitle>{item ? `Ubah Barang Umum — ${item.sku}` : "Tambah Barang Umum"}</DialogTitle>
                    <DialogDescription>Barang umum tidak melewati QC dan tidak masuk stok gudang.</DialogDescription>
                </DialogHeader>
                <GeneralItemFormBody key={item?.slug ?? "new"} item={item} onOpenChange={onOpenChange} />
            </DialogContent>
        </Dialog>
    );
}
