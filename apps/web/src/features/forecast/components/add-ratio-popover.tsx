// apps/web/src/features/forecast/components/add-ratio-popover.tsx
import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useFormForecastManualUpdate } from "../use.forecast";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Props = {
    fg_id: string;
    fg_name: string;
    month: ResponseForecastDTO["monthly_data"][number];
    children: React.ReactNode;
};

// Sends additional_ratio only — never final_forecast — so this never hits
// the direct-final_forecast path fixed in Task 7c. Preview math
// (base_forecast * (1 + ratio/100)) must match what the BE persists via
// the Mother Formula for the same call.
export function AddRatioPopover({ fg_id, fg_name, month, children }: Props) {
    const [open, setOpen] = useState(false);
    const [inputVal, setInputVal] = useState(String(month.additional_ratio));
    const manualUpdate = useFormForecastManualUpdate();
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (open) {
            setInputVal(String(month.additional_ratio));
            setTimeout(() => inputRef.current?.select(), 50);
        }
    }, [open, month.additional_ratio]);

    // Safety terms (safety_stock_ratio + add_ss_ratio) are M1-only per the Mother
    // Formula — the ternary below folds them in only when month.is_actionable,
    // matching forecast.service.ts's updateManual for both actionable and future rows.
    const ratio = parseFloat(inputVal) || 0;
    const effectiveRatio = month.is_actionable ? month.safety_stock_ratio + month.add_ss_ratio + ratio : ratio;
    const previewFinal = Math.round(month.base_forecast * (1 + effectiveRatio / 100));

    const handleSave = () => {
        manualUpdate.mutate(
            { fg_id, month: month.month, year: month.year, additional_ratio: ratio },
            { onSuccess: () => setOpen(false) },
        );
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter") handleSave();
        if (e.key === "Escape") setOpen(false);
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>{children}</PopoverTrigger>
            <PopoverContent
                side="top" align="center" className="w-64 p-0 rounded-md"
                onOpenAutoFocus={(e) => e.preventDefault()}
            >
                <div className="px-3 pt-3 pb-2 border-b border-border">
                    <p className="text-[10px] font-black uppercase tracking-wider text-primary">Add Ratio</p>
                    <p className="text-[10px] text-muted-foreground font-medium truncate">
                        {fg_name} · {String(month.month).padStart(2, "0")}/{month.year}
                    </p>
                </div>
                <div className="px-3 py-3 space-y-3">
                    <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                            <Input
                                ref={inputRef} type="number" step="0.5" min={-100} max={999.99} value={inputVal}
                                onChange={(e) => setInputVal(e.target.value)}
                                onKeyDown={handleKeyDown}
                                className="h-9 pr-8 text-sm font-bold bg-muted/30 tabular-nums"
                                placeholder="0"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs font-bold">%</span>
                        </div>
                        {ratio !== 0 && (
                            <button type="button" onClick={() => setInputVal("0")} className="text-muted-foreground hover:text-rose-500" title="Reset ke 0">
                                <RotateCcw className="size-3.5" />
                            </button>
                        )}
                    </div>
                    <div className="bg-muted/30 rounded-lg px-3 py-2 space-y-1 border border-border">
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Base Forecast</span>
                            <span className="font-mono font-semibold">{month.base_forecast.toLocaleString("id-ID")}</span>
                        </div>
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Add Ratio</span>
                            <span className={cn("font-mono font-semibold", ratio > 0 ? "text-emerald-600" : ratio < 0 ? "text-rose-600" : "text-muted-foreground")}>
                                {ratio >= 0 ? "+" : ""}{ratio}%
                            </span>
                        </div>
                        <div className="flex justify-between text-xs text-primary border-t border-border pt-1 mt-1">
                            <span className="font-bold">Final Forecast</span>
                            <span className="font-mono font-black">{previewFinal.toLocaleString("id-ID")}</span>
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <Button size="sm" variant="ghost" className="flex-1 h-8 text-xs" onClick={() => setOpen(false)}>Batal</Button>
                        <Button size="sm" className="flex-1 h-8 text-xs font-bold" onClick={handleSave} disabled={manualUpdate.isPending}>
                            {manualUpdate.isPending ? "..." : "Simpan"}
                        </Button>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    );
}
