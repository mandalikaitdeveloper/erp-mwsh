import { useEffect } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, queryOptions } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { useWarehousePicker } from "@/features/master/warehouse/use.warehouse-picker";
import { useFGPicker } from "@/features/master/fg/use.fg-picker";
import { useFormFGTransfer } from "../use.fg-transfer";
import {
    RequestFGTransferSchema,
    RequestUpdateFGTransferSchema,
    type RequestFGTransferDTO,
    type RequestUpdateFGTransferDTO,
    type ResponseFGTransferDTO,
    type TransferDestKind,
} from "../fg-transfer.schema";

type MasterLocation = { id: number; code: string; name: string };

function useOutlets() {
    return useQuery(queryOptions({
        queryKey: ["master.outlet.all"],
        queryFn: () => apiFetch<{ data: MasterLocation[]; len: number }>("/master/outlet", {
            searchParams: { take: 500 },
        }),
        staleTime: 5 * 60 * 1000,
        select: (r) => r.data,
    }));
}

// ── Create ────────────────────────────────────────────────────────────────
type CreateProps = {
    open: boolean;
    onClose: () => void;
    fixedDestKind?: TransferDestKind;
};

export function CreateFGTransferDialog({ open, onClose, fixedDestKind }: CreateProps) {
    const { create } = useFormFGTransfer();
    const { options: fgWarehouses } = useWarehousePicker({ type: "FINISH_GOODS", take: 500 });
    const { data: outlets = [] } = useOutlets();
    const { options: fgProducts } = useFGPicker({ take: 500 });

    const form = useForm<RequestFGTransferDTO>({
        resolver: zodResolver(RequestFGTransferSchema),
        defaultValues: {
            dest_kind: fixedDestKind ?? "WAREHOUSE",
            items: [{ fg_id: 0, qty_requested: 1 }],
        },
    });

    const destKind = form.watch("dest_kind");
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });

    useEffect(() => {
        if (!open) {
            form.reset({ dest_kind: fixedDestKind ?? "WAREHOUSE", items: [{ fg_id: 0, qty_requested: 1 }] });
        }
    }, [open, fixedDestKind, form]);

    const onSubmit = form.handleSubmit(async (data) => {
        try {
            await create.mutateAsync(data);
            onClose();
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    const destOptions = (destKind === "OUTLET" ? outlets : fgWarehouses).map((loc) => ({
        value: loc.id,
        label: `${loc.code} — ${loc.name}`,
    }));
    const fgOptions = fgProducts.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }));
    const whOptions = fgWarehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }));

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Buat Transfer FG</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <SelectForm
                            name="source_id"
                            label="Asal Gudang"
                            placeholder="Pilih gudang asal"
                            options={whOptions}
                            required
                        />
                        {!fixedDestKind && (
                            <SelectForm
                                name="dest_kind"
                                label="Tipe Tujuan"
                                placeholder="Pilih tipe"
                                options={[
                                    { value: "WAREHOUSE", label: "Gudang FG" },
                                    { value: "OUTLET", label: "Outlet" },
                                ]}
                                required
                                onValueChange={() => form.setValue("dest_id", 0 as unknown as number)}
                            />
                        )}
                        <SelectForm
                            name="dest_id"
                            label={destKind === "OUTLET" ? "Outlet Tujuan" : "Gudang Tujuan"}
                            placeholder={destKind === "OUTLET" ? "Pilih outlet" : "Pilih gudang tujuan"}
                            options={destOptions}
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
                                onClick={() => append({ fg_id: 0, qty_requested: 1 })}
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
                                            name={`items.${idx}.fg_id`}
                                            label={idx === 0 ? "Produk FG" : undefined}
                                            placeholder="Pilih produk"
                                            options={fgOptions}
                                            required
                                            canSearching
                                        />
                                    </div>
                                    <div className="w-28">
                                        <InputForm
                                            name={`items.${idx}.qty_requested`}
                                            label={idx === 0 ? "Qty" : undefined}
                                            type="number"
                                            min={1}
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
    transfer: ResponseFGTransferDTO;
};

export function EditFGTransferDialog({ open, onClose, transfer }: EditProps) {
    const { update } = useFormFGTransfer();
    const { options: fgProducts } = useFGPicker({ take: 500 });

    const form = useForm<RequestUpdateFGTransferDTO>({
        resolver: zodResolver(RequestUpdateFGTransferSchema),
        defaultValues: {
            notes: transfer.notes ?? "",
            items: transfer.items.map((i) => ({ fg_id: i.fg_id, qty_requested: i.qty_requested })),
        },
    });

    const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
    const fgOptions = fgProducts.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }));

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
                                onClick={() => append({ fg_id: 0, qty_requested: 1 })}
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
                                            name={`items.${idx}.fg_id`}
                                            label={idx === 0 ? "Produk FG" : undefined}
                                            placeholder="Pilih produk"
                                            options={fgOptions}
                                            required
                                            canSearching
                                        />
                                    </div>
                                    <div className="w-28">
                                        <InputForm
                                            name={`items.${idx}.qty_requested`}
                                            label={idx === 0 ? "Qty" : undefined}
                                            type="number"
                                            min={1}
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
