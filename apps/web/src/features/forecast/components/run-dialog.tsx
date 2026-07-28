// apps/web/src/features/forecast/components/run-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Play } from "lucide-react";
import type { z } from "zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { FORECAST_MODEL } from "@erp/shared/enums";
import { useActionRunForecast } from "../use.forecast";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fg_id?: string;
    fg_name?: string;
};

export function RunForecastDialog({ open, onOpenChange, fg_id, fg_name }: Props) {
    const now = new Date();
    const runForecast = useActionRunForecast();
    const runForecastSchema = RequestForecastSchema
        .pick({ fg_id: true, start_month: true, start_year: true, horizon: true, model_used: true })
        .required({ start_month: true, start_year: true });
    type RunForecastForm = z.infer<typeof runForecastSchema>;
    const defaults = (): RunForecastForm => ({
        start_month: now.getMonth() + 1,
        start_year: now.getFullYear(),
        horizon: 12,
        model_used: "AUTO",
        fg_id,
    });
    const form = useForm<z.input<typeof runForecastSchema>, unknown, RunForecastForm>({
        resolver: zodResolver(runForecastSchema),
        defaultValues: defaults(),
    });

    // Re-seed the form (including fg_id) every time the dialog opens — the
    // same instance is reused for both the toolbar's global run (no fg_id)
    // and a per-row run (fg_id set), so stale values from a previous open
    // must not leak across uses. fg_name is display-only, not a dependency.
    useEffect(() => {
        if (open) form.reset(defaults());
    }, [open, fg_id, form]);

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
                        <DialogTitle className="text-base font-bold text-slate-800">
                            {fg_id ? `Run Forecast — ${fg_name}` : "Run Forecast"}
                        </DialogTitle>
                        <p className="text-[11px] text-slate-500">
                            {fg_id ? "Jalankan forecasting engine untuk FG ini." : "Jalankan forecasting engine untuk semua FG aktif."}
                        </p>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <Label htmlFor="start_month" className="uppercase text-[10px] font-extrabold text-muted-foreground">
                                Bulan Mulai
                            </Label>
                            <Input id="start_month" type="number" min={1} max={12} {...form.register("start_month")} />
                        </div>
                        <div>
                            <Label htmlFor="start_year" className="uppercase text-[10px] font-extrabold text-muted-foreground">
                                Tahun Mulai
                            </Label>
                            <Input id="start_year" type="number" {...form.register("start_year")} />
                        </div>
                    </div>
                    <div>
                        <Label htmlFor="horizon" className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Horizon (bulan)
                        </Label>
                        <Input id="horizon" type="number" min={1} max={12} {...form.register("horizon")} />
                    </div>
                    <div>
                        <Label className="uppercase text-[10px] font-extrabold text-muted-foreground">Model</Label>
                        <Select
                            value={form.watch("model_used")}
                            onValueChange={(v) => form.setValue("model_used", v as RunForecastForm["model_used"])}
                        >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {FORECAST_MODEL.map((m) => (
                                    <SelectItem key={m} value={m}>{m.replace(/_/g, " ")}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="flex gap-2 pt-2">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-slate-500" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={runForecast.isPending} className="w-1/2 font-bold">
                            {runForecast.isPending ? "Menjalankan..." : "Run"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
