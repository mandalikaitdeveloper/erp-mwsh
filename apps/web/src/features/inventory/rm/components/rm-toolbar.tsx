import type { ComponentProps, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, FileSpreadsheet, RefreshCw, Settings2, Upload } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { RMPrintButton } from "./rm-print-button";
import { RMExportButton } from "./rm-export-button";

type Props = ComponentProps<typeof RMPrintButton> & Pick<ComponentProps<typeof RMExportButton>, "exportCsv"> & {
    onCsvReport?: ComponentProps<typeof RMExportButton>["onReport"];
    onPrintReport?: ComponentProps<typeof RMPrintButton>["onReport"];
    isReportPending?: boolean;
    isFetching: boolean;
    onRefresh: () => void;
    onSync: () => void;
    filter: ReactNode;
    children: ReactNode;
};

export function RMToolbar({ isFetching, onRefresh, onSync, filter, children, ...props }: Props) {
    return (
        <div role="group" aria-label="Alat data Raw Materials" className="flex min-w-0 flex-wrap items-center gap-2 sm:border-l sm:border-border sm:pl-3">
            {filter}
            <Popover>
                <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" className="h-9 gap-1.5 px-3 text-xs font-medium" aria-label="Aksi bahan baku">
                        <Settings2 className="size-3.5" />Aksi<ChevronDown className="size-3" />
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="flex w-64 flex-col gap-2 p-3 [&>div]:w-full [&>button]:w-full [&>button]:justify-start [&>span>button]:w-full [&>span>button]:justify-start">
                    <p className="px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Unduh dan cetak</p>
                    <RMPrintButton onReport={props.onPrintReport} isReportPending={props.isReportPending} printAll={props.printAll} queryParams={props.queryParams} onPopupBlocked={props.onPopupBlocked} />
                    <Can perm={PERMISSIONS.inventory.rmRead}>
                        <RMExportButton onReport={props.onCsvReport} isReportPending={props.isReportPending} exportCsv={props.exportCsv} queryParams={props.queryParams} />
                    </Can>
                    <div className="border-t border-border" />
                    <Can perm={PERMISSIONS.inventory.rmWrite}>
                        <p className="px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Kelola data</p>
                        <Button variant="outline" size="sm" className="text-warning" onClick={onSync}><FileSpreadsheet className="size-4" />Sync Sheet</Button>
                        <Button variant="outline" size="sm" asChild><Link to="/inventory/rm/import"><Upload className="size-4" />Import data RM</Link></Button>
                        <div className="border-t border-border" />
                    </Can>
                    {children}
                </PopoverContent>
            </Popover>
            <Button variant="ghost" size="icon" className="size-9 shrink-0 text-muted-foreground" disabled={isFetching} onClick={onRefresh} aria-label="Refresh" title="Refresh">
                <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
            </Button>
        </div>
    );
}
