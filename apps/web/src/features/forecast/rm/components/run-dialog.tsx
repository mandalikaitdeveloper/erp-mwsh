// apps/web/src/features/forecast/rm/components/run-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Play } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { FORECAST_MODEL } from "@erp/shared/enums";
import { useActionRunForecastRm, useForecastRmRunStatus } from "../use.rm";
import { getCurrentPeriod } from "../rm.queries";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "@/features/forecast/components/period-label";

const runForecastSchema = RequestForecastRmSchema
    .pick({ rm_slug: true, start_month: true, start_year: true, horizon: true, model_used: true })
    .required({ start_month: true, start_year: true });
type RunForecastForm = z.infer<typeof runForecastSchema>;
const HORIZON_OPTIONS = Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1} Bulan`, value: index + 1 }));
const MODEL_OPTIONS = FORECAST_MODEL.map((model) => ({ label: model.replace(/_/g, " "), value: model }));

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    rm_slug?: string;
    rm_name?: string;
};

export function RunForecastRmDialog({ open, onOpenChange, rm_slug, rm_name }: Props) {
    const runForecast = useActionRunForecastRm();
    const runStatus = useForecastRmRunStatus(runForecast.jobId);
    const defaults = (): RunForecastForm => {
        const currentPeriod = getCurrentPeriod();
        return {
            start_month: currentPeriod.month,
            start_year: currentPeriod.year,
            horizon: 12,
            model_used: "AUTO",
            rm_slug,
        };
    };
    const form = useForm<z.input<typeof runForecastSchema>, unknown, RunForecastForm>({
        resolver: zodResolver(runForecastSchema),
        defaultValues: defaults(),
    });

    // Re-seed the form (including rm_slug) every time the dialog opens — the
    // same instance is reused for both the toolbar's global run (no rm_slug)
    // and a per-row run (rm_slug set), so stale values from a previous open
    // must not leak across uses. rm_name is display-only, not a dependency.
    useEffect(() => {
        if (open) form.reset(defaults());
    }, [open, rm_slug, form]);

    useEffect(() => {
        if (runStatus.data?.state === "completed" || runStatus.data?.state === "failed") {
            onOpenChange(false);
            runForecast.clearJob();
        }
    }, [runStatus.data?.state, onOpenChange, runForecast.clearJob]);

    const onSubmit = form.handleSubmit((values) => {
        runForecast.mutate(values, {
            onSuccess: () => onOpenChange(false),
            onError: (err) => handleApiFormError(err, form.setError),
        });
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Play className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {rm_slug ? `Run Forecast RM — ${rm_name}` : "Run Forecast RM"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            {rm_slug ? "Jalankan forecasting engine untuk RM ini." : "Jalankan forecasting engine untuk semua RM eligible."}
                        </p>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="flex flex-col gap-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <SelectForm name="start_month" control={form.control} label="Bulan Mulai" options={MONTH_OPTIONS} error={form.formState.errors.start_month} required />
                        <SelectForm name="start_year" control={form.control} label="Tahun Mulai" options={YEAR_OPTIONS} error={form.formState.errors.start_year} canSearching required />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <SelectForm name="horizon" control={form.control} label="Horizon" options={HORIZON_OPTIONS} error={form.formState.errors.horizon} />
                        <SelectForm name="model_used" control={form.control} label="Model" options={MODEL_OPTIONS} error={form.formState.errors.model_used} />
                    </div>
                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={runForecast.isPending || runStatus.isFetching} className="w-1/2 font-bold">
                            {runForecast.isPending ? "Memproses di background..." : "Run Forecast RM"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
