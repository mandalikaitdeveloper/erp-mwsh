// apps/web/src/features/forecast/rm/components/add-ratio-popover.tsx
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Percent, RotateCcw } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormForecastRmManualUpdate } from "../use.rm";
import { formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

const addRatioSchema = RequestForecastRmSchema.pick({ additional_ratio: true }).required();
type AddRatioForm = z.infer<typeof addRatioSchema>;

type Props = {
    rm_slug: string;
    rm_name: string;
    month: ResponseForecastRmDTO["monthly_data"][number];
    children: React.ReactNode;
};

// Sends additional_ratio only — never final_forecast — so this never hits
// the direct-final_forecast path fixed in Task 7c. Preview math
// (base_forecast * (1 + ratio/100)) must match what the BE persists via
// the Mother Formula for the same call.
export function AddRatioPopover({ rm_slug, rm_name, month, children }: Props) {
    const [open, setOpen] = useState(false);
    const manualUpdate = useFormForecastRmManualUpdate();
    const form = useForm<z.input<typeof addRatioSchema>, unknown, AddRatioForm>({
        resolver: zodResolver(addRatioSchema),
        defaultValues: { additional_ratio: month.additional_ratio },
    });

    useEffect(() => {
        if (open) form.reset({ additional_ratio: month.additional_ratio });
    }, [open, month.additional_ratio, form]);

    // Safety terms (safety_stock_ratio + add_ss_ratio) are M1-only per the Mother
    // Formula — the ternary below folds them in only when month.is_actionable,
    // matching forecast.service.ts's updateManual for both actionable and future rows.
    const ratio = Number(form.watch("additional_ratio") ?? 0);
    const effectiveRatio = month.is_actionable ? month.safety_stock_ratio + month.add_ss_ratio + ratio : ratio;
    const previewFinal = Math.round(month.base_forecast * (1 + effectiveRatio / 100));

    const onSubmit = form.handleSubmit((values) => {
        if (month.status === "FINALIZED") return;
        manualUpdate.mutate(
            { rm_slug, month: month.month, year: month.year, additional_ratio: values.additional_ratio },
            {
                onSuccess: () => setOpen(false),
                onError: (error) => handleApiFormError(error, form.setError),
            },
        );
    });

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>{children}</PopoverTrigger>
            <PopoverContent
                side="top" align="center" className="w-72 overflow-hidden p-0"
                onOpenAutoFocus={(e) => e.preventDefault()}
            >
                <div className="flex items-center gap-3 border-b border-border bg-muted/70 px-4 py-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <Percent className="h-4 w-4 text-primary" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground">Penyesuaian Forecast RM</p>
                        <p className="truncate text-[10px] font-medium text-muted-foreground">
                            {rm_name} · {String(month.month).padStart(2, "0")}/{month.year}
                        </p>
                    </div>
                </div>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4 px-4 py-4">
                    <div className="flex items-end gap-2">
                        <InputForm
                            name="additional_ratio" control={form.control} label="Add Ratio"
                            type="number" step="0.5" min={-100} max={999.99} autoFocus
                            placeholder="0"
                            suffix={<span className="text-xs font-bold text-muted-foreground">%</span>}
                            error={form.formState.errors.additional_ratio}
                        />
                        {ratio !== 0 && (
                            <Button
                                type="button" variant="outline" size="icon"
                                aria-label="Reset Add Ratio"
                                onClick={() => form.setValue("additional_ratio", 0, { shouldValidate: true })}
                                className="size-9 shrink-0 text-muted-foreground hover:border-destructive/25 hover:bg-destructive/10 hover:text-destructive"
                            >
                                <RotateCcw className="size-3.5" />
                            </Button>
                        )}
                    </div>
                    <div role="group" aria-label="Preview Forecast" className="space-y-2 rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Preview Perhitungan</p>
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Base Forecast</span>
                            <span className="font-mono font-bold tabular-nums text-foreground">{formatQty(month.base_forecast)}</span>
                        </div>
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Add Ratio</span>
                            <span className={cn("font-mono font-bold tabular-nums", ratio > 0 ? "text-success" : ratio < 0 ? "text-destructive" : "text-muted-foreground")}>
                                {ratio >= 0 ? "+" : ""}{ratio}%
                            </span>
                        </div>
                        <div className="flex items-end justify-between border-t border-border pt-2">
                            <span className="font-bold">Final Forecast</span>
                            <span className="font-mono text-base font-black tabular-nums text-primary">{formatQty(previewFinal)}</span>
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 border-t border-border pt-3">
                        <Button type="button" size="sm" variant="ghost" className="font-bold text-muted-foreground" onClick={() => setOpen(false)}>Batal</Button>
                        {month.status !== "FINALIZED" && (
                            <Button type="submit" size="sm" className="min-w-24 font-bold" disabled={manualUpdate.isPending}>
                                {manualUpdate.isPending ? "Menyimpan..." : "Simpan"}
                            </Button>
                        )}
                    </div>
                </Form>
            </PopoverContent>
        </Popover>
    );
}
