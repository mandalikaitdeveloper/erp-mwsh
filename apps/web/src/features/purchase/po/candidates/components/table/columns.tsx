import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { cn, formatIdr } from "@/lib/utils";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import { candidateBulkCandidate } from "../../candidates.bulk";
import type { BulkApproveColumnState } from "@/features/purchase/po/candidates/candidates.bulk";
import { BulkApproveRowCheckbox, BulkApproveSelectAll } from "@/features/purchase/po/candidates/components/bulk-approve";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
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
    onDetail: (rmSlug: string) => void;
    scope: PurchaseOrderCategoryDTO;
    /** Bulk Work Order approve (AC24, AC25). Omit it and the table has no checkbox column. */
    bulk?: BulkApproveColumnState;
}

const header = (label: string) => () => <span className="text-[9px] font-black uppercase">{label}</span>;
const formatQty = (value: number): string => value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

export const RmCandidateColumns = ({ rateSnapshot, showDetail, onDetail, scope, bulk }: Props): ColumnDef<Row>[] => [
    ...(bulk
        ? [{
            // Not "select": DataTable reserves that id for its own row-selection column.
            id: "bulk_approve",
            header: () => <BulkApproveSelectAll state={bulk} />,
            enableHiding: false,
            cell: ({ row }) => (
                <BulkApproveRowCheckbox candidate={candidateBulkCandidate(row.original, scope)} rowLabel={row.original.rm_name} state={bulk} />
            ),
        } satisfies ColumnDef<Row>]
        : []),
    {
        id: "rm",
        header: header("Bahan Baku / Barcode"),
        meta: { getCellClassName: () => "whitespace-normal min-w-[200px]" },
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{row.original.rm_name}</span>
                <span className="font-mono text-[9px] text-muted-foreground">{row.original.rm_code ?? "-"}</span>
            </div>
        ),
    },
    {
        id: "supplier",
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
        header: header("Min. Order"),
        cell: ({ row }) => (
            <span className="block text-right font-mono text-sm tabular-nums text-foreground">
                {row.original.min_buy != null ? formatQty(row.original.min_buy) : "-"}
            </span>
        ),
    },
    {
        id: "unit_price",
        header: header("Harga/Unit"),
        cell: ({ row }) => (
            <span className="block text-right font-mono text-sm tabular-nums text-foreground">
                {formatCandidateUnitPrice(row.original.unit_price, row.original.currency)}
            </span>
        ),
    },
    {
        id: "estimate",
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
            header: header("Aksi"),
            enableHiding: false,
            cell: ({ row }) => (
                <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Detail ${row.original.rm_name}`}
                    onClick={() => onDetail(row.original.rm_slug)}
                >
                    Detail
                </Button>
            ),
        } satisfies ColumnDef<Row>]
        : []),
];
