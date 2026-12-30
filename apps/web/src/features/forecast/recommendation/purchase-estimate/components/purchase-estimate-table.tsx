import type { ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type {
    ResponseRecommendationPurchaseEstimateDTO,
    ResponseRecommendationPurchaseEstimateRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { ReportButtons } from "@/components/ui/table/report-buttons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatIdr } from "@/lib/utils";
import {
    NO_PRICE_TEXT,
    asCurrency,
    formatEstimateRateLabel,
    formatQty,
    money,
    purchaseEstimateMissingRateText,
} from "../purchase-estimate-print";
import { PURCHASE_ESTIMATE_COLUMNS, type PurchaseEstimateColumnKey } from "../purchase-estimate.csv";
import { formatEstimateUnitPrice } from "../purchase-estimate.format";
import { purchaseEstimateBlockedReason } from "../purchase-estimate.state";

// The table and its toolbar (ui.md U8–U10). The table shows every row of the unit in the order of the server: no sort, no
// filter, no paging, no selection (FU06, U9). The cells format the server amounts and compute nothing (FD09).

type Row = ResponseRecommendationPurchaseEstimateRowDTO;

const EMPTY_CELL = "-";
const NUMBER_CELL = "text-right tabular-nums";

const renderCell = (row: Row, key: PurchaseEstimateColumnKey): ReactNode => {
    switch (key) {
        case "sku":
            return <span className="font-bold text-foreground">{row.sku}</span>;
        case "name":
            return row.name;
        case "supplier_name":
            return row.supplier_name ?? EMPTY_CELL;
        case "quantity":
            return `${formatQty(row.quantity)} ${row.unit_name}`;
        case "allocated_qty":
            return formatQty(row.allocated_qty);
        case "remaining_qty":
            return formatQty(row.remaining_qty);
        case "min_buy":
            return row.min_buy === null ? EMPTY_CELL : formatQty(row.min_buy);
        case "unit_price": {
            const currency = asCurrency(row.currency);
            return row.unit_price === null || currency === null ? NO_PRICE_TEXT : formatEstimateUnitPrice(row.unit_price, currency);
        }
        case "estimate":
            return row.estimate === null || row.currency === null ? EMPTY_CELL : money(row.estimate, row.currency);
        case "idr_value": {
            if (row.idr_value !== null) {
                const rate = row.rate && row.currency && row.currency !== "IDR" ? `1 ${row.currency} = ${formatIdr(row.rate.value)} · ${formatEstimateRateLabel(row.rate)}` : null;
                return (
                    <>
                        {formatIdr(row.idr_value)}
                        {rate && <span className="block text-[10px] font-normal text-muted-foreground">{rate}</span>}
                    </>
                );
            }
            // A priced foreign row without a rate (BR5, AC7).
            const missingRate = row.estimate !== null && row.currency !== null && row.currency !== "IDR";
            return (
                <>
                    {EMPTY_CELL}
                    {missingRate && <span className="block text-[10px] font-normal text-warning">{purchaseEstimateMissingRateText([row.currency ?? ""])}</span>}
                </>
            );
        }
    }
};

const COLUMNS: ColumnDef<Row>[] = PURCHASE_ESTIMATE_COLUMNS.map((column): ColumnDef<Row> => ({
    id: column.key,
    header: column.label,
    meta: {
        label: column.label,
        headerClassName: column.numeric ? "text-right" : undefined,
        getCellClassName: () => (column.numeric ? NUMBER_CELL : ""),
    },
    // The identifier is the first column and stays (DS-G02).
    enableHiding: column.key !== "sku",
    cell: ({ row }) => renderCell(row.original, column.key),
}));

const noop = () => undefined;

function ReportActions({ reason, onCsv, onPrint }: { reason: string | null; onCsv: () => void; onPrint: () => void }) {
    const buttons = <ReportButtons selectedCount={0} isPending={false} disabled={reason !== null} onCsv={onCsv} onPrint={onPrint} />;
    if (reason === null) return buttons;
    // A disabled button takes no pointer or focus event, so the focusable wrapper carries the reason (DS-B02).
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span tabIndex={0} className="inline-flex items-center gap-1.5 sm:gap-2">{buttons}</span>
            </TooltipTrigger>
            <TooltipContent>{reason}</TooltipContent>
        </Tooltip>
    );
}

export function PurchaseEstimateTable({ data, isFetching, onRefresh, onVisibleKeysChange, onCsv, onPrint }: {
    data: ResponseRecommendationPurchaseEstimateDTO;
    isFetching: boolean;
    onRefresh: () => void;
    onVisibleKeysChange: (keys: PurchaseEstimateColumnKey[]) => void;
    onCsv: () => void;
    onPrint: () => void;
}) {
    const reason = purchaseEstimateBlockedReason(data);
    const toolbar = (columnSettings: ReactNode) => (
        <ListReportToolbar
            entityLabel="Estimasi"
            title="WO Disetujui"
            total={data.rows.length}
            selectedCount={0}
            columnSettings={columnSettings}
            reports={<ReportActions reason={reason} onCsv={onCsv} onPrint={onPrint} />}
            isFetching={isFetching}
            onClearSelection={noop}
            onRefresh={onRefresh}
        />
    );

    if (data.rows.length === 0) {
        return (
            <div className="flex flex-col gap-4">
                {toolbar(null)}
                <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{reason}</div>
            </div>
        );
    }
    return (
        <DataTable
            tableId="forecast-purchase-estimate"
            columns={COLUMNS}
            data={data.rows}
            page={1}
            pageSize={data.rows.length}
            total={data.rows.length}
            onPageChange={noop}
            onPageSizeChange={noop}
            showPagination={false}
            virtualize={false}
            getRowId={(row) => String(row.work_order_id)}
            renderToolbar={toolbar}
            onVisibleColumnIdsChange={(ids) => onVisibleKeysChange(ids.filter((id): id is PurchaseEstimateColumnKey => PURCHASE_ESTIMATE_COLUMNS.some((column) => column.key === id)))}
        />
    );
}
