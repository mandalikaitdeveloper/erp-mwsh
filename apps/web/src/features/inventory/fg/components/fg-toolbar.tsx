import type { ComponentProps, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { FileSpreadsheet, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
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
    title: string;
    total?: number;
    selectedCount: number;
    columnSettings?: ReactNode;
    statusAction?: ReactNode;
    trashAction?: ReactNode;
    selectedReports?: ReactNode;
    othersAction?: ReactNode;
    canManageData?: boolean;
    onClearSelection: () => void;
    onCsvReport?: ComponentProps<typeof FGExportButton>["onReport"];
    onPrintReport?: ComponentProps<typeof FGPrintButton>["onReport"];
    isFetching: boolean;
    onRefresh: () => void;
    onSync: () => void;
};

export function FGToolbar({
    canManageData, onSync, statusAction, othersAction, selectedReports, onCsvReport, onPrintReport,
    exportCsv, printAll, queryParams, isReportPending, onPopupBlocked, onReport, selectedCount, ...toolbar
}: Props) {
    const isTrashMode = queryParams.trash === true;

    return (
        <ListReportToolbar
            {...toolbar}
            entityLabel="Produk"
            selectedCount={isTrashMode ? 0 : selectedCount}
            showTableTools={!isTrashMode}
            legacySelectedActions={<>{statusAction}{othersAction}{selectedReports}</>}
            reports={(
                <>
                    <Can perm={PERMISSIONS.inventory.fgRead}>
                        <FGExportButton onReport={onCsvReport} isReportPending={isReportPending}
                            exportCsv={exportCsv} queryParams={queryParams} />
                    </Can>
                    <FGPrintButton onReport={onPrintReport ?? onReport} isReportPending={isReportPending}
                        printAll={printAll} queryParams={queryParams} onPopupBlocked={onPopupBlocked} />
                </>
            )}
            manageData={canManageData && (
                <>
                    <FGSheetLinkButton />
                    <Button variant="ghost" size="sm" className="justify-start" onClick={onSync}>
                        <FileSpreadsheet aria-hidden="true" /> Sinkronkan Sheet
                    </Button>
                    <Button variant="ghost" size="sm" className="justify-start" asChild>
                        <Link to="/inventory/fg/import"><Upload aria-hidden="true" /> Impor Produk</Link>
                    </Button>
                </>
            )}
        />
    );
}
