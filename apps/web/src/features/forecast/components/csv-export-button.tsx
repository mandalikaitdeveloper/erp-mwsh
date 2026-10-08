import { Download } from "lucide-react";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useActionForecastExport } from "../use.forecast-export";
import { downloadCsv } from "./forecast-print";

type Props = { params: QueryForecastDTO; filenamePrefix: string; onReport?: (mode: "PURE" | "DISPLAY") => Promise<void>; isPending?: boolean };

export function ForecastCsvExportButton({ params, filenamePrefix, onReport, isPending = false }: Props) {
    const action = useActionForecastExport((blob, query) => {
        const mode = query.export_mode === "PURE" ? "pure" : "display";
        downloadCsv(blob, `${filenamePrefix}-${mode}-${new Date().toISOString().slice(0, 10)}.csv`);
    });
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="font-bold" disabled={action.isPending || isPending}>
                    <Download className="h-4 w-4 mr-2" /> CSV
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72 max-w-(--radix-dropdown-menu-content-available-width)">
                <DropdownMenuItem disabled={action.isPending || isPending} onSelect={() => onReport ? void onReport("PURE") : action.exportCsv({ ...params, export_mode: "PURE" })}>
                    <span className="flex flex-col gap-1">
                        <span>Pure Forecast</span>
                        <span className="text-xs text-muted-foreground">Sebelum stok; Growth dan koreksi sesuai mode.</span>
                    </span>
                </DropdownMenuItem>
                <DropdownMenuItem disabled={action.isPending || isPending} onSelect={() => onReport ? void onReport("DISPLAY") : action.exportCsv({ ...params, export_mode: "DISPLAY" })}>
                    <span className="flex flex-col gap-1">
                        <span>Forecast Sesuai Tampilan</span>
                        <span className="text-xs text-muted-foreground">Setelah alokasi stok, termasuk Need Produce.</span>
                    </span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
