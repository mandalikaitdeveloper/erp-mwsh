import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Play } from "lucide-react";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { useActionRunForecast } from "../use.forecast";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const runForecastSchema = RequestForecastSchema.pick({
    start_month: true,
    start_year: true,
    horizon: true,
    model_used: true,
}).required({ start_month: true, start_year: true });

type RunForecastForm = z.input<typeof runForecastSchema>;

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

export function RunForecastDialog({ open, onOpenChange }: Props) {
    const now = new Date();
    const runForecast = useActionRunForecast();
    const form = useForm<RunForecastForm>({
        resolver: zodResolver(runForecastSchema) as never,
        defaultValues: {
            start_month: now.getMonth() + 1,
            start_year: now.getFullYear(),
            horizon: 12,
            model_used: "AUTO",
        },
    });

    const onSubmit = form.handleSubmit((values) => {
        runForecast.mutate(values, {
            onSuccess: () => onOpenChange(false),
            onError: (err) => handleApiFormError(err, form as never),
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
                        <DialogTitle className="text-base font-bold text-slate-800">Run Forecast</DialogTitle>
                        <p className="text-[11px] text-slate-500">
                            Jalankan forecasting engine untuk semua FG aktif.
                        </p>
                    </div>
                </DialogHeader>
                <form onSubmit={onSubmit} className="flex flex-col gap-4">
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
                    <div className="flex gap-2 pt-2">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-slate-500" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={runForecast.isPending} className="w-1/2 font-bold">
                            {runForecast.isPending ? "Menjalankan..." : "Run"}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
