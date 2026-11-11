import { useState } from "react";
import { Printer } from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { SplitMenuButton } from "@/components/ui/split-menu-button";
import {
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuCheckboxItem,
    DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import type { ApiClientError } from "@/lib/api";
import type { ResponseFGExportRowsDTO } from "@erp/shared/inventory/fg/fg.schema";
import {
    FG_EXPORT_COLUMN_KEYS,
    FG_EXPORT_COLUMN_LABELS,
    type FGExportColumnKey,
    type QueryFGDTO,
} from "../fg.schema";
import { printFGList } from "./fg-print";

interface Props {
    onReport?: (query: QueryFGDTO) => Promise<void>;
    isReportPending?: boolean;
    printAll: UseMutationResult<ResponseFGExportRowsDTO, ApiClientError, QueryFGDTO>;
    queryParams: QueryFGDTO;
    onPopupBlocked: () => void;
}

const ALL_KEYS = new Set<FGExportColumnKey>(FG_EXPORT_COLUMN_KEYS);

const deriveVisibleColumns = (selected: Set<FGExportColumnKey>): string | undefined => {
    if (selected.size === FG_EXPORT_COLUMN_KEYS.length) return undefined;
    return FG_EXPORT_COLUMN_KEYS.filter((k) => selected.has(k)).join(",");
};

// Print with an optional column picker — mirrors FGExportButton's dropdown,
// same column keys (BE exportRows shares its row-builder with exportCsv), just
// triggers a print-preview window instead of a CSV download.
export function FGPrintButton({ printAll, onReport, isReportPending, queryParams, onPopupBlocked }: Props) {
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

    const runPrint = () => {
        if (onReport) {
            void onReport({ ...queryParams, visibleColumns: deriveVisibleColumns(selected) });
            return;
        }
        printAll.mutate(
            { ...queryParams, visibleColumns: deriveVisibleColumns(selected) },
            {
                onSuccess: (data) => {
                    const ok = printFGList(
                        data.columns,
                        data.rows,
                        `Daftar Finished Goods (${data.rows.length} item)`,
                    );
                    if (!ok) onPopupBlocked();
                },
            },
        );
    };

    const pending = isReportPending ?? printAll.isPending;

    return (
        <SplitMenuButton
            label={pending ? "Memuat..." : "Cetak PDF"}
            shortLabel={pending ? undefined : "Cetak"}
            icon={<Printer aria-hidden="true" />}
            menuLabel="Pilih kolom cetak"
            disabled={pending || noneSelected}
            onAction={runPrint}
        >
            <DropdownMenuLabel className="flex items-center justify-between">
                <span>Kolom Cetak</span>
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
                disabled={pending || noneSelected}
                onSelect={runPrint}
                className="font-bold"
            >
                <Printer className="size-3.5 shrink-0 sm:size-4" />
                Cetak {allSelected ? "semua kolom" : `${selected.size} kolom`}
            </DropdownMenuItem>
        </SplitMenuButton>
    );
}
