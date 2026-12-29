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

type Props = { responsive?: boolean; open: boolean; onOpenChange: (open: boolean) => void; defaultMonth: number; defaultYear: number };

export function FinalizeForecastRmDialog({ responsive, open, onOpenChange, defaultMonth, defaultYear }: Props) {
    const finalize = useActionFinalizeForecastRm();
    const form = useForm<z.input<typeof finalizeForecastSchema>, unknown, FinalizeForecastForm>({
        resolver: zodResolver(finalizeForecastSchema),
        defaultValues: { month: defaultMonth, year: defaultYear },
    });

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
                    <div className="p-2.5 bg-warning/10 rounded-md">
                        <Lock className="w-5 h-5 text-warning" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {responsive ? "Kunci Periode Forecast RM" : "Finalize Periode Forecast RM"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            Lock periode RM DRAFT/ADJUSTED yang sudah tersimpan.
                        </p>
                    </div>
                </DialogHeader>
                <Alert className="border-warning/25 bg-warning/10 text-warning">
                    <Lock className="h-4 w-4" />
                    <AlertDescription className="text-xs">
                        {responsive ? "Kunci data forecast RM yang sudah ada pada periode ini. Proyeksi kebutuhan FG melalui BOM tanpa data forecast RM tidak ikut terkunci. Gunakan Buka Kunci sebelum mengubah atau menjalankan ulang forecast." : "Finalisasi mengunci record periode RM yang sudah ada. Proyeksi kebutuhan FG melalui BOM tanpa record periode RM tidak ikut difinalisasi. Untuk mengubah atau menjalankan ulang record yang dikunci, gunakan Unfinalize dengan permission yang sesuai."}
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
                            {finalize.isPending ? "Memproses..." : responsive ? "Kunci Periode" : "Finalize Periode"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
