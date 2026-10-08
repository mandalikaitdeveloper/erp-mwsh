import type { ComponentProps, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, FileSpreadsheet, Plus, RefreshCw, Settings2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { FGPrintButton } from "./fg-print-button";
import { FGExportButton } from "./fg-export-button";
import { FGSheetLinkButton } from "./fg-sheet-link-button";

export function FGCreateButton({ onCreate }: { onCreate: () => void }) {
    return (
        <div role="group" aria-label="Tambah produk" className="inline-flex w-full shrink-0 sm:w-auto">
            <Button size="sm" className="h-9 flex-1 rounded-r-none font-bold" onClick={onCreate}>
                <Plus className="size-4" />Tambah FG
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button size="sm" className="h-9 rounded-l-none border-l border-primary-foreground/25 px-2" aria-label="Pilihan tambah FG">
                        <ChevronDown className="size-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuItem onSelect={onCreate} className="items-start">
                        <Plus className="mt-0.5 size-4" />
                        <div><p className="font-semibold">Tambah FG</p><p className="text-xs text-muted-foreground">Isi data produk dan forecast.</p></div>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild className="items-start">
                        <Link to="/inventory/fg/builder">
                            <FileSpreadsheet className="mt-0.5 size-4" />
                            <div><p className="font-semibold">Buat Lengkap</p><p className="text-xs text-muted-foreground">Produk, RM, resep, dan supplier.</p></div>
                        </Link>
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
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
    filter?: ReactNode;
    children?: ReactNode;
};

export function FGToolbar({ isFetching, onRefresh, onSync, ...props }: Props) {
    return (
        <div role="group" aria-label="Alat data Finished Goods" className="flex min-w-0 flex-wrap items-center gap-2 border-l border-border pl-3 [&>div]:min-w-0">
            {props.filter}
            <Popover>
                    <PopoverTrigger asChild>
                        <Button variant="outline" size="sm" className="h-9 gap-1.5 px-3 text-xs font-medium" aria-label="Aksi produk"><Settings2 className="size-3.5" />Aksi<ChevronDown className="size-3" /></Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="flex w-64 flex-col gap-2 p-3 [&>div]:w-full [&>button]:w-full [&>button]:justify-start [&>a]:justify-start [&>span>button]:w-full [&>span>button]:justify-start">
                      <p className="px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Unduh dan cetak</p>
                      <FGPrintButton onReport={props.onPrintReport} isReportPending={props.isReportPending} printAll={props.printAll} queryParams={props.queryParams} onPopupBlocked={props.onPopupBlocked} />
                      <Can perm={PERMISSIONS.inventory.fgRead}>
                        <FGExportButton onReport={props.onCsvReport} isReportPending={props.isReportPending} exportCsv={props.exportCsv} queryParams={props.queryParams} />
                      </Can>
                      <div className="border-t border-border" />
                      <Can perm={PERMISSIONS.inventory.fgWrite}>
                        <p className="px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Kelola data</p>
                        <FGSheetLinkButton />
                        <Button variant="outline" size="sm" className="text-warning" onClick={onSync}><FileSpreadsheet className="size-4" />Sync Sheet</Button>
                        <Button variant="outline" size="sm" asChild><Link to="/inventory/fg/import"><Upload className="size-4" />Import data FG</Link></Button>
                        <div className="border-t border-border" />
                      </Can>
                      <div className="flex flex-col gap-2 [&>button]:justify-start [&>span>button]:w-full [&>span>button]:justify-start">
                        {props.children}
                      </div>
                    </PopoverContent>
                </Popover>
            <Button variant="ghost" size="icon" className="size-9 shrink-0 text-muted-foreground" disabled={isFetching} onClick={onRefresh} aria-label={isFetching ? "Memuat produk" : "Refresh"} title="Refresh">
                <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
            </Button>
        </div>
    );
}
