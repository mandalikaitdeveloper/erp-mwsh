import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { useWarehousePicker } from "@/features/master/warehouse/use.warehouse-picker";
import { useFormAdjustment } from "../use.adjustment";
import { RequestAdjustmentSchema, type RequestAdjustmentDTO } from "../adjustment.schema";

type Props = {
    open: boolean;
    onClose: () => void;
};

export function AdjustmentCreateDialog({ open, onClose }: Props) {
    const navigate = useNavigate();
    const { create } = useFormAdjustment();
    const { options: locations } = useWarehousePicker({ type: "FINISH_GOODS", take: 500 });

    const form = useForm<RequestAdjustmentDTO>({
        resolver: zodResolver(RequestAdjustmentSchema),
        defaultValues: { reason: "", notes: "" },
    });

    useEffect(() => {
        if (!open) form.reset({ reason: "", notes: "" });
    }, [open, form]);

    const onSubmit = form.handleSubmit(async (data) => {
        try {
            const created = await create.mutateAsync({
                ...data,
                notes: data.notes?.trim() ? data.notes : undefined,
            });
            onClose();
            navigate({
                to: "/inventory/transaction/adjustment/fg",
                search: { id: created.id },
            });
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    const locationOptions = locations.map((loc) => ({
        value: loc.id,
        label: `${loc.code} — ${loc.name}`,
    }));

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">
                        Buat Adjustment FG
                    </DialogTitle>
                </DialogHeader>

                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <SelectForm
                        control={form.control}
                        name="location_id"
                        label="Lokasi (Gudang FG)"
                        placeholder="Pilih lokasi FG..."
                        options={locationOptions}
                    />

                    <InputForm
                        control={form.control}
                        name="reason"
                        label="Alasan"
                        placeholder="Alasan penyesuaian stok..."
                    />

                    <TextareaForm
                        control={form.control}
                        name="notes"
                        label="Catatan (opsional)"
                        placeholder="Keterangan tambahan..."
                        rows={3}
                    />

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            className="bg-primary text-primary-foreground"
                            disabled={create.isPending}
                        >
                            {create.isPending ? "Menyimpan..." : "Buat Sesi"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
