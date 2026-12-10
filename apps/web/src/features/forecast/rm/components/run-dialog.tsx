// apps/web/src/features/forecast/rm/components/run-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { FORECAST_RUN_MODEL } from "@erp/shared/enums";
import { useActionRunForecastRm, useForecastRmRunStatus } from "../use.rm";
import { getCurrentPeriod } from "../rm.queries";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "@/features/forecast/components/period-label";

const runForecastSchema = RequestForecastRmSchema
    .pick({ item_id: true, start_month: true, start_year: true, horizon: true, model_used: true })
    .required({ start_month: true, start_year: true });
type RunForecastForm = z.infer<typeof runForecastSchema>;
const HORIZON_OPTIONS = Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1} Bulan`, value: index + 1 }));
const MODEL_OPTIONS = FORECAST_RUN_MODEL.map((model) => ({ label: model.replace(/_/g, " "), value: model }));

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    item_id?: string;
    sku?: string;
    name?: string;
};

export function RunForecastRmDialog({ open, onOpenChange, item_id, sku, name }: Props) {
    const runForecast = useActionRunForecastRm();
    const runStatus = useForecastRmRunStatus(runForecast.jobId);
    const status = runStatus.data;
    const state = status?.state;
    const isRunning = runForecast.jobId != null && state !== "completed" && state !== "failed";
    const isCompleted = state === "completed";
    const skippedItems = status?.state === "completed" ? status.result.skipped_items : [];
    const hasSkippedItems = skippedItems.length > 0;

    const defaults = (): RunForecastForm => {
        const currentPeriod = getCurrentPeriod();
        return {
            start_month: currentPeriod.month,
            start_year: currentPeriod.year,
            horizon: 12,
            model_used: "AUTO",
            item_id,
        };
    };
    const form = useForm<z.input<typeof runForecastSchema>, unknown, RunForecastForm>({
        resolver: zodResolver(runForecastSchema),
        defaultValues: defaults(),
    });

    // Re-seed the form (including item_id) every time the dialog opens — the
    // same instance is reused for both the toolbar's global run (no item_id)
    // and a per-row run (item_id set), so stale values from a previous open
    // must not leak across uses. name is display-only, not a dependency.
    useEffect(() => {
        if (open) form.reset(defaults());
    }, [open, item_id, form]);

    const clearJob = runForecast.clearJob;
    useEffect(() => {
        if (!isCompleted || hasSkippedItems) return;
        const timer = setTimeout(() => {
            onOpenChange(false);
            clearJob();
        }, 1000);
        return () => clearTimeout(timer);
    }, [isCompleted, hasSkippedItems, onOpenChange, clearJob]);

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
                            {item_id ? `Run Forecast RM — ${[sku, name].filter(Boolean).join(" · ")}` : "Run Forecast RM"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            {item_id ? "Jalankan forecasting engine untuk item ini." : "Jalankan forecasting engine untuk semua item eligible."}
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
                                {runForecast.isPending ? "Mengirim..." : "Run Forecast RM"}
                            </Button>
                        </div>
                    </Form>
                )}

                {isRunning && (
                    <div className="rounded-md border border-primary/20 bg-primary/5 p-4">
                        <div className="flex items-start gap-3">
                            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-primary" />
                            <div className="min-w-0 flex-1 space-y-2">
                                <div className="flex items-center justify-between gap-3">
                                    <p className="text-sm font-bold text-foreground">
                                        {state === "active" ? "Forecast RM sedang berjalan" : "Forecast RM menunggu antrean"}
                                    </p>
                                    <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-primary">
                                        {state === "active" ? "Berjalan" : "Antrean"}
                                    </span>
                                </div>
                                <div className="h-1.5 overflow-hidden rounded-full bg-primary/15">
                                    <div className="h-full w-1/2 animate-pulse rounded-full bg-primary" />
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    {status?.progress.processed_rm_count ?? 0} RM / {status?.progress.processed_record_count ?? 0} record diproses · status diperbarui otomatis.
                                </p>
                                <p className="text-[10px] text-muted-foreground">Halaman akan diperbarui otomatis setelah proses selesai.</p>
                            </div>
                        </div>
                    </div>
                )}

                {status?.state === "completed" && (
                    <div className="flex flex-col items-center gap-2 py-6 text-center">
                        <CheckCircle2 className="w-6 h-6 text-success" />
                        <p className="text-sm font-medium text-foreground">
                            {status.result.message}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {status.result.processed_rm_count} RM diproses
                            {status.result.skipped_rm_count > 0
                                ? `, ${status.result.skipped_rm_count} dilewati`
                                : ""}
                        </p>
                        {hasSkippedItems && (
                            <>
                                <ul className="w-full space-y-2 text-left text-xs text-muted-foreground" aria-label="Item yang dilewati">
                                    {skippedItems.map((sku) => (
                                        <li key={sku} className="rounded-md border border-border p-2">
                                            <span className="font-bold text-foreground">{sku}</span>
                                        </li>
                                    ))}
                                </ul>
                                <Button type="button" size="sm" onClick={handleClose}>Tutup</Button>
                            </>
                        )}
                    </div>
                )}

                {status?.state === "failed" && (
                    <div className="flex flex-col items-center gap-3 py-6 text-center">
                        <XCircle className="w-6 h-6 text-destructive" />
                        <p className="text-sm font-medium text-destructive">Forecast RM gagal diproses</p>
                        <p className="text-xs text-muted-foreground">{status.error}</p>
                        <Button type="button" size="sm" onClick={handleClose}>
                            Tutup
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
