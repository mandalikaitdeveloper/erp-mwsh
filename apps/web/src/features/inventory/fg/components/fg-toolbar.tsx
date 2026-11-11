import type { ComponentProps } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, FileSpreadsheet, Plus, RefreshCw, Settings2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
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

type Props = ComponentProps<typeof FGPrintButton> & Pick<ComponentProps<typeof FGExportButton>, "exportCsv"> & {
    onCsvReport?: ComponentProps<typeof FGExportButton>["onReport"];
    onPrintReport?: ComponentProps<typeof FGPrintButton>["onReport"];
    isReportPending?: boolean;
    isFetching: boolean;
    onRefresh: () => void;
    onSync: () => void;
};

export function FGToolbar({ isFetching, onRefresh, onSync, ...props }: Props) {
    return (
        <div role="group" aria-label="Aksi Daftar Produk" className="flex flex-wrap items-center gap-2">
            <Popover>
                <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-1.5">
                        <Settings2 aria-hidden="true" /> Aksi <ChevronDown aria-hidden="true" className="size-3" />
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="flex w-64 flex-col gap-2 p-3 [&>div]:w-full [&>button]:w-full [&>button]:justify-start [&>a]:justify-start [&>span>button]:w-full [&>span>button]:justify-start">
                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                        <p className="px-1 text-xs font-semibold text-muted-foreground">Kelola Data</p>
                        <FGSheetLinkButton />
                        <Button variant="outline" size="sm" onClick={onSync}>
                            <FileSpreadsheet aria-hidden="true" /> Sinkronkan Sheet
                        </Button>
                        <Button variant="outline" size="sm" asChild>
                            <Link to="/inventory/fg/import"><Upload aria-hidden="true" /> Impor Produk</Link>
                        </Button>
                        <div className="border-t border-border" />
                    </Can>
                    <p className="px-1 text-xs font-semibold text-muted-foreground">Unduh dan Cetak</p>
                    <FGPrintButton onReport={props.onPrintReport} isReportPending={props.isReportPending} printAll={props.printAll} queryParams={props.queryParams} onPopupBlocked={props.onPopupBlocked} />
                    <Can perm={PERMISSIONS.inventory.fgRead}>
                        <FGExportButton onReport={props.onCsvReport} isReportPending={props.isReportPending} exportCsv={props.exportCsv} queryParams={props.queryParams} />
                    </Can>
                </PopoverContent>
            </Popover>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="text-muted-foreground" disabled={isFetching} onClick={onRefresh} aria-label={isFetching ? "Memuat Produk" : "Muat Ulang Produk"}>
                        <RefreshCw aria-hidden="true" className={cn("size-4", isFetching && "motion-safe:animate-spin")} />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>Muat ulang produk</TooltipContent>
            </Tooltip>
        </div>
    );
}
