import { useEffect } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { useWarehousePicker } from "@/features/master/warehouse/use.warehouse-picker";
import { useRMPicker } from "@/features/master/rm/use.rm-picker";
import { useFormRMTransfer } from "../use.rm-transfer";
import {
    RequestRMTransferSchema,
    RequestUpdateRMTransferSchema,
    type RequestRMTransferDTO,
    type RequestUpdateRMTransferDTO,
    type ResponseRMTransferDTO,
} from "../rm-transfer.schema";

// ── Create ────────────────────────────────────────────────────────────────
type CreateProps = {
    open: boolean;
    onClose: () => void;
};

export function CreateRMTransferDialog({ open, onClose }: CreateProps) {
    const { create } = useFormRMTransfer();
    const { options: rmWarehouses } = useWarehousePicker({ type: "RAW_MATERIAL", take: 500 });
    const { options: rmProducts } = useRMPicker({ take: 500 });

    const form = useForm<RequestRMTransferDTO>({
        resolver: zodResolver(RequestRMTransferSchema),
        defaultValues: { items: [{ rm_id: 0, qty_requested: 1 }] },
    });

    const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });

    useEffect(() => {
        if (!open) form.reset({ items: [{ rm_id: 0, qty_requested: 1 }] });
    }, [open, form]);

    const onSubmit = form.handleSubmit(async (data) => {
        try {
            await create.mutateAsync(data);
            onClose();
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    const whOptions = rmWarehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }));
    const rmOptions = rmProducts.map((p) => ({
        value: p.id,
        label: p.barcode ? `${p.barcode} — ${p.name}` : p.name,
    }));

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Buat Transfer RM</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <SelectForm
                            name="source_id"
                            label="Asal Gudang RM"
                            placeholder="Pilih gudang asal"
                            options={whOptions}
                            required
                        />
                        <SelectForm
                            name="dest_id"
                            label="Gudang RM Tujuan"
                            placeholder="Pilih gudang tujuan"
                            options={whOptions}
                            required
                        />
                    </div>

                    <TextareaForm name="notes" label="Catatan (Opsional)" placeholder="Catatan transfer..." rows={2} />

                    <div>
                        <div className="mb-2 flex items-center justify-between">
                            <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Item Transfer</span>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-6 gap-1 text-xs"
                                onClick={() => append({ rm_id: 0, qty_requested: 1 })}
                            >
                                <Plus className="h-3 w-3" />
                                Tambah
                            </Button>
                        </div>
                        <div className="space-y-2">
                            {fields.map((field, idx) => (
                                <div key={field.id} className="flex items-end gap-2">
                                    <div className="flex-1">
                                        <SelectForm
                                            name={`items.${idx}.rm_id`}
                                            label={idx === 0 ? "Bahan Baku (RM)" : undefined}
                                            placeholder="Pilih RM"
                                            options={rmOptions}
                                            required
                                            canSearching
                                        />
                                    </div>
                                    <div className="w-28">
                                        <InputForm
                                            name={`items.${idx}.qty_requested`}
                                            label={idx === 0 ? "Qty" : undefined}
                                            type="number"
                                            min={0.001}
                                            step={0.001}
                                            placeholder="0"
                                        />
                                    </div>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="mb-0.5 h-8 w-8 text-muted-foreground hover:text-red-600"
                                        onClick={() => fields.length > 1 && remove(idx)}
                                        disabled={fields.length === 1}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            ))}
                        </div>
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={create.isPending}>
                            {create.isPending ? "Menyimpan..." : "Buat Transfer"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// ── Edit (PENDING only) ───────────────────────────────────────────────────
type EditProps = {
    open: boolean;
    onClose: () => void;
    transfer: ResponseRMTransferDTO;
};

export function EditRMTransferDialog({ open, onClose, transfer }: EditProps) {
    const { update } = useFormRMTransfer();
    const { options: rmProducts } = useRMPicker({ take: 500 });

    const form = useForm<RequestUpdateRMTransferDTO>({
        resolver: zodResolver(RequestUpdateRMTransferSchema),
        defaultValues: {
            notes: transfer.notes ?? "",
            items: transfer.items.map((i) => ({ rm_id: i.rm_id, qty_requested: i.qty_requested })),
        },
    });

    const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
    const rmOptions = rmProducts.map((p) => ({
        value: p.id,
        label: p.barcode ? `${p.barcode} — ${p.name}` : p.name,
    }));

    const onSubmit = form.handleSubmit(async (data) => {
        try {
            await update.mutateAsync({ id: transfer.id, body: data });
            onClose();
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Edit Transfer — {transfer.doc_number}</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <TextareaForm name="notes" label="Catatan" placeholder="Catatan transfer..." rows={2} />
                    <div>
                        <div className="mb-2 flex items-center justify-between">
                            <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Item (replace semua)</span>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-6 gap-1 text-xs"
                                onClick={() => append({ rm_id: 0, qty_requested: 1 })}
                            >
                                <Plus className="h-3 w-3" />
                                Tambah
                            </Button>
                        </div>
                        <div className="space-y-2">
                            {fields.map((field, idx) => (
                                <div key={field.id} className="flex items-end gap-2">
                                    <div className="flex-1">
                                        <SelectForm
                                            name={`items.${idx}.rm_id`}
                                            label={idx === 0 ? "Bahan Baku (RM)" : undefined}
                                            placeholder="Pilih RM"
                                            options={rmOptions}
                                            required
                                            canSearching
                                        />
                                    </div>
                                    <div className="w-28">
                                        <InputForm
                                            name={`items.${idx}.qty_requested`}
                                            label={idx === 0 ? "Qty" : undefined}
                                            type="number"
                                            min={0.001}
                                            step={0.001}
                                            placeholder="0"
                                        />
                                    </div>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="mb-0.5 h-8 w-8 text-muted-foreground hover:text-red-600"
                                        onClick={() => fields.length > 1 && remove(idx)}
                                        disabled={fields.length === 1}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            ))}
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={update.isPending}>
                            {update.isPending ? "Menyimpan..." : "Simpan Perubahan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
