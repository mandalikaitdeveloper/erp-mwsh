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
import type { ResponseSupplierExportRowsDTO } from "../supplier.schema";
import {
    SUPPLIER_EXPORT_COLUMN_KEYS,
    SUPPLIER_EXPORT_COLUMN_LABELS,
    type SupplierExportColumnKey,
    type QuerySupplierDTO,
} from "../supplier.schema";
import { printSupplierList } from "./print-supplier-list";

interface Props {
    onReport?: (query: QuerySupplierDTO) => Promise<void>;
    isReportPending?: boolean;
    printAll: UseMutationResult<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>;
    queryParams: QuerySupplierDTO;
    onPopupBlocked: () => void;
    onNoData: () => void;
    title: string;
}

const ALL_KEYS = new Set<SupplierExportColumnKey>(SUPPLIER_EXPORT_COLUMN_KEYS);

const deriveVisibleColumns = (selected: Set<SupplierExportColumnKey>): string | undefined => {
    if (selected.size === SUPPLIER_EXPORT_COLUMN_KEYS.length) return undefined;
    return SUPPLIER_EXPORT_COLUMN_KEYS.filter((k) => selected.has(k)).join(",");
};

export function SupplierPrintButton({ printAll, onReport, isReportPending, queryParams, onPopupBlocked, onNoData, title }: Props) {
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

    const runPrint = () => {
        if (onReport) {
            void onReport({ ...queryParams, visibleColumns: deriveVisibleColumns(selected) });
            return;
        }
        printAll.mutate(
            { ...queryParams, visibleColumns: deriveVisibleColumns(selected) },
            {
                onSuccess: (data) => {
                    // Distinguish "nothing matched the filter" from an actual
                    // browser popup block — printSupplierList's boolean return
                    // can't tell them apart, so check the empty case first.
                    if (data.rows.length === 0) {
                        onNoData();
                        return;
                    }
                    const ok = printSupplierList(
                        data.columns,
                        data.rows,
                        `${title} (${data.rows.length} item)`,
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
