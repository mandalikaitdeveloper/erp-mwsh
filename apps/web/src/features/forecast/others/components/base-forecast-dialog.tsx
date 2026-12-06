import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { useFormForecastOthersManualUpdate } from "../use.others";

export type BaseForecastTarget = {
    row: ResponseForecastDTO;
    month: number;
    year: number;
};

export function BaseForecastDialog({
    target,
    onOpenChange,
}: {
    target: BaseForecastTarget | null;
    onOpenChange: (open: boolean) => void;
}) {
    const [value, setValue] = useState("0");
    const [error, setError] = useState<string | null>(null);
    const manualUpdate = useFormForecastOthersManualUpdate();

    const current = target
        ? target.row.monthly_data.find((m) => m.month === target.month && m.year === target.year)
        : undefined;

    useEffect(() => {
        if (target) setValue(String(current?.base_forecast ?? 0));
        setError(null);
    }, [target, current?.base_forecast]);

    const handleSave = () => {
        if (!target) return;
        // Konversi string → number sebelum apiFetch (F007).
        const parsed = Number(value);
        if (!value.trim() || !Number.isFinite(parsed) || parsed < 0) {
            setError("Isi angka 0 atau lebih.");
            return;
        }
        setError(null);
        manualUpdate.mutate(
        { fg_slug: target.row.fg_slug, month: target.month, year: target.year, final_forecast: parsed },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open={!!target} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-sm font-bold uppercase">
                        Base Forecast — {target?.row.fg_name}
                    </DialogTitle>
                </DialogHeader>
                <div className="flex flex-col gap-4">
                    <div>
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                            Input forecast {target ? formatForecastPeriod(target.month, target.year) : ""}
                        </Label>
                        <Input
                            type="number"
                            step="0.01"
                            min={0}
                            value={value}
                            onChange={(e) => { setValue(e.target.value); setError(null); }}
                            aria-invalid={!!error}
                            className="mt-1 h-9 text-xs font-bold"
                            aria-label={`Input forecast ${target ? formatForecastPeriod(target.month, target.year) : ""}`}
                        />
                    </div>
                    <p className="text-xs">Stok FG saat ini: {formatQty(target?.row.current_stock ?? 0)}</p>
                    <div className="flex flex-col gap-1 text-[10px]">
                        <span className="rounded border border-info/25 bg-info/5 px-2 py-1 text-info">Net = input dikurangi sisa Stok FG, mulai bulan pertama. Bila stok cukup, Net bulan itu 0.</span>
                        <span className="rounded border border-info/25 bg-info/5 px-2 py-1 text-info">
                            Simpan = base ditulis ke bulan ini dan hingga 11 bulan ke depan
                        </span>
                        <span className="rounded border border-warning/25 bg-warning/5 px-2 py-1 text-warning">
                            Bulan Adjusted / Finalized tidak tertimpa
                        </span>
                    </div>
                    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
                    <Button className="font-bold" onClick={handleSave} disabled={manualUpdate.isPending}>
                        Simpan
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
