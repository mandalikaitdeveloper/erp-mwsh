// apps/web/src/features/forecast/components/run-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import type { z } from "zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { FORECAST_MODEL } from "@erp/shared/enums";
import { useActionRunForecast, useForecastRunStatus } from "../use.forecast";
import { getCurrentPeriod } from "../forecast.queries";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "./period-label";

const runForecastSchema = RequestForecastSchema
    .pick({ fg_slug: true, start_month: true, start_year: true, horizon: true, model_used: true })
    .required({ start_month: true, start_year: true });
type RunForecastForm = z.infer<typeof runForecastSchema>;
const HORIZON_OPTIONS = Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1} Bulan`, value: index + 1 }));
const MODEL_OPTIONS = FORECAST_MODEL.map((model) => ({ label: model.replace(/_/g, " "), value: model }));

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fg_slug?: string;
    fg_name?: string;
};

export function RunForecastDialog({ open, onOpenChange, fg_slug, fg_name }: Props) {
    const runForecast = useActionRunForecast();
    const runStatus = useForecastRunStatus(runForecast.jobId);
    const state = runStatus.data?.state;
    const isRunning = runForecast.jobId != null && state !== "completed" && state !== "failed";
    const isCompleted = state === "completed";
    const isFailed = state === "failed";

    const defaults = (): RunForecastForm => {
        const currentPeriod = getCurrentPeriod();
        return {
            start_month: currentPeriod.month,
            start_year: currentPeriod.year,
            horizon: 12,
            model_used: "AUTO",
            fg_slug,
        };
    };
    const form = useForm<z.input<typeof runForecastSchema>, unknown, RunForecastForm>({
        resolver: zodResolver(runForecastSchema),
        defaultValues: defaults(),
    });

    // Re-seed the form (including fg_slug) every time the dialog opens — the
    // same instance is reused for both the toolbar's global run (no fg_slug)
    // and a per-row run (fg_slug set), so stale values from a previous open
    // must not leak across uses. fg_name is display-only, not a dependency.
    useEffect(() => {
        if (open) form.reset(defaults());
    }, [open, fg_slug, form]);

    const clearJob = runForecast.clearJob;
    useEffect(() => {
        if (!isCompleted) return;
        const timer = setTimeout(() => {
            onOpenChange(false);
            clearJob();
        }, 1000);
        return () => clearTimeout(timer);
    }, [isCompleted, onOpenChange, clearJob]);

    const onSubmit = form.handleSubmit((values) => {
        runForecast.mutate(values, {
            onError: (err) => handleApiFormError(err, form.setError),
        });
    });

    const handleOpenChange = (next: boolean) => {
        if (!next && isRunning) return;
        onOpenChange(next);
    };

    const handleClose = () => {
        onOpenChange(false);
        clearJob();
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-w-md" showCloseButton={!isRunning}>
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Play className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {fg_slug ? `Run Forecast — ${fg_name}` : "Run Forecast"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            {fg_slug ? "Jalankan forecasting engine untuk FG ini." : "Jalankan forecasting engine untuk semua FG aktif."}
                        </p>
                    </div>
                </DialogHeader>

                {runForecast.jobId == null && (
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
                            <Button type="submit" size="sm" disabled={runForecast.isPending} className="w-1/2 font-bold">
                                {runForecast.isPending ? "Mengirim..." : "Run Forecast"}
                            </Button>
                        </div>
                    </Form>
                )}

                {isRunning && (
                    <div className="flex flex-col items-center gap-3 py-6 text-center">
                        <Loader2 className="w-6 h-6 animate-spin text-primary" />
                        <p className="text-sm font-medium text-foreground">
                            {state === "active" ? "Memproses forecast..." : "Job masuk antrean..."}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {runStatus.data?.progress.processed_fg_count ?? 0} FG / {runStatus.data?.progress.processed_record_count ?? 0} record diproses
                        </p>
                    </div>
                )}

                {isCompleted && (
                    <div className="flex flex-col items-center gap-2 py-6 text-center">
                        <CheckCircle2 className="w-6 h-6 text-success" />
                        <p className="text-sm font-medium text-foreground">
                            {runStatus.data?.result?.message ?? "Forecast selesai diproses"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {runStatus.data?.result?.processed_fg_count ?? 0} FG diproses
                            {(runStatus.data?.result?.skipped_fg_count ?? 0) > 0
                                ? `, ${runStatus.data?.result?.skipped_fg_count} dilewati`
                                : ""}
                        </p>
                    </div>
                )}

                {isFailed && (
                    <div className="flex flex-col items-center gap-3 py-6 text-center">
                        <XCircle className="w-6 h-6 text-destructive" />
                        <p className="text-sm font-medium text-destructive">Forecast gagal diproses</p>
                        <p className="text-xs text-muted-foreground">{runStatus.data?.error}</p>
                        <Button type="button" size="sm" onClick={handleClose}>
                            Tutup
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
