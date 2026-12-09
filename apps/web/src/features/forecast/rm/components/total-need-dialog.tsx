// apps/web/src/features/forecast/rm/components/total-need-dialog.tsx
import { useEffect, useState } from "react";
import { CalendarRange, Settings2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useFormForecastRmTotalNeedHorizon } from "../use.rm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";

export function TotalNeedDialog({
    row,
    maxHorizon,
}: {
    row: ResponseForecastRmDTO;
    maxHorizon: number;
}) {
    const horizonLimit = Math.max(maxHorizon, 1);
    const savedHorizon = row.total_need_horizon_effective;
    const saveHorizon = useFormForecastRmTotalNeedHorizon();
    const [open, setOpen] = useState(false);
    const [horizon, setHorizon] = useState<number>(savedHorizon);

    useEffect(() => {
        if (open) setHorizon(savedHorizon);
    }, [open, savedHorizon]);

    const selectedHorizon = Math.min(horizon, horizonLimit);

    const handleSelect = (h: number) => {
        setHorizon(h);
        saveHorizon.mutate(
            { item_id: row.item_id, total_need_horizon: h },
            { onSuccess: () => setOpen(false) },
        );
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <Can
                perm={PERMISSIONS.forecastRm.adjust}
                fallback={
                    <div className="flex flex-col items-center" aria-label={`Total Need ${formatQty(row.total_need)}, horizon ${savedHorizon} bulan`}>
                        <span className="font-mono text-sm font-black tabular-nums text-warning">{formatQty(row.total_need)}</span>
                        <span className="text-[8px] font-mono italic text-warning/70">{savedHorizon} Bln</span>
                    </div>
                }
            >
              <PopoverTrigger asChild>
                <Button variant="ghost" type="button" aria-label={`Ubah horizon Total Need ${row.name}`} className="group flex h-auto flex-col items-center gap-0 p-0 font-normal hover:bg-transparent">
                    <span className="font-mono text-sm font-black tabular-nums text-warning">
                        {formatQty(row.total_need)}
                    </span>
                    <span className="flex items-center gap-1 text-[8px] font-mono italic text-warning/70">
                        <Settings2 className="size-2.5" />
                        {savedHorizon} Bln
                    </span>
                </Button>
              </PopoverTrigger>
            </Can>
            <PopoverContent
                side="top" align="center" className="w-72 overflow-hidden p-0"
                onOpenAutoFocus={(e) => e.preventDefault()}
            >
                <div className="flex items-center gap-3 border-b border-border bg-muted/70 px-4 py-3">
                    <div className="rounded-md bg-warning/10 p-2.5">
                        <CalendarRange className="h-4 w-4 text-warning" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground">Total Need Horizon</p>
                        <p className="truncate text-[10px] font-medium text-muted-foreground">
                            {row.name} · SKU {row.sku}
                        </p>
                    </div>
                </div>
                <div className="space-y-3 px-4 py-4">
                    <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                        Pilih Rentang Waktu (Horizon)
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                        {Array.from({ length: horizonLimit }, (_, i) => i + 1).map((h) => (
                            <Button
                                key={h}
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleSelect(h)}
                                className={cn(
                                    "h-9 font-bold tabular-nums",
                                    selectedHorizon === h
                                        ? "border-warning/50 bg-warning/10 text-warning"
                                        : "text-muted-foreground",
                                )}
                            >
                                {h}
                            </Button>
                        ))}
                    </div>
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Total Need backend ({savedHorizon} Bulan)</span>
                            <span className="font-mono font-black tabular-nums text-warning">
                                {formatQty(row.total_need)}
                            </span>
                        </div>
                        <p className="mt-2 text-[9px] italic leading-relaxed text-muted-foreground">
                            Pilihan horizon dikirim ke backend. Nilai Total Need diperbarui dari respons Forecast RM berikutnya.
                        </p>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    );
}
