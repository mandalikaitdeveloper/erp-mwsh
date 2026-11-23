import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/table/data";

export type TrackingDataTableProps<TData> = {
    /** Stable id of the table. */
    tableId: string;
    columns: ColumnDef<TData>[];
    data: TData[];
    /** Stable row identity: the slug of the record. */
    getRowId: (row: TData) => string;
};

const noop = () => undefined;

/**
 * The shared DataTable for the tracking screens. Paging is server-side and drawn by `TrackingPager` (it names the list
 * it pages), so the built-in pager, the column toolbar, the saved column layout and the row virtualization stay off:
 * every table holds one page of at most 100 rows.
 */
export function TrackingDataTable<TData>({ tableId, columns, data, getRowId }: TrackingDataTableProps<TData>) {
    return (
        <div className="[&_.min-h-56]:min-h-0">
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
                renderToolbar={() => null}
            />
        </div>
    );
}
