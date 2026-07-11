import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ARInvoice } from "../_types";

type Props = {
    open: boolean;
    onClose: () => void;
    onSave: (data: Omit<ARInvoice, "id" | "status" | "created_at" | "ref_no" | "paid_amount">) => void;
};

type Form = { pelanggan: string; tgl_invoice: string; jatuh_tempo: string; total_amount: string; notes: string };

const LABEL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INPUT = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

export function ARFormDialog({ open, onClose, onSave }: Props) {
    const { register, handleSubmit, reset, formState: { errors } } = useForm<Form>({
        defaultValues: { pelanggan: "", tgl_invoice: "", jatuh_tempo: "", total_amount: "", notes: "" },
    });

    useEffect(() => { if (!open) reset(); }, [open, reset]);

    const onSubmit = handleSubmit((data) => {
        onSave({ pelanggan: data.pelanggan, tgl_invoice: data.tgl_invoice, jatuh_tempo: data.jatuh_tempo, total_amount: parseFloat(data.total_amount) || 0, notes: data.notes });
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Input Invoice AR</DialogTitle>
                </DialogHeader>
                <form onSubmit={onSubmit} className="space-y-4">
                    <div>
                        <label className={LABEL}>Pelanggan <span className="text-red-500">*</span></label>
                        <Input {...register("pelanggan", { required: "Wajib diisi" })} className={cn(INPUT, errors.pelanggan && "border-red-500")} placeholder="Nama pelanggan..." />
                        {errors.pelanggan && <p className="text-red-500 text-xs mt-1">{errors.pelanggan.message}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LABEL}>Tgl Invoice <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("tgl_invoice", { required: "Wajib diisi" })} className={cn(INPUT, errors.tgl_invoice && "border-red-500")} />
                            {errors.tgl_invoice && <p className="text-red-500 text-xs mt-1">{errors.tgl_invoice.message}</p>}
                        </div>
                        <div>
                            <label className={LABEL}>Jatuh Tempo <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("jatuh_tempo", { required: "Wajib diisi" })} className={cn(INPUT, errors.jatuh_tempo && "border-red-500")} />
                            {errors.jatuh_tempo && <p className="text-red-500 text-xs mt-1">{errors.jatuh_tempo.message}</p>}
                        </div>
                    </div>
                    <div>
                        <label className={LABEL}>Total Invoice (Rp) <span className="text-red-500">*</span></label>
                        <Input type="number" min="0" step="1" {...register("total_amount", { required: "Wajib diisi", min: { value: 1, message: "Harus > 0" } })} className={cn(INPUT, "text-right", errors.total_amount && "border-red-500")} placeholder="0" />
                        {errors.total_amount && <p className="text-red-500 text-xs mt-1">{errors.total_amount.message}</p>}
                    </div>
                    <div>
                        <label className={LABEL}>Catatan</label>
                        <Textarea {...register("notes")} rows={2} className="border-border shadow-none text-sm focus-visible:ring-1 focus-visible:ring-primary/40 resize-none" placeholder="Keterangan..." />
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Simpan Invoice</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
