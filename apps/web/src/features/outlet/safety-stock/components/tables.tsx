import { useMemo } from "react";
import { DataTable } from "@/components/ui/table/data";
import type {
    OutletSafetyStockDetailRowDTO,
    OutletSafetyStockSummaryRowDTO,
    OutletSafetyStockWeekDTO,
} from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { createDetailColumns, createSummaryColumns } from "./columns";

export function DetailTable({
    rows,
    weeks,
    page,
    pageSize,
    total,
    onPageChange,
    onPageSizeChange,
}: {
    rows: OutletSafetyStockDetailRowDTO[];
    weeks: OutletSafetyStockWeekDTO[];
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (pageSize: number) => void;
}) {
    const columns = useMemo(() => createDetailColumns(weeks), [weeks]);

    return (
        <DataTable
            tableId="outlet-safety-stock-detail"
            columns={columns}
            data={rows}
            page={page}
            pageSize={pageSize}
            total={total}
            pageLength={[10, 25, 50, 100]}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            getRowId={(row) => `${row.outlet_code}|${row.product_code}`}
            enableReorder={false}
            persistState={false}
            stickyFirstColumn
        />
    );
}

export function SummaryTable({
    rows,
    page,
    pageSize,
    total,
    onPageChange,
    onPageSizeChange,
}: {
    rows: OutletSafetyStockSummaryRowDTO[];
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (pageSize: number) => void;
}) {
    const columns = useMemo(() => createSummaryColumns(), []);

    return (
        <DataTable
            tableId="outlet-safety-stock-summary"
            columns={columns}
            data={rows}
            page={page}
            pageSize={pageSize}
            total={total}
            pageLength={[10, 25, 50, 100]}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            getRowId={(row) => row.product_code}
            enableReorder={false}
            persistState={false}
        />
    );
}
