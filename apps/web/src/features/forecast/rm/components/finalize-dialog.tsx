import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Lock } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { handleApiFormError } from "@/lib/utils/error";
import { useActionFinalizeForecastRm } from "../use.rm";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "@/features/forecast/components/period-label";

const finalizeForecastSchema = RequestForecastRmSchema.pick({ month: true, year: true }).required();
type FinalizeForecastForm = z.infer<typeof finalizeForecastSchema>;

type Props = { open: boolean; onOpenChange: (open: boolean) => void; defaultMonth: number; defaultYear: number; defaultHorizon?: number; defaultPoMonths?: number; };

export function FinalizeForecastRmDialog({ open, onOpenChange, defaultMonth, defaultYear, defaultHorizon = 4, defaultPoMonths = 3 }: Props) {
    const finalize = useActionFinalizeForecastRm();
    const form = useForm<z.input<typeof finalizeForecastSchema>, unknown, FinalizeForecastForm>({
        resolver: zodResolver(finalizeForecastSchema),
        defaultValues: { month: defaultMonth, year: defaultYear },
    });

    useEffect(() => {
        if (open) form.reset({ month: defaultMonth, year: defaultYear });
    }, [open, defaultMonth, defaultYear, form]);

    const onSubmit = form.handleSubmit((values) => {
        finalize.mutate({ ...values, horizon: defaultHorizon, po_months: defaultPoMonths }, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => handleApiFormError(error, form.setError),
        });
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-warning/10 rounded-md">
                        <Lock className="w-5 h-5 text-warning" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Finalize Periode Forecast RM
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            Simpan hasil RM beserta sumber dan konteks perhitungan.
                        </p>
                    </div>
                </DialogHeader>
                <Alert className="border-warning/25 bg-warning/10 text-warning">
                    <Lock className="h-4 w-4" />
                    <AlertDescription className="text-xs">
                        Arsip menyimpan seluruh scope RM, semua grup dan halaman, termasuk sumber FG_BOM tanpa record engine RM, untuk {defaultHorizon} bulan dan jendela PO {defaultPoMonths} bulan. Anchor ini dikunci; anchor bulan berikutnya tetap dapat diedit.
                    </AlertDescription>
                </Alert>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <SelectForm name="month" control={form.control} label="Bulan" options={MONTH_OPTIONS} error={form.formState.errors.month} required />
                        <SelectForm name="year" control={form.control} label="Tahun" options={YEAR_OPTIONS} error={form.formState.errors.year} canSearching required />
                    </div>
                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={finalize.isPending} variant="destructive" size="sm" className="w-1/2 font-bold">
                            {finalize.isPending ? "Memproses..." : "Finalize Periode"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
