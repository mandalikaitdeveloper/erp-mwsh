import { useId, type ComponentProps, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Download, Ellipsis, FileSpreadsheet, Plus, RefreshCw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, formatNumber } from "@/lib/utils";
import { FGPrintButton } from "./fg-print-button";
import { FGExportButton } from "./fg-export-button";
import { FGSheetLinkButton } from "./fg-sheet-link-button";

export function FGCreateButton({ onCreate }: { onCreate: () => void }) {
    return (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button size="sm" className="h-9" onClick={onCreate}>
                <Plus aria-hidden="true" /> Tambah Produk
            </Button>
            <Button asChild size="sm" variant="outline" className="h-9">
                <Link to="/inventory/fg/builder">
                    <FileSpreadsheet aria-hidden="true" /> Buat Lengkap
                </Link>
            </Button>
        </div>
    );
}

type OthersAction = {
    value?: boolean | "mixed";
    selectedOnPage: number;
    busy: boolean;
    onChange: (value: boolean) => void;
};

type Props = ComponentProps<typeof FGPrintButton> & Pick<ComponentProps<typeof FGExportButton>, "exportCsv"> & {
    title: string;
    total?: number;
    selectedCount: number;
    columnSettings?: ReactNode;
    statusAction?: ReactNode;
    trashAction?: ReactNode;
    selectedReports?: ReactNode;
    others?: OthersAction;
    canManageData?: boolean;
    onClearSelection: () => void;
    onCsvReport?: ComponentProps<typeof FGExportButton>["onReport"];
    onPrintReport?: ComponentProps<typeof FGPrintButton>["onReport"];
    isFetching: boolean;
    onRefresh: () => void;
    onSync: () => void;
};

function OthersToggle({ value, selectedOnPage, selectedCount, busy, onChange }: OthersAction & { selectedCount: number }) {
    const id = useId();
    const hintId = `${id}-scope`;
    const scopeHint = selectedOnPage === 0
        ? "Pilih produk di halaman ini."
        : selectedOnPage < selectedCount ? `${formatNumber(selectedOnPage)} di halaman ini` : undefined;
    const disabled = busy || value === undefined;

    return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1" aria-busy={busy}>
            {value === "mixed" ? (
                <div role="group" aria-label="Others" aria-describedby={scopeHint ? hintId : undefined}
                    className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold">Others</span>
                    <span className="text-xs text-muted-foreground">Campuran</span>
                    <div className="inline-flex items-center rounded-md border border-border bg-muted p-0.5">
                        <Button variant="ghost" size="xs" aria-label="Others Aktif" disabled={disabled} onClick={() => onChange(true)}>
                            Aktif
                        </Button>
                        <Button variant="ghost" size="xs" aria-label="Others Nonaktif" disabled={disabled} onClick={() => onChange(false)}>
                            Nonaktif
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="flex items-center gap-2">
                    <Label htmlFor={id} className="text-xs font-semibold">Others</Label>
                    <Switch id={id} checked={value === true} disabled={disabled}
                        aria-describedby={scopeHint ? hintId : undefined} onCheckedChange={onChange} />
                </div>
            )}
            {scopeHint && <span id={hintId} className="text-xs text-muted-foreground">{scopeHint}</span>}
        </div>
    );
}

export function FGToolbar({
    title, total, selectedCount, columnSettings, statusAction, trashAction, selectedReports, others,
    canManageData, onClearSelection, isFetching, onRefresh, onSync, ...props
}: Props) {
    return (
        <div role="group" aria-label="Toolbar Daftar Produk" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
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
                            {statusAction}
                            {others && <OthersToggle {...others} selectedCount={selectedCount} />}
                        </>
                    )}
                </div>
            </div>

            <div role="group" aria-label="Alat Tabel" className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {trashAction}
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon" className="hidden text-muted-foreground xl:inline-flex"
                            disabled={isFetching} onClick={onRefresh} aria-label={isFetching ? "Memuat Produk" : "Muat Ulang Produk"}>
                            <RefreshCw aria-hidden="true" className={cn("size-4", isFetching && "motion-safe:animate-spin")} />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Muat ulang produk</TooltipContent>
                </Tooltip>
                {columnSettings}
                <Popover>
                    <PopoverTrigger asChild>
                        <Button variant="outline" size="sm" className="gap-1 px-2 sm:gap-2 sm:px-3">
                            <Download aria-hidden="true" className="hidden sm:block" /> Ekspor <ChevronDown aria-hidden="true" className="size-3" />
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" aria-label="Ekspor dan Cetak Produk" className="grid w-64 gap-3 p-3">
                        {selectedCount > 0 && (
                            <div role="group" aria-label="Baris Terpilih" className="grid gap-2 border-b border-border pb-3 [&>div>button]:w-full [&>div>button]:justify-start">
                                <p className="text-xs font-semibold text-muted-foreground">Baris Terpilih ({formatNumber(selectedCount)})</p>
                                {selectedReports}
                            </div>
                        )}
                        <div role="group" aria-label="Semua Hasil Filter" className="grid gap-2">
                            <p className="text-xs font-semibold text-muted-foreground">Semua Hasil Filter</p>
                            <Can perm={PERMISSIONS.inventory.fgRead}>
                                <FGExportButton onReport={props.onCsvReport} isReportPending={props.isReportPending}
                                    exportCsv={props.exportCsv} queryParams={props.queryParams} />
                            </Can>
                            <FGPrintButton onReport={props.onPrintReport} isReportPending={props.isReportPending}
                                printAll={props.printAll} queryParams={props.queryParams} onPopupBlocked={props.onPopupBlocked} />
                        </div>
                    </PopoverContent>
                </Popover>
                <Popover>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <PopoverTrigger asChild>
                                <Button variant="outline" size="sm" aria-label="Lainnya"
                                    className={cn("px-2 sm:px-3", !canManageData && "xl:hidden")}>
                                    <Ellipsis aria-hidden="true" /> <span className="hidden sm:inline">Lainnya</span>
                                </Button>
                            </PopoverTrigger>
                        </TooltipTrigger>
                        <TooltipContent>Aksi lainnya</TooltipContent>
                    </Tooltip>
                    <PopoverContent align="end" aria-label="Aksi Lainnya" className="grid w-52 gap-2 p-2">
                        <div className="grid gap-1 xl:hidden">
                            <Button variant="ghost" size="sm" className="justify-start" disabled={isFetching} onClick={onRefresh}>
                                <RefreshCw aria-hidden="true" /> Muat Ulang Produk
                            </Button>
                        </div>
                        {canManageData && (
                            <div className="grid gap-1 [&>a]:justify-start [&>span>button]:w-full [&>span>button]:justify-start">
                                <p className="px-3 text-xs font-semibold text-muted-foreground">Kelola Data</p>
                                <FGSheetLinkButton />
                                <Button variant="ghost" size="sm" className="justify-start" onClick={onSync}>
                                    <FileSpreadsheet aria-hidden="true" /> Sinkronkan Sheet
                                </Button>
                                <Button variant="ghost" size="sm" className="justify-start" asChild>
                                    <Link to="/inventory/fg/import"><Upload aria-hidden="true" /> Impor Produk</Link>
                                </Button>
                            </div>
                        )}
                    </PopoverContent>
                </Popover>
            </div>
        </div>
    );
}
