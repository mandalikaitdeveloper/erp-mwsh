import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { cn, formatIdr } from "@/lib/utils";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { LEGACY_ROW_HINT, candidateRowSourceLabel, candidateUnitName, isLegacyFlowRow } from "@/features/purchase/po/candidates/candidates.source";
import { lineItemName, lineSku } from "@/features/purchase/po/po-item-display";
import { PoItemTypeChip } from "@/features/purchase/po/components/po-item-type-chip";
import {
    candidateLineTotal,
    formatCandidateAmount,
    formatCandidateUnitPrice,
    formatRateSourceLabel,
    hasVisiblePrice,
    lockStatusLabel,
    rateForRow,
} from "@/features/purchase/po/candidates/candidates.totals";

type Row = ResponsePurchaseRmCandidateBucketDTO;

interface Props {
    rateSnapshot: ResponseExchangeRateDTO | undefined;
    showDetail: boolean;
    /**
     * Why a legacy row has no Detail button (the PO read key is missing, R37). The column shows this text for a legacy row
     * instead of the button, so the user meets the reason where the old action would be (P1-R1-F5).
     */
    detailReason?: string;
    /** By Work Order id: one RM can have a General, a Prodev, and a Discontinue bucket in the same month. */
    onDetail: (workOrderId: number) => void;
    /** Item ids that have a Prodev or Discontinue bucket in the list. Only they show a source label, under the "Sumber" column (BR11). */
    sourcedItems: ReadonlySet<string>;
    /** Failure note of the last bulk WO approval by Work Order id (wo-single-approval AC25), shown under Status WO. */
    approvalFailures?: ReadonlyMap<number, string>;
    /** The list holds a new-flow row: add the totals columns (approved, allocated, remaining; BR21, A19, AC49). */
    showTotals?: boolean;
}

const header = (label: string) => () => <span className="text-[9px] font-black uppercase">{label}</span>;
const formatQty = (value: number): string => value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

/** The item name; with the source label when the item has a Prodev or Discontinue bucket, so the rows of one item differ for a reader. */
const rowName = (row: Row, sourcedItems: ReadonlySet<string>): string => {
    const source = candidateRowSourceLabel(row, sourcedItems);
    return source === null ? lineItemName(row) : `${lineItemName(row)} · ${source}`;
};

const totalCell = (value: number | undefined, row: Row) => (
    <span className="block text-right font-mono text-sm font-bold tabular-nums text-foreground">
        {value === undefined ? "-" : `${formatQty(value)} ${candidateUnitName(row)}`}
    </span>
);

export const RmCandidateColumns = ({ rateSnapshot, showDetail, detailReason, onDetail, sourcedItems, approvalFailures, showTotals = false }: Props): ColumnDef<Row>[] => [
    {
        id: "sku",
        header: header("SKU"),
        meta: { label: "SKU", getCellClassName: () => "whitespace-nowrap" },
        cell: ({ row }) => <span className="font-mono text-sm font-bold text-foreground">{lineSku(row.original)}</span>,
    },
    {
        id: "item",
        header: header("Nama"),
        meta: { label: "Nama", getCellClassName: () => "whitespace-normal min-w-[200px]" },
        cell: ({ row }) => (
            <span className="text-sm font-bold text-foreground">
                {lineItemName(row.original)}
                <PoItemTypeChip type={row.original.item?.type} />
            </span>
        ),
    },
    ...(sourcedItems.size > 0
        ? [{
            id: "work_order_source",
            meta: { label: "Sumber" },
            header: header("Sumber"),
            cell: ({ row }) => <span className="whitespace-normal text-xs text-foreground">{candidateRowSourceLabel(row.original, sourcedItems) ?? "—"}</span>,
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
                    {formatQty(row.original.work_order_quantity)} {candidateUnitName(row.original) ?? ""}
                </span>
                {row.original.correction?.quantity != null && (
                    <span className="text-[9px] font-semibold text-info">
                        Usulan koreksi: {formatQty(row.original.correction.quantity)} {candidateUnitName(row.original) ?? ""}
                    </span>
                )}
            </div>
        ),
    },
    ...(showTotals
        ? [
            { id: "approved_qty", meta: { label: "Disetujui" }, header: header("Disetujui"), cell: ({ row }) => totalCell(row.original.approved_qty, row.original) },
            { id: "allocated_qty", meta: { label: "Teralokasi" }, header: header("Teralokasi"), cell: ({ row }) => totalCell(row.original.allocated_qty, row.original) },
            { id: "remaining_qty", meta: { label: "Sisa" }, header: header("Sisa"), cell: ({ row }) => totalCell(row.original.remaining_qty, row.original) },
        ] satisfies ColumnDef<Row>[]
        : []),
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
                {hasVisiblePrice(row.original) ? formatCandidateUnitPrice(row.original.unit_price, row.original.currency) : "-"}
            </span>
        ),
    },
    {
        id: "estimate",
        meta: { label: "Estimasi" },
        header: header("Estimasi"),
        cell: ({ row }) => {
            const lineTotal = candidateLineTotal(row.original);
            const { currency } = row.original;
            // A hidden price (null unit_price and currency) shows the standard empty value, like Min. Order.
            if (lineTotal === null || currency === null) {
                return <span className="block text-right font-mono text-sm tabular-nums text-foreground">-</span>;
            }
            const rowRate = rateForRow(row.original, rateSnapshot);
            // No rate number: still say whether the row is locked, so "belum terkunci" never disappears.
            const sub = rowRate
                ? `≈ ${formatIdr(lineTotal * rowRate.rate)} · ${formatRateSourceLabel(rowRate)}`
                : lockStatusLabel(row.original);
            return (
                <div className="flex flex-col text-right">
                    <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                        {formatCandidateAmount(lineTotal, currency)}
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
        cell: ({ row }) => {
            const failure = approvalFailures?.get(row.original.work_order_id);
            return (
                <div className="flex flex-col items-start gap-1">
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
                    {failure !== undefined && <p role="alert" className="max-w-40 whitespace-normal text-[9px] text-destructive">{failure}</p>}
                </div>
            );
        },
    },
    ...(showDetail || detailReason !== undefined
        ? [{
            id: "actions",
            meta: { label: "Aksi" },
            header: header("Aksi"),
            enableHiding: false,
            // A new-flow row is a totals row: no detail sheet, so no WO approve, correction, or "Tambah ke PO" (BR21).
            cell: ({ row }) => !isLegacyFlowRow(row.original) ? null : !showDetail ? (
                <span className="whitespace-normal text-xs text-muted-foreground">{detailReason}</span>
            ) : (
                <div className="flex flex-col items-start gap-1">
                    <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Detail ${rowName(row.original, sourcedItems)}`}
                        onClick={() => onDetail(row.original.work_order_id)}
                    >
                        Detail
                    </Button>
                    {/* A list with a new-flow row has no list-wide hint, so the DRAFT legacy row carries it (P1-R2-F7). */}
                    {showTotals && row.original.work_order_status === "DRAFT" && (
                        <span className="max-w-48 whitespace-normal text-[10px] text-muted-foreground">{LEGACY_ROW_HINT}</span>
                    )}
                </div>
            ),
        } satisfies ColumnDef<Row>]
        : []),
];
