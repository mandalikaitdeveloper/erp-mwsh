import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form as BaseForm } from "@/components/ui/form/main";

// reason: Form spreads ...rest to native <form> but FormProps omits standard form attributes
const Form = BaseForm as React.ComponentType<
    React.ComponentProps<typeof BaseForm> & { noValidate?: boolean }
>;

import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { RequestAdjustFGStockSchema, type RequestAdjustFGStockDTO } from "@erp/shared/inventory/fg/stock/stock.schema";
import { useFormFGStockAdjust, useFGStockLocationOptions } from "../use.stock";
import { handleApiFormError } from "@/lib/utils/error";
import { Loader2, Save, Package } from "lucide-react";
import { last7MonthOptions } from "@/shared/period-month-options";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fgName?: string;
    fgSlug?: string;
};

export function FGStockAdjustDialog({ open, onOpenChange, fgName, fgSlug }: Props) {
    const { mutateAsync, isPending, idempotencyKey } = useFormFGStockAdjust(open);
    const [serverError, setServerError] = useState<string | null>(null);
    const form = useForm<RequestAdjustFGStockDTO>({
        resolver: zodResolver(RequestAdjustFGStockSchema),
        defaultValues: {
            fg_slug: fgSlug ?? "",
            location_slug: "",
            period_month: last7MonthOptions()[0]!.value,
            mode: "IN",
            qty: 0,
            reason: "",
            idempotency_key: idempotencyKey,
        },
    });

    useEffect(() => {
        if (fgSlug) form.setValue("fg_slug", fgSlug);
    }, [fgSlug, form]);

    useEffect(() => {
        if (!open) {
            form.reset();
            setServerError(null);
        } else if (idempotencyKey) {
            form.setValue("idempotency_key", idempotencyKey);
        }
    }, [open, idempotencyKey, form]);

    const { options: locationOptions, isLoading: locationsLoading } = useFGStockLocationOptions();

    const onSubmit = async (body: RequestAdjustFGStockDTO) => {
        setServerError(null);
        try {
            await mutateAsync(body);
            onOpenChange(false);
        } catch (err) {
            const handled = handleApiFormError(err, form.setError);
            if (!handled && err instanceof Error) setServerError(err.message);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">Adjust Stok FG</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} noValidate>
                    <div className="space-y-4">
                        <div className="flex items-center gap-2 p-3 bg-muted rounded-md border border-border">
                            <Package className="h-4 w-4 text-muted-foreground shrink-0" />
                            <span className="text-sm font-medium text-foreground truncate">{fgName ?? fgSlug ?? "—"}</span>
                        </div>
                        <SelectForm control={form.control} name="location_slug" label="Lokasi" placeholder="Pilih lokasi"
                            isLoading={locationsLoading}
                            canSearching
                            options={locationOptions}
                        />
                        <SelectForm control={form.control} name="period_month" label="Bulan" placeholder="Bulan berjalan"
                            options={last7MonthOptions()}
                        />
                        {form.watch("period_month") && form.watch("period_month") !== last7MonthOptions()[0]!.value && (
                            <div className="text-xs font-medium text-warning bg-warning/10 border border-warning/25 rounded-md p-2">
                                Koreksi bulan lalu ikut memperbarui saldo GOOD bulan-bulan sesudahnya.
                            </div>
                        )}
                        <SelectForm control={form.control} name="mode" label="Mode" placeholder="Pilih mode"
                            options={[
                                { value: "IN", label: "IN (Masuk)" },
                                { value: "OUT", label: "OUT (Keluar)" },
                            ]}
                        />
                        <InputForm control={form.control} name="qty" label="Qty" type="number" step="1" required />
                        <InputForm control={form.control} name="reason" label="Alasan" placeholder="Wajib diisi" required />
                        <div className="text-xs font-medium text-muted-foreground bg-muted/60 border border-border rounded-md p-2.5">
                            Penyesuaian stok selalu mengubah saldo kondisi GOOD.
                        </div>
                        {serverError && (
                            <div className="p-2.5 rounded-md border border-destructive/25 bg-destructive/10 text-xs font-medium text-destructive">
                                {serverError}
                            </div>
                        )}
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
