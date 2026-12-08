// apps/web/src/features/forecast/components/run-dialog.tsx
import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import type { z } from "zod";
import { RequestForecastSchema, type ForecastSkipReasonEnumDTO } from "@erp/shared/forecast/forecast.schema";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";
import { FORECAST_RUN_MODEL } from "@erp/shared/enums";
import { useActionRunForecast, useForecastRunStatus } from "../use.forecast";
import { useRunForecastSettings } from "../settings/use.settings";
import { getCurrentPeriod } from "../forecast.queries";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "./period-label";

const runForecastSchema = RequestForecastSchema
    .pick({ item_id: true, start_month: true, start_year: true, horizon: true, model_used: true })
    .required({ start_month: true, start_year: true })
    .refine((values) => isForecastPeriodRangeValid(values.start_year, values.start_month, values.horizon ?? 4), { message: FORECAST_PERIOD_RANGE_ERROR, path: ["horizon"] });
type RunForecastForm = z.infer<typeof runForecastSchema>;
const HORIZON_OPTIONS = Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1} Bulan`, value: index + 1 }));
const MODEL_OPTIONS = FORECAST_RUN_MODEL.map((model) => ({ label: model.replace(/_/g, " "), value: model }));

const SKIP_REASON_LABELS: Record<ForecastSkipReasonEnumDTO, string> = {
    NO_ANCHOR_ISSUANCE: "Pengeluaran FG acuan tidak tersedia.",
    SYSTEM_RATIO_OUT_OF_RANGE: "Rasio sistem di luar rentang yang didukung.",
    GROWTH_NOT_CONFIGURED: "Growth bulan mulai belum dikonfigurasi.",
    NO_SALES_HISTORY: "Histori penjualan sumber perhitungan belum tersedia.",
    NO_FORECAST_ROLE: "Peran FG dalam grup belum ditentukan.",
    NO_POOL_SOURCE: "Grup Atomizer belum memiliki Main Bottle yang memenuhi syarat.",
    FG_NOT_ELIGIBLE: "FG dihapus atau tidak aktif saat run berjalan.",
};

type RunView = Required<Pick<RunForecastForm, "start_month" | "start_year">> & { horizon: number };

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    item_id?: string;
    item_name?: string;
    /** The horizon the table shows; the Horizon field starts there (BR22). */
    horizon?: number;
    /** Called once when a global run (no FG) completes, with the submitted period (BR21). */
    onRunCompleted?: (view: RunView) => void;
};

// Mirrors the API default of an omitted run horizon (`forecast.route.ts`).
const API_DEFAULT_HORIZON = 4;

export function RunForecastDialog({ open, onOpenChange, item_id, item_name, horizon, onRunCompleted }: Props) {
    const settings = useRunForecastSettings(open);
    const settingsReady = open && !settings.isPending && !settings.isFetching && !settings.isError && settings.data != null;
    const isPercentage = settingsReady && settings.data?.forecast_method === "PERCENTAGE" && settings.data.fg_forecast_active;
    const runForecast = useActionRunForecast();
    const runStatus = useForecastRunStatus(runForecast.jobId);
    const status = runStatus.data;
    const state = status?.state;
    const outcomeUnknown = runForecast.jobId != null && state !== "completed" && state !== "failed";
    const pollingFailed = outcomeUnknown && runStatus.isError;
    const isRunning = outcomeUnknown && !pollingFailed;
    const isCompleted = state === "completed";
    const hasSkipDetails = status?.state === "completed" && (status.result.skipped_details?.length ?? 0) > 0;

    const defaults = (): RunForecastForm => {
        const currentPeriod = getCurrentPeriod();
        return {
            start_month: currentPeriod.month,
            start_year: currentPeriod.year,
            horizon: horizon ?? 12,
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
    // must not leak across uses. item_name is display-only and horizon is read at open time;
    // neither is a dependency, so a refetch does not reset the form while the user edits it.
    useEffect(() => {
        if (open) form.reset(defaults());
    }, [open, item_id, form]);

    // FT05 exception (module README → SOP decisions): the polled job state has no event handler, so
    // one effect reports a completed global run to the page, once per submission. Every global run
    // reuses one job id, so the submission time is part of the key. It reads the submitted body,
    // not the item_id prop: one dialog instance serves the toolbar and the rows.
    const reportedRun = useRef<string | null>(null);
    const jobId = runForecast.jobId;
    const submitted = runForecast.variables;
    const runKey = jobId == null ? null : `${jobId}:${runForecast.submittedAt}`;
    useEffect(() => {
        if (!isCompleted || runKey == null || reportedRun.current === runKey) return;
        reportedRun.current = runKey;
        if (submitted == null || submitted.item_id) return;
        onRunCompleted?.({
            horizon: submitted.horizon ?? API_DEFAULT_HORIZON,
            start_month: submitted.start_month,
            start_year: submitted.start_year,
        });
    }, [isCompleted, runKey, submitted, onRunCompleted]);

    const clearJob = runForecast.clearJob;
    useEffect(() => {
        if (!isCompleted || hasSkipDetails) return;
        const timer = setTimeout(() => {
            onOpenChange(false);
            clearJob();
        }, 1000);
        return () => clearTimeout(timer);
    }, [isCompleted, hasSkipDetails, onOpenChange, clearJob]);

    const onSubmit = form.handleSubmit((values) => {
        if (!settingsReady || runForecast.isPending || runForecast.jobId != null) return;
        const { model_used, ...percentageValues } = values;
        runForecast.mutate(isPercentage ? percentageValues : { ...percentageValues, model_used }, {
            onError: (err) => handleApiFormError(err, form.setError),
        });
    });

    const handleOpenChange = (next: boolean) => {
        if (!next && isRunning) return;
        if (!next && isCompleted) clearJob();
        onOpenChange(next);
    };

    const handleClose = () => {
        onOpenChange(false);
        clearJob();
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto" showCloseButton={!isRunning}>
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Play className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {item_id ? `Run Forecast — ${item_name}` : "Run Forecast"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            {item_id ? "Jalankan forecasting engine untuk FG ini." : "Jalankan forecasting engine untuk semua FG aktif."}
                        </p>
                    </div>
                </DialogHeader>

                {runForecast.jobId == null && (
                    <Form methods={form} onSubmit={onSubmit} className="flex flex-col gap-4">
                        {!settingsReady && (
                            <div role={settings.isError ? "alert" : "status"} className="rounded-md border border-border bg-muted p-3 text-xs text-muted-foreground">
                                {settings.isError ? "Gagal memuat pengaturan forecast. Coba lagi sebelum menjalankan forecast." : "Memuat pengaturan forecast..."}
                                {settings.isError && (
                                    <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void settings.refetch()}>
                                        Coba Lagi
                                    </Button>
                                )}
                            </div>
                        )}
                        {isPercentage && (
                            <div className="space-y-1 rounded-md border border-info/25 bg-info/10 p-3 text-xs text-foreground">
                                <p className="font-bold">Metode Percentage</p>
                                <p>{item_id ? "Run FG ini menghitung ulang seluruh anggota grup yang memenuhi syarat. FG tanpa grup dihitung sendiri." : "Run menghitung seluruh FG yang memenuhi syarat berdasarkan growth bulanan dan EDAR."}</p>
                                <p>Draft periode yang dihitung dapat diganti. Data FINALIZED tetap dipertahankan.</p>
                            </div>
                        )}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <SelectForm name="start_month" control={form.control} label="Bulan Mulai" options={MONTH_OPTIONS} error={form.formState.errors.start_month} required />
                            <SelectForm name="start_year" control={form.control} label="Tahun Mulai" options={YEAR_OPTIONS} error={form.formState.errors.start_year} canSearching required />
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <SelectForm name="horizon" control={form.control} label="Horizon" options={HORIZON_OPTIONS} error={form.formState.errors.horizon} />
                            {settingsReady && !isPercentage && (
                                <SelectForm name="model_used" control={form.control} label="Model" options={MODEL_OPTIONS} error={form.formState.errors.model_used} />
                            )}
                        </div>
                        <div className="flex justify-end gap-2 border-t pt-4">
                            <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                                Batal
                            </Button>
                            <Button type="submit" size="sm" disabled={runForecast.isPending || !settingsReady} className="w-1/2 font-bold">
                                {runForecast.isPending ? "Mengirim..." : "Run Forecast"}
                            </Button>
                        </div>
                    </Form>
                )}

                {pollingFailed && (
                    <div role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 p-4 text-xs text-foreground">
                        <p>Gagal memuat status forecast. Hasil proses belum diketahui.</p>
                        <p className="mt-2">Menutup dialog tidak membatalkan proses. Buka kembali untuk memeriksa status job yang sama.</p>
                        <div className="mt-3 flex gap-2">
                            <Button type="button" variant="outline" size="sm" disabled={runStatus.isFetching} onClick={() => void runStatus.refetch()}>Coba Lagi</Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Tutup</Button>
                        </div>
                    </div>
                )}

                {isRunning && (
                    <div className="rounded-md border border-primary/20 bg-primary/5 p-4">
                        <div className="flex items-start gap-3">
                            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-primary" />
                            <div className="min-w-0 flex-1 space-y-2">
                                <div className="flex items-center justify-between gap-3">
                                    <p className="text-sm font-bold text-foreground">
                                        {state === "active" ? "Forecast sedang berjalan" : "Forecast menunggu antrean"}
                                    </p>
                                    <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-primary">
                                        {state === "active" ? "Berjalan" : "Antrean"}
                                    </span>
                                </div>
                                <div className="h-1.5 overflow-hidden rounded-full bg-primary/15">
                                    <div className="h-full w-1/2 animate-pulse rounded-full bg-primary" />
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    {status?.progress.processed_fg_count ?? 0} FG / {status?.progress.processed_record_count ?? 0} record diproses · status diperbarui otomatis.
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
                            {status.result.processed_fg_count} FG diproses
                            {status.result.skipped_fg_count > 0
                                ? `, ${status.result.skipped_fg_count} dilewati`
                                : ""}
                        </p>
                        {hasSkipDetails && (
                            <>
                                <ul className="w-full space-y-2 text-left text-xs text-muted-foreground" aria-label="FG yang dilewati">
                                    {status.result.skipped_details?.map((detail, index) => (
                                        <li key={`${detail.sku}-${detail.reason}-${index}`} className="rounded-md border border-border p-2">
                                            <span className="font-bold text-foreground">{detail.sku}</span>: {SKIP_REASON_LABELS[detail.reason]}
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
                        <p className="text-sm font-medium text-destructive">Forecast gagal diproses</p>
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
