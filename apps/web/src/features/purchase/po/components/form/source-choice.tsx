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
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <span className="text-sm font-semibold">Sumber PO</span>
            <div className="flex items-center gap-2">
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