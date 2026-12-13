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
};

const noop = () => undefined;

/**
 * The shared DataTable for the tracking screens. A paged list draws `TrackingPager` (it names the list it pages); an
 * infinite list passes `loadMore`. The built-in pager, the column toolbar, the saved column layout and the row
 * virtualization stay off.
 */
export function TrackingDataTable<TData>({ tableId, columns, data, getRowId, loadMore }: TrackingDataTableProps<TData>) {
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
                loadMore={loadMore}
                renderToolbar={() => null}
            />
        </div>
    );
}
