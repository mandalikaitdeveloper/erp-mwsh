import { type ReactNode, useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import type { LoadMoreState } from "@/components/ui/table/load-more-status";
import { usePermissions } from "@/features/auth/use.permissions";
import { cn, formatCurrencyAmount, formatIdr, formatUnitPrice } from "@/lib/utils";
import { PO_LINES_PAGE_SIZE } from "../po.queries";
import { usePurchaseOrderProdevSources } from "../use.po";
import { formatPoNumberLabel } from "../po-number-label";
import { getPurchaseOrderLineGroups } from "../po-line-groups";
import { itemUnitEquivalent, lineItemName, lineSku, lineUnitName } from "../po-item-display";
import { PoItemTypeChip } from "./po-item-type-chip";
import { PurchaseOrderProdevNote } from "./po-prodev-note";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

type Row = ResponsePurchaseOrderLineDTO;

const formatDate = (value: Date | null): string => (value ? value.toLocaleDateString("id-ID") : "—");
const qty = (value: number, tone = "text-foreground") => <span className={cn("block text-right font-mono text-sm font-bold tabular-nums", tone)}>{value}</span>;

export function PurchaseOrderItemViewTable({
    rows,
    total,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
    loadMore,
    renderToolbar,
}: {
    rows: Row[];
    total: number;
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    loadMore?: LoadMoreState;
    renderToolbar?: (settings: ReactNode) => ReactNode;
}) {
    const { hasAll } = usePermissions();
    const groups = useMemo(() => getPurchaseOrderLineGroups(rows), [rows]);
    // The rows come from the lines feed, 25 per fetched page: one lookup per page, by `line.slug` (BR11).
    const prodevPages = useMemo(
        () =>
            Array.from({ length: Math.ceil(rows.length / PO_LINES_PAGE_SIZE) }, (_, index) =>
                rows.slice(index * PO_LINES_PAGE_SIZE, (index + 1) * PO_LINES_PAGE_SIZE).map((row) => row.line.slug),
            ),
        [rows],
    );
    const prodevSources = usePurchaseOrderProdevSources(prodevPages);

    const columns = useMemo<ColumnDef<Row>[]>(() => {
        const isStart = (row: Row): boolean => groups.get(row.line.slug)?.isGroupStart ?? true;
        const canRead = (row: Row): boolean => hasAll(purchaseCapabilityPermissions(row.po.category, "read"));
        const base: ColumnDef<Row>[] = [
            {
                id: "po_number",
                header: "Nomor",
                cell: ({ row }) => isStart(row.original) ? (
                    <div className="flex flex-col items-start gap-1">
                        {canRead(row.original) ? (
                            <Link to="/purchase/po/$slug" params={{ slug: row.original.po.slug }} className="font-mono text-sm font-bold text-info hover:underline">
                                {formatPoNumberLabel(row.original.po)}
                            </Link>
                        ) : <span className="font-mono text-sm font-bold text-foreground">{formatPoNumberLabel(row.original.po)}</span>}
                        {row.original.continues_from_previous && (
                            <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-bold text-muted-foreground">Lanjutan</Badge>
                        )}
                    </div>
                ) : null,
            },
            {
                id: "supplier",
                header: "Supplier",
                cell: ({ row }) => isStart(row.original) ? (
                    <div className="flex flex-col">
                        <span className="text-sm font-bold text-foreground">{row.original.po.supplier.name}</span>
                        <span className="text-[9px] text-muted-foreground">{row.original.po.supplier.code}</span>
                    </div>
                ) : null,
            },
            {
                id: "po_date",
                header: "Tanggal PO",
                cell: ({ row }) => isStart(row.original)
                    ? <span className="text-[9px] font-semibold text-muted-foreground">{formatDate(row.original.po.po_date)}</span>
                    : null,
            },
            {
                id: "status",
                header: "Status",
                cell: ({ row }) => isStart(row.original) ? <PurchaseOrderStatusBadge status={row.original.po.status} /> : null,
            },
            {
                id: "sku",
                header: "SKU",
                cell: ({ row }) => <span className="font-mono text-xs font-bold text-foreground">{lineSku(row.original.line)}</span>,
            },
            {
                id: "item_name",
                header: "Nama",
                cell: ({ row }) => (
                    <div className="flex min-w-40 flex-col">
                        <span className="text-sm font-bold text-foreground">{lineItemName(row.original.line)}<PoItemTypeChip type={row.original.line.item?.type} /></span>
                        <PurchaseOrderProdevNote projections={prodevSources.get(row.original.line.slug)} />
                    </div>
                ),
            },
            { id: "unit", header: "Satuan", cell: ({ row }) => <span className="text-xs text-foreground">{lineUnitName(row.original.line)}</span> },
            {
                id: "ordered_qty",
                header: "Pesan",
                cell: ({ row }) => {
                    const equivalent = itemUnitEquivalent(row.original.line);
                    return <>{qty(row.original.line.ordered_qty)}{equivalent && <span className="block text-right text-[10px] text-muted-foreground">{equivalent}</span>}</>;
                },
            },
            { id: "net_received_qty", header: "Diterima", cell: ({ row }) => qty(row.original.line.net_received_qty) },
            { id: "missing_qty", header: "Qty Kurang", cell: ({ row }) => qty(row.original.line.missing_qty) },
            { id: "cancelled_qty", header: "Dibatalkan", cell: ({ row }) => qty(row.original.line.cancelled_qty) },
            { id: "open_qty", header: "Open", cell: ({ row }) => qty(row.original.line.open_qty, "text-info") },
            // QC custody and supplier remainder stay separate: sampling does not reopen supplier quantity.
            { id: "in_qc_qty", header: "Sedang Diperiksa", cell: ({ row }) => row.original.line.qc ? qty(row.original.line.qc.in_qc_qty) : <span className="text-xs text-muted-foreground">—</span> },
            {
                id: "supplier_open_qty",
                header: "Belum Dikirim",
                cell: ({ row }) => qty(row.original.line.qc?.supplier_open_qty ?? row.original.line.open_qty, "text-info"),
            },
            {
                id: "unit_price",
                header: "Harga Satuan",
                cell: ({ row }) => (
                    <span className="block text-right font-mono text-sm tabular-nums text-foreground">{formatUnitPrice(row.original.line.unit_price, row.original.po.currency)}</span>
                ),
            },
            {
                id: "line_total",
                header: "Total Baris",
                cell: ({ row }) => (
                    <div>
                        <span className="block text-right font-mono text-sm font-bold tabular-nums text-foreground">{formatCurrencyAmount(row.original.line.line_total, row.original.po.currency)}</span>
                        {row.original.po.currency !== "IDR" && (
                            <span className="block text-[10px] text-muted-foreground">{formatIdr(row.original.line.line_total_idr)}</span>
                        )}
                    </div>
                ),
            },
            {
                id: "eta",
                header: "Estimasi Tiba",
                cell: ({ row }) => (
                    <span className="text-[9px] font-semibold text-muted-foreground">
                        {formatDate(row.original.line.estimated_arrival_date)}
                    </span>
                ),
            },
            {
                id: "notes",
                header: "Catatan",
                cell: ({ row }) => row.original.line.notes
                    ? <span title={row.original.line.notes} className="block max-w-48 truncate text-xs text-muted-foreground">{row.original.line.notes}</span>
                    : <span className="text-xs text-muted-foreground">—</span>,
            },
            {
                id: "actions",
                meta: { label: "Aksi" },
                header: "",
                cell: ({ row }) => isStart(row.original) && canRead(row.original) ? (
                    <div className="flex justify-end">
                        <Link to="/purchase/po/$slug" params={{ slug: row.original.po.slug }}>
                            <Button variant="outline" size="sm" className="h-7 border-border px-2 py-0 text-[10px] font-black uppercase text-foreground hover:bg-muted">
                                <Eye className="mr-1 h-3.5 w-3.5" /> Detail
                            </Button>
                        </Link>
                    </div>
                ) : null,
            },
        ];
        return base.map((column) => ({
            ...column,
            meta: {
                ...column.meta,
                getCellClassName: (row: Row) => cn(
                    "align-top",
                    groups.get(row.line.slug)?.tone,
                    groups.get(row.line.slug)?.isGroupStart && "border-t border-border",
                ),
            },
        }));
    }, [groups, hasAll, prodevSources]);

    const last = rows.at(-1);
    return (
        <div className="space-y-2">
            <DataTable
                tableId="purchase-po-item-view"
                renderToolbar={renderToolbar}
                showPagination={false}
                columns={columns}
                data={rows}
                page={page}
                pageSize={pageSize}
                total={total}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
                loadMore={loadMore}
                getRowId={(row) => row.line.slug}
            />
            {last?.continues_on_next && (
                <p className="text-xs text-muted-foreground">PO {formatPoNumberLabel(last.po)} berlanjut di halaman berikutnya.</p>
            )}
        </div>
    );
}
