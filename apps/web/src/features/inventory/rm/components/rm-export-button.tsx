import { useState } from "react";
import { Download, ChevronDown } from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuCheckboxItem,
    DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import type { ApiClientError } from "@/lib/api";
import { RM_EXPORT_COLUMN_KEYS, RM_EXPORT_COLUMN_LABELS, type RMExportColumnKey, type QueryRMDTO } from "../rm.schema";

interface Props {
    onReport?: (query: QueryRMDTO) => Promise<void>;
    isReportPending?: boolean;
    exportCsv: UseMutationResult<Blob, ApiClientError, QueryRMDTO>;
    queryParams: QueryRMDTO;
}

const ALL_KEYS = new Set<RMExportColumnKey>(RM_EXPORT_COLUMN_KEYS);

// Derive the `visibleColumns` param from the selected set. Returns undefined when
// every column is selected (so the BE exports its full catalog) and otherwise a
// comma-joined subset in the BE's canonical header order — never in click order.
export function deriveVisibleColumns(
    selected: Set<RMExportColumnKey>,
): string | undefined {
    if (selected.size === RM_EXPORT_COLUMN_KEYS.length) return undefined;
    return RM_EXPORT_COLUMN_KEYS.filter((k) => selected.has(k)).join(",");
}

// Export CSV with an optional column picker. The dropdown toggles which columns
// land in the file via the BE `visibleColumns` param; when every column is
// selected we omit the param entirely so the BE exports its full catalog.
export function RMExportButton({ exportCsv, onReport, isReportPending, queryParams }: Props) {
    const [selected, setSelected] = useState<Set<RMExportColumnKey>>(new Set(ALL_KEYS));

    const toggle = (key: RMExportColumnKey) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    const allSelected = selected.size === RM_EXPORT_COLUMN_KEYS.length;
    const noneSelected = selected.size === 0;

    const runExport = () => {
        const query = { ...queryParams, visibleColumns: deriveVisibleColumns(selected) };
        if (onReport) void onReport(query);
        else exportCsv.mutate(query);
    };

    return (
        <div className="inline-flex items-center rounded-md border border-border">
            <Button
                variant="ghost"
                size="sm"
                className="h-9 rounded-r-none font-bold"
                disabled={(isReportPending ?? exportCsv.isPending) || noneSelected}
                onClick={runExport}
            >
                <Download className="h-4 w-4 mr-2" />
                {(isReportPending ?? exportCsv.isPending) ? "Mengekspor..." : "Export CSV"}
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 rounded-l-none border-l border-border px-2"
                        aria-label="Pilih kolom ekspor"
                    >
                        <ChevronDown className="h-4 w-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="flex items-center justify-between">
                        <span>Kolom Ekspor</span>
                        <button
                            type="button"
                            className="text-[10px] font-bold uppercase text-primary hover:underline"
                            onClick={() =>
                                setSelected(allSelected ? new Set() : new Set(ALL_KEYS))
                            }
                        >
                            {allSelected ? "Kosongkan" : "Pilih semua"}
                        </button>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {RM_EXPORT_COLUMN_KEYS.map((key) => (
                        <DropdownMenuCheckboxItem
                            key={key}
                            checked={selected.has(key)}
                            onCheckedChange={() => toggle(key)}
                            onSelect={(e) => e.preventDefault()}
                        >
                            {RM_EXPORT_COLUMN_LABELS[key]}
                        </DropdownMenuCheckboxItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        disabled={(isReportPending ?? exportCsv.isPending) || noneSelected}
                        onSelect={runExport}
                        className="font-bold"
                    >
                        <Download className="h-4 w-4 mr-2" />
                        Ekspor {allSelected ? "semua kolom" : `${selected.size} kolom`}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
