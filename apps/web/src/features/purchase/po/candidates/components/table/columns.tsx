import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { cn, formatIdr } from "@/lib/utils";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import { candidateBulkCandidate, type BulkApproveColumnState } from "@/features/purchase/po/candidates/candidates.bulk";
import { BulkApproveRowCheckbox, BulkApproveSelectAll } from "@/features/purchase/po/candidates/components/bulk-approve";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { candidateRowSourceLabel } from "../../candidates.source";
import {
    candidateLineTotal,
    formatCandidateAmount,
    formatCandidateUnitPrice,
    formatRateSourceLabel,
    lockStatusLabel,
    rateForRow,
} from "../../candidates.totals";

type Row = ResponsePurchaseRmCandidateBucketDTO;

interface Props {
    rateSnapshot: ResponseExchangeRateDTO | undefined;
    showDetail: boolean;
    /** By Work Order id: one RM can have a General, a Prodev, and a Discontinue bucket in the same month. */
    onDetail: (workOrderId: number) => void;
    scope: PurchaseOrderCategoryDTO;
    /** RM that have a Prodev or Discontinue bucket in the list. Only they show a source label, under the "Sumber" column (BR11). */
    sourcedRms: ReadonlySet<string>;
    /** Bulk Work Order approve (AC24, AC25). Omit it and the table has no checkbox column. */
    bulk?: BulkApproveColumnState;
}

const header = (label: string) => () => <span className="text-[9px] font-black uppercase">{label}</span>;
const formatQty = (value: number): string => value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

/** The RM name; with the source label when the RM has a Prodev or Discontinue bucket, so the rows of one RM differ for a reader. */
const rowName = (row: Row, sourcedRms: ReadonlySet<string>): string => {
    const source = candidateRowSourceLabel(row, sourcedRms);
    return source === null ? row.rm_name : `${row.rm_name} · ${source}`;
};

export const RmCandidateColumns = ({ rateSnapshot, showDetail, onDetail, scope, sourcedRms, bulk }: Props): ColumnDef<Row>[] => [
    ...(bulk
        ? [{
            // Not "select": DataTable reserves that id for its own row-selection column.
            id: "bulk_approve",
            meta: { label: "Pilih Approve" },
            header: () => <BulkApproveSelectAll state={bulk} />,
            enableHiding: false,
            cell: ({ row }) => (
                <BulkApproveRowCheckbox candidate={candidateBulkCandidate(row.original, scope)} rowLabel={rowName(row.original, sourcedRms)} state={bulk} />
            ),
        } satisfies ColumnDef<Row>]
        : []),
    {
        id: "rm",
        header: header("Bahan Baku / Barcode"),
        meta: { label: "Bahan Baku / Barcode", getCellClassName: () => "whitespace-normal min-w-[200px]" },
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{row.original.rm_name}</span>
                <span className="font-mono text-[9px] text-muted-foreground">{row.original.rm_code ?? "-"}</span>
            </div>
        ),
    },
    ...(sourcedRms.size > 0
        ? [{
            id: "work_order_source",
            meta: { label: "Sumber" },
            header: header("Sumber"),
            cell: ({ row }) => <span className="whitespace-normal text-xs text-foreground">{candidateRowSourceLabel(row.original, sourcedRms) ?? "—"}</span>,
        } satisfies ColumnDef<Row>]
        : []),
    {
        id: "supplier",
        meta: { label: "Supplier" },
        header: header("Supplier"),
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm text-foreground">{row.original.supplier_name}</span>
                <span className="text-[9px] text-muted-foreground">{row.original.source}</span>
            </div>
        ),
    },
    {
        id: "work_order_quantity",
        meta: { label: "Kuantitas WO" },
        header: header("Kuantitas WO"),
        cell: ({ row }) => (
            <div className="flex flex-col text-right">
                <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                    {formatQty(row.original.work_order_quantity)} {row.original.uom ?? ""}
                </span>
                {row.original.correction?.quantity != null && (
                    <span className="text-[9px] font-semibold text-info">
                        Usulan koreksi: {formatQty(row.original.correction.quantity)} {row.original.uom ?? ""}
                    </span>
                )}
            </div>
        ),
    },
    {
        id: "min_buy",
        meta: { label: "Min. Order" },
        header: header("Min. Order"),
        cell: ({ row }) => (
            <span className="block text-right font-mono text-sm tabular-nums text-foreground">
                {row.original.min_buy != null ? formatQty(row.original.min_buy) : "-"}
            </span>
        ),
    },
    {
        id: "unit_price",
        meta: { label: "Harga/Unit" },
        header: header("Harga/Unit"),
        cell: ({ row }) => (
            <span className="block text-right font-mono text-sm tabular-nums text-foreground">
                {formatCandidateUnitPrice(row.original.unit_price, row.original.currency)}
            </span>
        ),
    },
    {
        id: "estimate",
        meta: { label: "Estimasi" },
        header: header("Estimasi"),
        cell: ({ row }) => {
            const lineTotal = candidateLineTotal(row.original);
            const rowRate = rateForRow(row.original, rateSnapshot);
            // No rate number: still say whether the row is locked, so "belum terkunci" never disappears.
            const sub = rowRate
                ? `≈ ${formatIdr(lineTotal * rowRate.rate)} · ${formatRateSourceLabel(rowRate)}`
                : lockStatusLabel(row.original);
            return (
                <div className="flex flex-col text-right">
                    <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                        {formatCandidateAmount(lineTotal, row.original.currency)}
                    </span>
                    {sub && <span className="text-[9px] text-muted-foreground">{sub}</span>}
                </div>
            );
        },
    },
    {
        id: "work_order_status",
        meta: { label: "Status WO" },
        header: header("Status WO"),
        cell: ({ row }) => (
            <span
                className={cn(
                    "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                    row.original.work_order_status === "APPROVED"
                        ? "border-success/25 bg-success/10 text-success"
                        : "border-warning/25 bg-warning/10 text-warning",
                )}
            >
                {row.original.work_order_status}
            </span>
        ),
    },
    ...(showDetail
        ? [{
            id: "actions",
            meta: { label: "Aksi" },
            header: header("Aksi"),
            enableHiding: false,
            cell: ({ row }) => (
                <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Detail ${rowName(row.original, sourcedRms)}`}
                    onClick={() => onDetail(row.original.work_order_id)}
                >
                    Detail
                </Button>
            ),
        } satisfies ColumnDef<Row>]
        : []),
];
