// apps/web/src/features/forecast/components/safety-ratio-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ShieldCheck } from "lucide-react";
import type { z } from "zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Button } from "@/components/ui/button";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormForecastSafetyRatio } from "../use.forecast";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

const safetyRatioSchema = RequestForecastSchema.pick({ add_ss_ratio: true }).required();
type SafetyRatioForm = z.infer<typeof safetyRatioSchema>;

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    row: ResponseForecastDTO | null;
    month: number;
    year: number;
};

export function SafetyRatioDialog({ open, onOpenChange, row, month, year }: Props) {
    const upsert = useFormForecastSafetyRatio();
    const form = useForm<z.input<typeof safetyRatioSchema>, unknown, SafetyRatioForm>({
        resolver: zodResolver(safetyRatioSchema),
        defaultValues: { add_ss_ratio: 0 },
    });

    useEffect(() => {
        if (row && open) form.reset({ add_ss_ratio: row.add_ss_ratio });
    }, [row, open, form]);

    if (!row) return null;

    const onSubmit = form.handleSubmit((values) => {
        upsert.mutate(
            { fg_id: row.fg_id, month, year, add_ss_ratio: values.add_ss_ratio },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => handleApiFormError(error, form.setError),
            },
        );
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><ShieldCheck className="h-5 w-5 text-primary" /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">%SAFETY — {row.fg_name}</DialogTitle>
                        <p className="text-[11px] text-muted-foreground">Tambahkan rasio safety stock untuk periode terpilih.</p>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <InputForm name="add_ss_ratio" control={form.control} label="Tambahan Safety Ratio" type="number" step="0.5" min={-100} max={999.99} suffix={<span className="text-xs font-bold text-muted-foreground">%</span>} error={form.formState.errors.add_ss_ratio} required />
                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={upsert.isPending} size="sm" className="w-1/2 font-bold">{upsert.isPending ? "Menyimpan..." : "Simpan"}</Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
