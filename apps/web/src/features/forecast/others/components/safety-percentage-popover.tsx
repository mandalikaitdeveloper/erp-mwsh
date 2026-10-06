import { useEffect, useState } from "react";
import { Percent } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { useFormForecastOthersSafetyPercentage } from "../use.others";

export function SafetyPercentagePopover({
    row,
    safetyWindowMonths,
}: {
    row: ResponseForecastDTO;
    safetyWindowMonths: number;
}) {
    const [open, setOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [value, setValue] = useState<string>(String(row.safety_percentage));
    const save = useFormForecastOthersSafetyPercentage();

    useEffect(() => {
        if (open) setValue(String(row.safety_percentage));
        setError(null);
    }, [open, row.safety_percentage]);

    const display = (
        <span className="font-mono text-[10px] font-bold tabular-nums text-warning">
            {row.safety_percentage.toFixed(1)}%
        </span>
    );

    const handleSave = () => {
        // Konversi string → number DI SINI, sebelum apiFetch: schema request tetap
        // strict z.number() (F007, dilarang z.coerce).
        const parsed = Number(value);
        if (!value.trim() || !Number.isFinite(parsed) || parsed < 0 || parsed > 999.99) {
            setError("Isi angka antara 0 dan 999.99.");
            return;
        }
        setError(null);
        save.mutate(
        { fg_slug: row.fg_slug, safety_percentage: parsed },
            { onSuccess: () => setOpen(false) },
        );
    };

    return (
        <Can perm={PERMISSIONS.forecast.adjust} fallback={<span className="inline-flex justify-center rounded-md border border-border bg-muted px-2 py-1">{display}</span>}>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        aria-label={`Ubah % Safety ${row.fg_name}`}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-warning/25 bg-warning/10 px-2 py-1 hover:bg-warning/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {display}
                        <Percent className="size-2.5 text-muted-foreground" />
                    </button>
                </PopoverTrigger>
                <PopoverContent className="w-72">
                    <div className="flex flex-col gap-3">
                        <div>
                            <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                % Safety — {row.fg_name}
                            </Label>
                            <Input
                                type="number"
                                step="0.01"
                                min={0}
                                max={999.99}
                                value={value}
                                onChange={(e) => { setValue(e.target.value); setError(null); }}
                                aria-invalid={!!error}
                                className="mt-1 h-9 text-xs font-bold"
                                aria-label="Nilai % Safety"
                            />
                        </div>
                        <div className="rounded border border-info/25 bg-info/5 px-3 py-2 font-mono text-[10px] text-info">
                            <div className="font-bold">
                                SS = (Total Pemakaian {safetyWindowMonths} bulan / {safetyWindowMonths}) × %Safety
                            </div>
                            <div className="mt-1 text-muted-foreground">
                                N = {safetyWindowMonths} bulan (dari Pengaturan Forecast)
                            </div>
                        </div>
                        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
                        <Button size="sm" className="font-bold" onClick={handleSave} disabled={save.isPending}>
                            Simpan
                        </Button>
                    </div>
                </PopoverContent>
            </Popover>
        </Can>
    );
}
