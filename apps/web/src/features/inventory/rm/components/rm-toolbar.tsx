import type { ComponentProps, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { RMPrintButton } from "./rm-print-button";
import { RMExportButton } from "./rm-export-button";

type Props = ComponentProps<typeof RMPrintButton> & Pick<ComponentProps<typeof RMExportButton>, "exportCsv"> & {
    title: string;
    total?: number;
    selectedCount: number;
    columnSettings?: ReactNode;
    trashAction?: ReactNode;
    selectedReports?: ReactNode;
    othersAction?: ReactNode;
    canManageData?: boolean;
    onClearSelection: () => void;
    onCsvReport?: ComponentProps<typeof RMExportButton>["onReport"];
    onPrintReport?: ComponentProps<typeof RMPrintButton>["onReport"];
    isFetching: boolean;
    onRefresh: () => void;
    onSync: () => void;
};

export function RMToolbar({
    canManageData, onSync, othersAction, selectedReports, onCsvReport, onPrintReport,
    exportCsv, printAll, queryParams, isReportPending, onPopupBlocked, onReport, selectedCount, ...toolbar
}: Props) {
    const isTrashMode = queryParams.trash === true;

    return (
        <ListReportToolbar
            {...toolbar}
            entityLabel="Bahan Baku"
            selectedCount={isTrashMode ? 0 : selectedCount}
            showTableTools={!isTrashMode}
            legacySelectedActions={<>{othersAction}{selectedReports}</>}
            reports={(
                <>
                    <Can perm={PERMISSIONS.inventory.rmRead}>
                        <RMExportButton onReport={onCsvReport} isReportPending={isReportPending}
                            exportCsv={exportCsv} queryParams={queryParams} />
                    </Can>
                    <RMPrintButton onReport={onPrintReport ?? onReport} isReportPending={isReportPending}
                        printAll={printAll} queryParams={queryParams} onPopupBlocked={onPopupBlocked} />
                </>
            )}
            manageData={canManageData && (
                <>
                    <Button variant="ghost" size="sm" className="justify-start" onClick={onSync}>
                        <FileSpreadsheet aria-hidden="true" /> Sinkronkan Sheet
                    </Button>
                    <Button variant="ghost" size="sm" className="justify-start" asChild>
                        <Link to="/inventory/rm/import"><Upload aria-hidden="true" /> Impor Bahan Baku</Link>
                    </Button>
                </>
            )}
        />
    );
}
