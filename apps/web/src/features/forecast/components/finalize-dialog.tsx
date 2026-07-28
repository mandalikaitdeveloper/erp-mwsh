import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Lock } from "lucide-react";
import type { z } from "zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { handleApiFormError } from "@/lib/utils/error";
import { useActionFinalizeForecast } from "../use.forecast";
import { FORECAST_MONTH_NAMES } from "./period-label";

const finalizeForecastSchema = RequestForecastSchema.pick({ month: true, year: true }).required();
type FinalizeForecastForm = z.infer<typeof finalizeForecastSchema>;
const MONTH_OPTIONS = FORECAST_MONTH_NAMES.map((label, index) => ({ label, value: index + 1 }));

type Props = { open: boolean; onOpenChange: (open: boolean) => void; defaultMonth: number; defaultYear: number };

export function FinalizeForecastDialog({ open, onOpenChange, defaultMonth, defaultYear }: Props) {
    const finalize = useActionFinalizeForecast();
    const form = useForm<z.input<typeof finalizeForecastSchema>, unknown, FinalizeForecastForm>({
        resolver: zodResolver(finalizeForecastSchema),
        defaultValues: { month: defaultMonth, year: defaultYear },
    });
    const yearOptions = Array.from({ length: 101 }, (_, index) => ({ label: String(2000 + index), value: 2000 + index }));

    useEffect(() => {
        if (open) form.reset({ month: defaultMonth, year: defaultYear });
    }, [open, defaultMonth, defaultYear, form]);

    const onSubmit = form.handleSubmit((values) => {
        finalize.mutate(values, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => handleApiFormError(error, form.setError),
        });
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-amber-50 rounded-md">
                        <Lock className="w-5 h-5 text-amber-600" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-slate-800">
                            Finalize Periode Forecast
                        </DialogTitle>
                        <p className="text-[11px] text-slate-500">
                            Lock semua forecast DRAFT/ADJUSTED — tidak bisa di-run ulang.
                        </p>
                    </div>
                </DialogHeader>
                <Alert className="border-amber-200 bg-amber-50 text-amber-800">
                    <Lock className="h-4 w-4" />
                    <AlertDescription className="text-xs">
                        Forecast yang sudah difinalisasi tidak dapat di-run ulang atau di-adjust sampai periode dihapus.
                    </AlertDescription>
                </Alert>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <SelectForm name="month" control={form.control} label="Bulan" options={MONTH_OPTIONS} error={form.formState.errors.month} required />
                        <SelectForm name="year" control={form.control} label="Tahun" options={yearOptions} error={form.formState.errors.year} canSearching required />
                    </div>
                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-slate-500" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={finalize.isPending} variant="destructive" size="sm" className="w-1/2 font-bold">
                            {finalize.isPending ? "Memproses..." : "Finalize Periode"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
