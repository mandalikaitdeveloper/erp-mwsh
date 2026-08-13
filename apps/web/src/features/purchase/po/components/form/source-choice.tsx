import { Button } from "@/components/ui/button";

export type PurchaseOrderSourceMode = "manual" | "forecast";

export function SourceChoice({
    mode,
    onChange,
    forecastAllowed,
}: {
    mode: PurchaseOrderSourceMode;
    onChange: (mode: PurchaseOrderSourceMode) => void;
    forecastAllowed: boolean;
}) {
    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Sumber PO</p>
                <p className="text-xs text-muted-foreground">Pilih input manual atau tarik dari Forecast Work Order.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <Button
                    type="button"
                    variant={mode === "manual" ? "default" : "outline"}
                    size="sm"
                    onClick={() => onChange("manual")}
                >
                    Manual
                </Button>
                <Button
                    type="button"
                    variant={mode === "forecast" ? "default" : "outline"}
                    size="sm"
                    disabled={!forecastAllowed}
                    title={forecastAllowed ? undefined : "Butuh izin Forecast RM"}
                    onClick={() => onChange("forecast")}
                >
                    Dari Forecast Work Order
                </Button>
            </div>
        </div>
    );
}
