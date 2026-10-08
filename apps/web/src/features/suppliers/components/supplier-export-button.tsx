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
    SUPPLIER_EXPORT_COLUMN_KEYS,
    SUPPLIER_EXPORT_COLUMN_LABELS,
    type SupplierExportColumnKey,
    type QuerySupplierDTO,
} from "../supplier.schema";

interface Props {
    onReport?: (query: QuerySupplierDTO) => Promise<void>;
    isReportPending?: boolean;
    exportCsv: UseMutationResult<Blob, ApiClientError, QuerySupplierDTO>;
    queryParams: QuerySupplierDTO;
}

const ALL_KEYS = new Set<SupplierExportColumnKey>(SUPPLIER_EXPORT_COLUMN_KEYS);

// Derive the `visibleColumns` param from the selected set. Returns undefined when
// every column is selected (so the BE exports its full catalog) and otherwise a
// comma-joined subset in the BE's canonical header order — never in click order.
export function deriveVisibleColumns(
    selected: Set<SupplierExportColumnKey>,
): string | undefined {
    if (selected.size === SUPPLIER_EXPORT_COLUMN_KEYS.length) return undefined;
    return SUPPLIER_EXPORT_COLUMN_KEYS.filter((k) => selected.has(k)).join(",");
}

// Export CSV with an optional column picker. Shared by the Supplier master and
// Fragrance list pages — both partition the same `Supplier` table and export the
// exact same 11-column set, so one component serves both call sites.
export function SupplierExportButton({ exportCsv, onReport, isReportPending, queryParams }: Props) {
    const [selected, setSelected] = useState<Set<SupplierExportColumnKey>>(new Set(ALL_KEYS));

    const toggle = (key: SupplierExportColumnKey) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    const allSelected = selected.size === SUPPLIER_EXPORT_COLUMN_KEYS.length;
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
                    {SUPPLIER_EXPORT_COLUMN_KEYS.map((key) => (
                        <DropdownMenuCheckboxItem
                            key={key}
                            checked={selected.has(key)}
                            onCheckedChange={() => toggle(key)}
                            onSelect={(e) => e.preventDefault()}
                        >
                            {SUPPLIER_EXPORT_COLUMN_LABELS[key]}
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
