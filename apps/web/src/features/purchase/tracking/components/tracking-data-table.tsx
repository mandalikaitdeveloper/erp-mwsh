import type { ReactNode } from "react";
import type { PinPreference } from "@/components/ui/table/column-pinning";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/table/data";
import type { LoadMoreState } from "@/components/ui/table/load-more-status";

export type TrackingDataTableProps<TData> = {
    /** Stable id of the table. */
    tableId: string;
    columns: ColumnDef<TData>[];
    data: TData[];
    /** Stable row identity: the slug of the record. */
    getRowId: (row: TData) => string;
    /** An infinite list: the counter, the fallback button, and the sentinel that loads the next page (BR28). */
    loadMore?: LoadMoreState;
    centerPins?: PinPreference;
    renderToolbar?: (settings: ReactNode) => ReactNode;
    alternateBody?: ReactNode;
};

const noop = () => undefined;

/** Tracking lists opt into fixed columns and a local column menu. The alternate body owns its scroll sentinel. */
export function TrackingDataTable<TData>({ tableId, columns, data, getRowId, loadMore, centerPins, renderToolbar, alternateBody }: TrackingDataTableProps<TData>) {
    return (
        <div>
            <DataTable
                tableId={tableId}
                columns={columns}
                data={data}
                page={1}
                pageSize={Math.max(data.length, 1)}
                total={data.length}
                onPageChange={noop}
                onPageSizeChange={noop}
                getRowId={(row) => getRowId(row)}
                persistState={false}
                enableReorder={false}
                virtualize={false}
                showPagination={false}
                fitContent
                loadMore={alternateBody ? undefined : loadMore}
                centerPins={centerPins}
                alternateBody={alternateBody}
                renderToolbar={renderToolbar ?? (() => null)}
            />
        </div>
    );
}
