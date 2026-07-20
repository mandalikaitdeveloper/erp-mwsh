import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { RequestAdjustRMStockSchema, type RequestAdjustRMStockDTO } from "@erp/shared/inventory/rm/stock/stock.schema";
import { useFormRMStockAdjust, useRMStockLocationOptions, useRMStockPickerOptions } from "../use.stock";
import { handleApiFormError } from "@/lib/utils/error";
import { Loader2, Save, Package } from "lucide-react";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    rmBarcode?: string;
    rmSlug?: string;
};

function last7MonthOptions(): { value: string; label: string }[] {
    const now = new Date();
    const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        return { value, label: `${names[d.getMonth()]} ${d.getFullYear()}` };
    });
}

export function RMStockAdjustDialog({ open, onOpenChange, rmBarcode, rmSlug }: Props) {
    const { mutateAsync, isPending } = useFormRMStockAdjust();
    const form = useForm<RequestAdjustRMStockDTO>({
        resolver: zodResolver(RequestAdjustRMStockSchema),
        defaultValues: { rm_slug: rmSlug ?? "", location_slug: "", period_month: last7MonthOptions()[0]!.value, mode: "IN", qty: 0, reason: "" },
    });

    useEffect(() => {
        if (rmSlug) form.setValue("rm_slug", rmSlug);
    }, [rmSlug, form]);

    useEffect(() => {
        if (!open) form.reset();
    }, [open, form]);

    const { options: rmOptions, isLoading: rmOptionsLoading } = useRMStockPickerOptions();
    const { options: locationOptions, isLoading: locationsLoading } = useRMStockLocationOptions();

    const onSubmit = async (body: RequestAdjustRMStockDTO) => {
        try {
            await mutateAsync(body);
            onOpenChange(false);
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-slate-800">Adjust Stok RM</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
                    <div className="space-y-4">
                        {(rmBarcode ?? rmSlug) && (
                            <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-md border border-slate-200">
                                <Package className="h-4 w-4 text-slate-400 shrink-0" />
                                <span className="text-sm font-medium text-slate-700 truncate">{rmBarcode ?? rmSlug}</span>
                            </div>
                        )}
                        <SelectForm control={form.control} name="rm_slug" label="RM" placeholder="Pilih RM"
                            isLoading={rmOptionsLoading}
                            canSearching
                            options={rmOptions}
                        />
                        <SelectForm control={form.control} name="location_slug" label="Lokasi" placeholder="Pilih gudang"
                            isLoading={locationsLoading}
                            canSearching
                            options={locationOptions}
                        />
                        <SelectForm control={form.control} name="period_month" label="Bulan" placeholder="Bulan berjalan"
                            options={last7MonthOptions()}
                        />
                        {form.watch("period_month") && form.watch("period_month") !== last7MonthOptions()[0]!.value && (
                            <div className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2">
                                Koreksi bulan lalu tidak otomatis memperbarui bulan-bulan sesudahnya — cek manual jika perlu.
                            </div>
                        )}
                        <SelectForm control={form.control} name="mode" label="Mode" placeholder="Pilih mode"
                            options={[
                                { value: "IN", label: "IN (Masuk)" },
                                { value: "OUT", label: "OUT (Keluar)" },
                            ]}
                        />
                        <InputForm control={form.control} name="qty" label="Qty" type="number" required />
                        <InputForm control={form.control} name="reason" label="Alasan" placeholder="Wajib diisi" required />
                    </div>
                    <div className="flex gap-2 pt-4 justify-end border-t mt-4">
                        <Button variant="ghost" size="sm" type="button" onClick={() => onOpenChange(false)} className="w-1/4">
                            Batal
                        </Button>
                        <Button size="sm" type="submit" disabled={isPending} className="w-1/2 font-bold">
                            {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Simpan
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
