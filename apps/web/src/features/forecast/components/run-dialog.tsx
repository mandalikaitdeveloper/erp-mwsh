import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RunForecastRequestSchema } from "../forecast.schema";
import type { RunForecastRequestDTO } from "@erp/shared/forecast/forecast.schema";
import { useActionRunForecast } from "../use.forecast";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

export function RunForecastDialog({ open, onOpenChange }: Props) {
    const now = new Date();
    const runForecast = useActionRunForecast();
    const form = useForm<RunForecastRequestDTO>({
        resolver: zodResolver(RunForecastRequestSchema) as never,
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
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Run Forecast</DialogTitle>
                </DialogHeader>
                <form onSubmit={onSubmit} className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <Label htmlFor="start_month">Bulan Mulai</Label>
                            <Input id="start_month" type="number" min={1} max={12} {...form.register("start_month")} />
                        </div>
                        <div>
                            <Label htmlFor="start_year">Tahun Mulai</Label>
                            <Input id="start_year" type="number" {...form.register("start_year")} />
                        </div>
                    </div>
                    <div>
                        <Label htmlFor="horizon">Horizon (bulan)</Label>
                        <Input id="horizon" type="number" min={1} max={12} {...form.register("horizon")} />
                    </div>
                    <Button type="submit" disabled={runForecast.isPending}>
                        {runForecast.isPending ? "Menjalankan..." : "Run"}
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    );
}
