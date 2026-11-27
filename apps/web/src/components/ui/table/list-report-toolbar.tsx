import type { ReactNode } from "react";
import { ChevronDown, Download, Ellipsis, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, formatNumber } from "@/lib/utils";

interface Props {
    entityLabel: string;
    title: string;
    total?: number;
    selectedCount: number;
    columnSettings?: ReactNode;
    selectedActions?: ReactNode;
    selectedReports?: ReactNode;
    allReports: ReactNode;
    manageData?: ReactNode;
    trashAction?: ReactNode;
    /** Options that apply to both export scopes, shown after the scope groups. */
    exportOptions?: ReactNode;
    /** Label of the routine reload. Defaults to "Muat Ulang" with the entity label. */
    reloadLabel?: string;
    showTableTools?: boolean;
    isFetching: boolean;
    onClearSelection: () => void;
    onRefresh: () => void;
}

export function ListReportToolbar({
    entityLabel, title, total, selectedCount, columnSettings, selectedActions, selectedReports,
    allReports, manageData, trashAction, exportOptions, reloadLabel, showTableTools = true, isFetching,
    onClearSelection, onRefresh,
}: Props) {
    const reloadText = reloadLabel ?? `Muat Ulang ${entityLabel}`;
    return (
        <div role="group" aria-label={`Toolbar Daftar ${entityLabel}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h2 className="text-sm font-semibold text-foreground">
                    {title}
                    {!!total && <span className="ml-2 font-normal tabular-nums text-muted-foreground">({formatNumber(total)})</span>}
                </h2>
                <div role={selectedCount > 0 ? "group" : undefined}
                    aria-label={selectedCount > 0 ? "Aksi Baris Terpilih" : undefined}
                    className={cn("flex flex-wrap items-center gap-2", selectedCount > 0 && "sm:border-l sm:border-border sm:pl-4")}>
                    <span aria-live="polite" className="text-xs font-semibold tabular-nums text-primary">
                        {selectedCount > 0 && `${formatNumber(selectedCount)} terpilih`}
                    </span>
                    {selectedCount > 0 && (
                        <>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="ghost" size="xs" className="size-7 p-0 text-muted-foreground"
                                        aria-label="Batalkan Pilihan" onClick={onClearSelection}>
                                        <X aria-hidden="true" className="size-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>Batalkan pilihan</TooltipContent>
                            </Tooltip>
                            {selectedActions}
                        </>
                    )}
                </div>
            </div>

            <div
                role={showTableTools ? "group" : undefined}
                aria-label={showTableTools ? "Alat Tabel" : undefined}
                className="flex flex-wrap items-center gap-1.5 sm:gap-2"
            >
                {showTableTools && (
                    <>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="hidden text-muted-foreground xl:inline-flex"
                                    disabled={isFetching} onClick={onRefresh} aria-label={isFetching ? `Memuat ${entityLabel}` : reloadText}>
                                    <RefreshCw aria-hidden="true" className={cn("size-4", isFetching && "motion-safe:animate-spin")} />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>Muat ulang {entityLabel.toLowerCase()}</TooltipContent>
                        </Tooltip>
                        {columnSettings}
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" size="sm" className="gap-1 px-2 sm:gap-2 sm:px-3">
                                    <Download aria-hidden="true" className="hidden sm:block" /> Ekspor <ChevronDown aria-hidden="true" className="size-3" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" aria-label={`Ekspor dan Cetak ${entityLabel}`} className="grid w-64 gap-3 p-3">
                                {selectedCount > 0 && (
                                    <div role="group" aria-label="Baris Terpilih" className="grid gap-2 border-b border-border pb-3 [&>div>button]:w-full [&>div>button]:justify-start">
                                        <p className="text-xs font-semibold text-muted-foreground">Baris Terpilih ({formatNumber(selectedCount)})</p>
                                        {selectedReports}
                                    </div>
                                )}
                                <div role="group" aria-label="Semua Hasil Filter" className="grid gap-2">
                                    <p className="text-xs font-semibold text-muted-foreground">Semua Hasil Filter</p>
                                    {allReports}
                                </div>
                                {exportOptions}
                            </PopoverContent>
                        </Popover>
                        <Popover>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" size="sm" aria-label="Lainnya"
                                            className={cn("px-2 sm:px-3", !manageData && "xl:hidden")}>
                                            <Ellipsis aria-hidden="true" /> <span className="hidden sm:inline">Lainnya</span>
                                        </Button>
                                    </PopoverTrigger>
                                </TooltipTrigger>
                                <TooltipContent>Aksi lainnya</TooltipContent>
                            </Tooltip>
                            <PopoverContent align="end" aria-label="Aksi Lainnya" className="grid w-52 gap-2 p-2">
                                <div className="grid gap-1 xl:hidden">
                                    <Button variant="ghost" size="sm" className="justify-start" disabled={isFetching} onClick={onRefresh}>
                                        <RefreshCw aria-hidden="true" /> {reloadText}
                                    </Button>
                                </div>
                                {manageData && (
                                    <div className="grid gap-1 [&>a]:justify-start [&>span>button]:w-full [&>span>button]:justify-start">
                                        <p className="px-3 text-xs font-semibold text-muted-foreground">Kelola Data</p>
                                        {manageData}
                                    </div>
                                )}
                            </PopoverContent>
                        </Popover>
                    </>
                )}
                {trashAction && (
                    <div role="group" aria-label="Aksi Sampah"
                        className={showTableTools ? "sm:border-l sm:border-border sm:pl-2" : undefined}>
                        {trashAction}
                    </div>
                )}
            </div>
        </div>
    );
}
