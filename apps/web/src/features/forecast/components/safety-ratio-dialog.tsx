// apps/web/src/features/forecast/components/safety-ratio-dialog.tsx
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFormForecastSafetyRatio } from "../use.forecast";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    row: ResponseForecastDTO | null;
    month: number;
    year: number;
};

export function SafetyRatioDialog({ open, onOpenChange, row, month, year }: Props) {
    const upsert = useFormForecastSafetyRatio();
    const [value, setValue] = useState("0");

    useEffect(() => {
        if (row) setValue(String(row.add_ss_ratio));
    }, [row]);

    if (!row) return null;

    const onConfirm = () => {
        upsert.mutate(
            { fg_id: row.fg_id, month, year, add_ss_ratio: Number(value) || 0 },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-slate-800">%SAFETY — {row.fg_name}</DialogTitle>
                </DialogHeader>
                <div>
                    <Label htmlFor="add_ss_ratio" className="uppercase text-[10px] font-extrabold text-muted-foreground">
                        Tambahan Safety Ratio (%)
                    </Label>
                    <Input id="add_ss_ratio" type="number" step="0.5" value={value} onChange={(e) => setValue(e.target.value)} />
                </div>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-slate-500" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button onClick={onConfirm} disabled={upsert.isPending} size="sm" className="w-3/4 font-bold">
                        {upsert.isPending ? "Menyimpan..." : "Simpan"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
