import type { ReactNode } from "react";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { formatNumber } from "@/lib/utils";

interface Props {
    total: number | undefined;
    selectedCount: number;
    columnSettings?: ReactNode;
    /** "CSV Terpilih", in the "Baris Terpilih" group of the Ekspor popover. */
    selectedReports?: ReactNode;
    /** "Export hasil filter" and "Print hasil filter". */
    allReports: ReactNode;
    isFetching: boolean;
    onClearSelection: () => void;
    onRefresh: () => void;
}

/** The table toolbar of DS-B02: the result count at the left; refresh, column settings, and export at the right. */
export function SalesAnalyticsToolbar({ total, selectedCount, ...toolbar }: Props) {
    return (
        <ListReportToolbar
            {...toolbar}
            entityLabel="Sales Analytics"
            title={total === undefined ? "FG" : `${formatNumber(total)} FG`}
            selectedCount={selectedCount}
        />
    );
}
