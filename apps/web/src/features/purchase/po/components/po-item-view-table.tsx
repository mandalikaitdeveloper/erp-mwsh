import { type ReactNode, useCallback, useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { useNarrowViewport } from "@/hooks/use-narrow-viewport";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { PurchaseOrderListDetailLink } from "./po-list-detail-link";
import { PO_LIST_TABLE_CLASS } from "./po-list-table-style";
import { DataTable } from "@/components/ui/table/data";
import type { LoadMoreState } from "@/components/ui/table/load-more-status";
import { usePermissions } from "@/features/auth/use.permissions";
import { cn, formatCalendarDate, formatCurrencyAmount, formatIdr, formatQuantity, formatUnitPrice } from "@/lib/utils";
import { PO_LINES_PAGE_SIZE } from "../po.queries";
import { usePurchaseOrderProdevSources } from "../use.po";
import { formatPoNumberLabel } from "../po-number-label";
import { ARRIVAL_BASIS_LABELS } from "../po-arrival-segment-text";
import { getPurchaseOrderLineGroups } from "../po-line-groups";
import { itemUnitEquivalent, lineItemName, lineSku, lineUnitName } from "../po-item-display";
import { PoItemTypeChip } from "./po-item-type-chip";
import { PurchaseOrderProdevNote } from "./po-prodev-note";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

type Row = ResponsePurchaseOrderLineDTO;

const ITEM_PINS = { left: ["po_number", "sku"], right: ["actions"] };

function poNumber(row: Row, canRead: boolean) {
    const label = formatPoNumberLabel(row.po);
    return (
        <div className="flex min-w-0 flex-col items-start whitespace-normal font-bold uppercase [overflow-wrap:anywhere] lg:min-w-34 lg:max-w-40">
            {canRead ? (
                <Link to="/purchase/po/$slug" params={{ slug: row.po.slug }} className="flex items-center text-info hover:underline max-lg:min-h-11">
                    {label}
                </Link>
            ) : label}
            {row.continues_from_previous && <Badge variant="outline" className="text-muted-foreground">Lanjutan</Badge>}
        </div>
    );
}

function supplier({ po }: Row) {
    return (
        <div className="min-w-0 whitespace-normal [overflow-wrap:anywhere] lg:min-w-24 lg:max-w-52">
            <p className="font-bold">{po.supplier.name}</p>
            <p className="text-[11px] text-muted-foreground">{po.supplier.code}</p>
        </div>
    );
}

function qty(value: number | undefined, highlight = false) {
    return <span className={cn("block text-right font-bold tabular-nums", highlight && "text-info")}>{formatQuantity(value)}</span>;
}

function ordered({ line }: Row) {
    const equivalent = itemUnitEquivalent(line);
    return (
        <>
            {qty(line.ordered_qty)}
            {equivalent && <span className="block text-right text-[11px] text-muted-foreground">{equivalent}</span>}
        </>
    );
}

function amount({ line, po }: Row) {
    return (
        <div className="text-right tabular-nums">
            <span className="font-bold">{formatCurrencyAmount(line.line_total, po.currency)}</span>
            {po.currency !== "IDR" && <span className="block text-[11px] text-muted-foreground">{formatIdr(line.line_total_idr)}</span>}
        </div>
    );
}

// po-eta-lead-time BR13: the list read computes no segments, so the date is the global estimate.
const eta = ({ line }: Row) => line.estimated_arrival_date ? (
    <div>
        <span className="block">{formatCalendarDate(new Date(line.estimated_arrival_date))}</span>
        <span className="block text-[11px] text-muted-foreground">{ARRIVAL_BASIS_LABELS.GLOBAL}</span>
    </div>
) : "—";

// The table and cards show the same supplier and QC quantities.
const quantities = [
    { id: "ordered_qty", header: "Pesan", value: ordered },
    { id: "net_received_qty", header: "Diterima", value: ({ line }: Row) => qty(line.net_received_qty) },
    { id: "open_qty", header: "Open", value: ({ line }: Row) => qty(line.open_qty, true) },
    { id: "eta", header: "Estimasi Tiba", value: eta },
];
const details = [
    { id: "in_qc_qty", header: "Sedang Diperiksa", value: ({ line }: Row) => qty(line.qc?.in_qc_qty) },
    { id: "supplier_open_qty", header: "Belum Dikirim", value: ({ line }: Row) => qty(line.qc?.supplier_open_qty ?? line.open_qty, true) },
    { id: "missing_qty", header: "Qty Kurang", value: ({ line }: Row) => qty(line.missing_qty) },
    { id: "cancelled_qty", header: "Dibatalkan", value: ({ line }: Row) => qty(line.cancelled_qty) },
    { id: "unit_price", header: "Harga Satuan", value: ({ line, po }: Row) => formatUnitPrice(line.unit_price, po.currency) },
    { id: "line_total", header: "Total Baris", value: amount },
];

export function PurchaseOrderItemViewTable({
    rows,
    total,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
    loadMore,
    renderToolbar,
    cardFooter,
}: {
    rows: Row[];
    total: number;
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    loadMore?: LoadMoreState;
    cardFooter?: ReactNode;
    renderToolbar?: (settings: ReactNode) => ReactNode;
}) {
    const narrow = useNarrowViewport();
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

    const canRead = useCallback((row: Row) => hasAll(purchaseCapabilityPermissions(row.po.category, "read")), [hasAll]);
    const itemName = useCallback(({ line }: Row) => (
        <div className="whitespace-normal [overflow-wrap:anywhere] lg:min-w-40 lg:max-w-56">
            <span className="font-bold">{lineItemName(line)}<PoItemTypeChip type={line.item?.type} /></span>
            <PurchaseOrderProdevNote projections={prodevSources.get(line.slug)} />
        </div>
    ), [prodevSources]);

    const columns = useMemo<ColumnDef<Row>[]>(() => {
        const isStart = (row: Row) => groups.get(row.line.slug)?.isGroupStart;
        return [
            {
                id: "po_number",
                header: "Nomor PO",
                enableHiding: false,
                enablePinning: false,
                cell: ({ row }) => isStart(row.original) ? poNumber(row.original, canRead(row.original)) : null,
            },
            {
                id: "sku",
                header: "SKU",
                enableHiding: false,
                enablePinning: false,
                cell: ({ row }) => <span className="block min-w-16 max-w-28 whitespace-normal font-bold [overflow-wrap:anywhere]">{lineSku(row.original.line)}</span>,
            },
            { id: "item_name", header: "Nama", cell: ({ row }) => itemName(row.original) },
            { id: "unit", header: "Satuan", cell: ({ row }) => lineUnitName(row.original.line) },
            { id: "supplier", header: "Supplier", cell: ({ row }) => isStart(row.original) ? supplier(row.original) : null },
            ...[...quantities, ...details].map(({ id, header, value }): ColumnDef<Row> => ({
                id, header,
                cell: ({ row }) => <div className="text-right tabular-nums">{value(row.original)}</div>,
            })),
            {
                id: "po_date",
                header: "Tanggal PO",
                cell: ({ row }) => isStart(row.original) ? formatCalendarDate(new Date(row.original.po.po_date)) : null,
            },
            {
                id: "status",
                header: "Status",
                cell: ({ row }) => isStart(row.original) ? <PurchaseOrderStatusBadge status={row.original.po.status} /> : null,
            },
            {
                id: "notes",
                header: "Catatan",
                cell: ({ row }) => <span className="block min-w-44 max-w-52 whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">{row.original.line.notes || "—"}</span>,
            },
            {
                id: "actions",
                header: "Detail",
                enableHiding: false,
                enablePinning: false,
                meta: { headerClassName: "w-14 [&_div]:justify-center" },
                cell: ({ row }) => isStart(row.original) && canRead(row.original) ? <PurchaseOrderListDetailLink po={row.original.po} /> : null,
            },
        ];
    }, [groups, canRead, itemName]);

    const last = rows.at(-1);
    const continuation = last?.continues_on_next && (
        <p className="text-xs text-muted-foreground">PO {formatPoNumberLabel(last.po)} berlanjut di halaman berikutnya.</p>
    );

    if (narrow) {
        const cards: Row[][] = [];
        for (const row of rows) {
            const current = cards.at(-1);
            if (!current || groups.get(row.line.slug)?.isGroupStart) cards.push([row]);
            else current.push(row);
        }
        return (
            <div className="grid gap-3 text-xs [overflow-wrap:anywhere]">
                {cards.map((items) => {
                    const first = items[0];
                    const readable = canRead(first);
                    return (
                        <article key={first.line.slug} className="min-w-0 rounded-md border bg-card px-3 pt-1 sm:px-4">
                            <div className="flex min-h-11 items-center gap-2">
                                {poNumber(first, readable)}
                                <div className="ml-auto flex shrink-0 items-center">
                                    <PurchaseOrderStatusBadge status={first.po.status} />
                                    {readable && <div className="-mr-3"><PurchaseOrderListDetailLink po={first.po} /></div>}
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 pb-2">
                                {supplier(first)}
                                <span className="shrink-0 text-muted-foreground">Tanggal PO · {formatCalendarDate(new Date(first.po.po_date))}</span>
                            </div>
                            {items.map((item) => (
                                <div key={item.line.slug} className="border-t pt-3">
                                    <div className="grid items-start gap-2 sm:grid-cols-[2fr_3fr]">
                                        <div>
                                            <div className="flex justify-between gap-2 text-muted-foreground">
                                                <span>{lineSku(item.line)}</span>
                                                <span>{lineUnitName(item.line)}</span>
                                            </div>
                                            {itemName(item)}
                                        </div>
                                        <dl className="grid grid-cols-2 gap-2 text-right tabular-nums sm:grid-cols-4">
                                            {quantities.map(({ id, header, value }) => (
                                                <div key={id}>
                                                    <dt className="text-[11px] text-muted-foreground">{header}</dt>
                                                    <dd>{value(item)}</dd>
                                                </div>
                                            ))}
                                        </dl>
                                    </div>
                                    <Collapsible>
                                        <CollapsibleTrigger asChild>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                className="group -ml-2 h-11 gap-1 px-2 text-xs font-semibold text-info"
                                                aria-label={`Rincian item ${lineSku(item.line)}`}
                                            >
                                                <ChevronDown aria-hidden className="size-4 group-data-[state=open]:rotate-180" />
                                                Rincian item
                                            </Button>
                                        </CollapsibleTrigger>
                                        <CollapsibleContent>
                                            <dl className="grid gap-2 pb-3 sm:grid-cols-2 sm:gap-x-6">
                                                {details.map(({ id, header, value }) => (
                                                    <div key={id} className="flex justify-between gap-2">
                                                        <dt className="text-muted-foreground">{header}</dt>
                                                        <dd className="text-right tabular-nums">{value(item)}</dd>
                                                    </div>
                                                ))}
                                                <div className="sm:col-span-2">
                                                    <dt className="text-muted-foreground">Catatan</dt>
                                                    <dd>{item.line.notes || "—"}</dd>
                                                </div>
                                            </dl>
                                        </CollapsibleContent>
                                    </Collapsible>
                                </div>
                            ))}
                        </article>
                    );
                })}
                {continuation}
                {cardFooter}
            </div>
        );
    }

    return (
        <div className={PO_LIST_TABLE_CLASS}>
            <DataTable
                tableId="purchase-po-item-view"
                centerPins={ITEM_PINS}
                fitContent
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
            {continuation}
        </div>
    );
}
