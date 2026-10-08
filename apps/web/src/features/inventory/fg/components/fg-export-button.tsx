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
import {
    FG_EXPORT_COLUMN_KEYS,
    FG_EXPORT_COLUMN_LABELS,
    type FGExportColumnKey,
    type QueryFGDTO,
} from "../fg.schema";

interface Props {
    onReport?: (query: QueryFGDTO) => Promise<void>;
    isReportPending?: boolean;
    exportCsv: UseMutationResult<Blob, ApiClientError, QueryFGDTO>;
    queryParams: QueryFGDTO;
}

const ALL_KEYS = new Set<FGExportColumnKey>(FG_EXPORT_COLUMN_KEYS);

// Derive the `visibleColumns` param from the selected set. Returns undefined when
// every column is selected (so the BE exports its full catalog) and otherwise a
// comma-joined subset in the BE's canonical header order — never in click order.
export function deriveVisibleColumns(
    selected: Set<FGExportColumnKey>,
): string | undefined {
    if (selected.size === FG_EXPORT_COLUMN_KEYS.length) return undefined;
    return FG_EXPORT_COLUMN_KEYS.filter((k) => selected.has(k)).join(",");
}

// Export CSV with an optional column picker. The dropdown toggles which columns
// land in the file via the BE `visibleColumns` param; when every column is
// selected we omit the param entirely so the BE exports its full catalog.
export function FGExportButton({ exportCsv, onReport, isReportPending, queryParams }: Props) {
    const [selected, setSelected] = useState<Set<FGExportColumnKey>>(new Set(ALL_KEYS));

    const toggle = (key: FGExportColumnKey) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    const allSelected = selected.size === FG_EXPORT_COLUMN_KEYS.length;
    const noneSelected = selected.size === 0;

    const runExport = () => {
        const query = { ...queryParams, visibleColumns: deriveVisibleColumns(selected) };
        if (onReport) void onReport(query);
        else exportCsv.mutate(query);
    };

    return (
        <div className="inline-flex items-center rounded-md border border-border bg-card">
            <Button
                variant="ghost"
                size="sm"
                className="h-9 min-w-0 flex-1 gap-1.5 rounded-r-none px-2 text-xs font-medium"
                aria-label={(isReportPending ?? exportCsv.isPending) ? "Mengekspor CSV" : "Ekspor CSV"}
                disabled={(isReportPending ?? exportCsv.isPending) || noneSelected}
                onClick={runExport}
            >
                <Download className="size-3.5 shrink-0 sm:size-4" />
                {(isReportPending ?? exportCsv.isPending) ? "Mengekspor..." : <><span className="sm:hidden">CSV</span><span className="hidden sm:inline">Ekspor CSV</span></>}
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 shrink-0 rounded-l-none border-l border-border px-2"
                        aria-label="Pilih kolom ekspor"
                    >
                        <ChevronDown className="h-4 w-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="flex items-center justify-between">
                        <span>Kolom Ekspor</span>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-auto px-1 py-0 text-[10px] font-bold uppercase text-primary hover:bg-transparent hover:underline"
                            onClick={() =>
                                setSelected(allSelected ? new Set() : new Set(ALL_KEYS))
                            }
                        >
                            {allSelected ? "Kosongkan" : "Pilih semua"}
                        </Button>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {FG_EXPORT_COLUMN_KEYS.map((key) => (
                        <DropdownMenuCheckboxItem
                            key={key}
                            checked={selected.has(key)}
                            onCheckedChange={() => toggle(key)}
                            onSelect={(e) => e.preventDefault()}
                        >
                            {FG_EXPORT_COLUMN_LABELS[key]}
                        </DropdownMenuCheckboxItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        disabled={(isReportPending ?? exportCsv.isPending) || noneSelected}
                        onSelect={runExport}
                        className="font-bold"
                    >
                        <Download className="size-3.5 shrink-0 sm:size-4" />
                        Ekspor {allSelected ? "semua kolom" : `${selected.size} kolom`}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
