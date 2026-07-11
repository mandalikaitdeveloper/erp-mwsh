import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { handleApiFormError } from "@/lib/utils/error";
import { useWarehousePicker } from "@/features/master/warehouse/use.warehouse-picker";
import { masterAccountQueries } from "@/features/master/account/account.queries";
import { useFormWarehouseCount } from "../use.warehouse-count";
import { WAREHOUSE_COUNT_CONFIG } from "../warehouse-count.config";
import { RequestWarehouseCountSchema, type RequestWarehouseCountDTO, type WarehouseCountEntityTypeDTO } from "../warehouse-count.schema";

type Props = {
    entityType: WarehouseCountEntityTypeDTO;
    open: boolean;
    onClose: () => void;
};

export function WarehouseCountCreateDialog({ entityType, open, onClose }: Props) {
    const cfg = WAREHOUSE_COUNT_CONFIG[entityType];
    const { create } = useFormWarehouseCount(entityType);
    const { options: locations } = useWarehousePicker({ type: cfg.warehouseType, take: 500 });
    const { data: picsData } = useQuery(masterAccountQueries.pics());

    const form = useForm<RequestWarehouseCountDTO>({
        resolver: zodResolver(RequestWarehouseCountSchema),
        defaultValues: { entity_type: entityType, notes: "" },
    });

    useEffect(() => {
        if (!open) form.reset({ entity_type: entityType, notes: "" });
    }, [open, form, entityType]);

    const onSubmit = form.handleSubmit(async (data) => {
        try {
            await create.mutateAsync({ ...data, entity_type: entityType });
            onClose();
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    const locationOptions = locations.map((loc) => ({ value: loc.id, label: `${loc.code} — ${loc.name}` }));
    const picOptions = (picsData?.data ?? []).map((p) => ({
        value: p.id,
        label: [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email,
    }));

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">{cfg.pageTitle} Baru</DialogTitle>
                </DialogHeader>

                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <SelectForm
                        control={form.control}
                        name="location_id"
                        label="Lokasi"
                        placeholder={`Pilih lokasi ${cfg.entityNoun}...`}
                        options={locationOptions}
                    />

                    <SelectForm
                        control={form.control}
                        name="pic_account_id"
                        label="PIC"
                        placeholder="Pilih PIC..."
                        options={picOptions}
                    />

                    <DatePickerForm
                        control={form.control}
                        name="scheduled_for"
                        label="Jadwal Opname (opsional)"
                        placeholder="Pilih tanggal..."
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
                            {create.isPending ? "Menyimpan..." : "Buat Session"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
