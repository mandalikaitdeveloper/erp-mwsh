import { useState } from "react";
import { Printer, ChevronDown } from "lucide-react";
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
import type { ResponseRMExportRowsDTO } from "@erp/shared/inventory/rm/rm.schema";
import { RM_EXPORT_COLUMN_KEYS, RM_EXPORT_COLUMN_LABELS, type RMExportColumnKey, type QueryRMDTO } from "../rm.schema";
import { printRMList } from "./rm-print";

interface Props {
    onReport?: (query: QueryRMDTO) => Promise<void>;
    isReportPending?: boolean;
    printAll: UseMutationResult<ResponseRMExportRowsDTO, ApiClientError, QueryRMDTO>;
    queryParams: QueryRMDTO;
    onPopupBlocked: () => void;
}

const ALL_KEYS = new Set<RMExportColumnKey>(RM_EXPORT_COLUMN_KEYS);

const deriveVisibleColumns = (selected: Set<RMExportColumnKey>): string | undefined => {
    if (selected.size === RM_EXPORT_COLUMN_KEYS.length) return undefined;
    return RM_EXPORT_COLUMN_KEYS.filter((k) => selected.has(k)).join(",");
};

// Print with an optional column picker — mirrors RMExportButton's dropdown,
// same column keys (BE exportRows shares its row-builder with exportCsv), just
// triggers a print-preview window instead of a CSV download.
export function RMPrintButton({ printAll, onReport, isReportPending, queryParams, onPopupBlocked }: Props) {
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

    const runPrint = () => {
        if (onReport) {
            void onReport({ ...queryParams, visibleColumns: deriveVisibleColumns(selected) });
            return;
        }
        printAll.mutate(
            { ...queryParams, visibleColumns: deriveVisibleColumns(selected) },
            {
                onSuccess: (data) => {
                    const ok = printRMList(
                        data.columns,
                        data.rows,
                        `Daftar Raw Material (${data.rows.length} item)`,
                    );
                    if (!ok) onPopupBlocked();
                },
            },
        );
    };

    return (
        <div className="inline-flex items-center rounded-md border border-border">
            <Button
                variant="ghost"
                size="sm"
                className="h-9 rounded-r-none font-bold"
                disabled={(isReportPending ?? printAll.isPending) || noneSelected}
                onClick={runPrint}
            >
                <Printer className="h-4 w-4 mr-2" />
                {(isReportPending ?? printAll.isPending) ? "Memuat..." : "Print PDF"}
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 rounded-l-none border-l border-border px-2"
                        aria-label="Pilih kolom cetak"
                    >
                        <ChevronDown className="h-4 w-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="flex items-center justify-between">
                        <span>Kolom Cetak</span>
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
                        disabled={(isReportPending ?? printAll.isPending) || noneSelected}
                        onSelect={runPrint}
                        className="font-bold"
                    >
                        <Printer className="h-4 w-4 mr-2" />
                        Cetak {allSelected ? "semua kolom" : `${selected.size} kolom`}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
