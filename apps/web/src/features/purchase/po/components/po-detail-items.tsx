import { Fragment, useState, type ReactNode } from "react";
import { ArrowLeftRight, ChevronDown, Package } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatCurrencyAmount, formatIdr, formatQuantity, formatUnitPrice } from "@/lib/utils";
import { leadTimeText } from "../po-arrival-segment-text";
import { PO_REVISION_LINE_MARKER, recommendationRevisionLineSlugs } from "../po-blocker-text";
import { poDetailDate } from "../po-detail-date";
import { itemUnitEquivalent, lineItemName, lineSku, lineUnitName } from "../po-item-display";
import { usePurchaseOrderProdevSources } from "../use.po";
import type { PurchaseOrderPanelRequest } from "./po-action-panels";
import { PurchaseOrderArrivalSegments } from "./po-arrival-segments";
import { PoItemTypeChip } from "./po-item-type-chip";
import { manualMarker, priorityText, PurchaseOrderLinesTable } from "./po-lines-table";
import { PurchaseOrderProdevNote } from "./po-prodev-note";

type Props = {
    po: ResponsePurchaseOrderDTO;
    corrected: { lineSlugs: string[]; chargeIndexes: number[] };
    /** The account may edit a draft of this category. UX only: the backend checks the key and the status. */
    canEdit: boolean;
    /** Opens the side panel "Ubah Supplier" on one line. Without it the rows have no action. */
    onOpenPanel?: (request: PurchaseOrderPanelRequest) => void;
};

// With the column "Aksi", each column gets its own width, so no amount breaks inside its digits between `md` and `xl`.
const ACTION_WIDTHS = ["w-[25%]", "w-[12%]", "w-[15%]", "w-[13%]", "w-[19%]"] as const;

const LABELS = ["Item", "Estimasi Tiba", "Jumlah Pesan", "Harga Satuan", "Subtotal"] as const;
const LABELS_COMPACT = ["Item", "Estimasi Tiba", "Jumlah Pesan", "Qty Manual", "Harga Satuan", "Subtotal"] as const;
const COMPACT_WIDTHS = ["w-[32%]", "w-[11%]", "w-[13%]", "w-[19%]", "w-[11%]", "w-[14%]"] as const;
type ValueLabel = Exclude<(typeof LABELS_COMPACT)[number], "Item">;

function Value({ label, children }: { label: ValueLabel; children: ReactNode }) {
    return <TableCell className={cn("flex justify-between gap-2 px-0 py-1 text-right text-sm tabular-nums whitespace-normal md:table-cell md:px-3 md:py-4 xl:px-5",
        label === "Subtotal" && "font-semibold max-md:mt-1 max-md:border-t max-md:pt-2", label === "Estimasi Tiba" && "md:text-center")}>
        <span aria-hidden className="text-left font-normal text-muted-foreground md:hidden">{label}</span>
        <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
    </TableCell>;
}

/** The compact item table: the section "Item PO" of the detail, and the open row of the PO list. */
export function PurchaseOrderItemsSummary({ po, corrected, canEdit, onOpenPanel, label = "Item PO", compact = false, showArrival = false }: Props & {
    label?: string;
    /** The PO detail only (po-eta-lead-time ui.md): the lead time and the segment strip of each line. */
    showArrival?: boolean;
    /** The open row of the PO list: short rows and the column "Qty Manual". The detail shows that column in "Lihat Rincian". */
    compact?: boolean;
}) {
    const items = po.items ?? [];
    // Only a DRAFT may change its supplier; the server refuses every other status.
    const canChangeSupplier = canEdit && onOpenPanel !== undefined && po.status === "DRAFT";
    const sources = usePurchaseOrderProdevSources([items.map((line) => line.slug)]);
    const revisions = recommendationRevisionLineSlugs(po.blockers);
    const labels = compact ? LABELS_COMPACT : LABELS;
    return <Table aria-label={label} className={cn("max-md:block md:table-fixed",
        canChangeSupplier && "md:[&_:is(td,th):not(:first-child,:last-child)]:px-2 xl:[&_:is(td,th):not(:first-child,:last-child)]:px-3")}>
        <TableHeader className="bg-background max-md:sr-only">
            <TableRow>{labels.map((label, index) => (
                <TableHead key={label} scope="col" className={cn("h-11 px-3 text-xs font-semibold tracking-normal whitespace-normal normal-case xl:px-5 xl:text-[13px]",
                    index === 1 ? "text-center" : index > 1 && "text-right",
                    compact ? cn("h-8 py-1! xl:text-xs", COMPACT_WIDTHS[index]) : canChangeSupplier ? ACTION_WIDTHS[index] : index === 0 && "w-[28%] xl:w-[34%]")}>{label}</TableHead>
            ))}
                {canChangeSupplier && <TableHead scope="col" className="h-11 w-[16%] px-3 text-right text-xs font-semibold tracking-normal normal-case xl:px-5 xl:text-[13px]">Aksi</TableHead>}
            </TableRow>
        </TableHeader>
        <TableBody className="max-md:block">
            {items.map((line) => {
                const detail = po.line_details?.[line.slug];
                const reason = po.item_extras?.[line.slug]?.manual_reason;
                const marker = detail && manualMarker(detail, line.manual_qty);
                const leadTime = showArrival ? leadTimeText(line.lead_time_days) : null;
                const segments = showArrival ? line.arrival_segments : null;
                const strip = segments && <PurchaseOrderArrivalSegments segments={segments} itemName={lineItemName(line)} />;
                return <Fragment key={line.slug}>
                <TableRow className={cn("max-md:block max-md:p-4", strip && "md:border-b-0")}>
                    <TableCell className="flex items-center gap-3 px-0 pt-0 pb-3 text-sm whitespace-normal md:table-cell md:px-3 md:py-4 xl:px-5">
                        <div className="flex items-center gap-3">
                            {!compact && <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-primary md:max-xl:hidden"><Package className="size-5" aria-hidden /></span>}
                            <div className="min-w-0 [overflow-wrap:anywhere]">
                                <span className="font-semibold">{lineItemName(line)}</span><PoItemTypeChip type={line.item?.type} />
                                <span className={cn("text-xs font-medium text-muted-foreground", compact ? "ml-2" : "mt-0.5 block")}>{lineSku(line)}</span>
                                {detail && (po.priority_summary === "MIXED" || detail.priority_origin === "WORK_ORDER") &&
                                    <span className="block text-xs">{priorityText(detail)}</span>}
                                {marker && (po.source !== "MANUAL" || detail?.allocated_qty !== null) &&
                                    <span className="block text-xs text-muted-foreground">{marker}</span>}
                                {corrected.lineSlugs.includes(line.slug) && <span className="block text-xs text-warning">Dikoreksi</span>}
                                {revisions.has(line.slug) && <span className="block text-xs text-warning">{PO_REVISION_LINE_MARKER}</span>}
                                {reason && <span className="block text-xs text-muted-foreground">Catatan qty: {reason}</span>}
                                <PurchaseOrderProdevNote projections={sources.get(line.slug)} />
                            </div>
                        </div>
                    </TableCell>
                    <Value label="Estimasi Tiba">
                        {line.estimated_arrival_date ? poDetailDate(line.estimated_arrival_date) : "—"}
                        {leadTime && <span className="block text-xs text-muted-foreground">{leadTime}</span>}
                    </Value>
                    {/* The phone card shows the strip between "Estimasi Tiba" and "Jumlah Pesan"; `md` and up use the row below. */}
                    {strip && <TableCell className="block px-0 py-2 whitespace-normal md:hidden">{strip}</TableCell>}
                    <Value label="Jumlah Pesan">
                        {formatQuantity(line.ordered_qty)} {lineUnitName(line)}
                        {itemUnitEquivalent(line) && <span className="block text-xs text-muted-foreground">{itemUnitEquivalent(line)}</span>}
                        {po.status !== "DRAFT" && po.status !== "PENDING_APPROVAL" && (
                            <span className="mt-1 block text-xs text-muted-foreground">
                                <span className="block">Dibatalkan {formatQuantity(line.cancelled_qty)}</span>
                                <span className="block font-semibold">Open {formatQuantity(line.open_qty)}</span>
                            </span>
                        )}
                        {detail?.above_allocation && <span role="status" className="block text-xs text-warning">Qty melebihi kebutuhan WO</span>}
                    </Value>
                    {compact && (
                        <Value label="Qty Manual">
                            {formatQuantity(line.manual_qty)} {lineUnitName(line)}
                            {!reason && line.manual_qty > 0 && line.manual_reason && <span className="block text-xs text-muted-foreground">{line.manual_reason}</span>}
                        </Value>
                    )}
                    <Value label="Harga Satuan">{formatUnitPrice(line.unit_price, po.currency)}</Value>
                    <Value label="Subtotal">
                        {formatCurrencyAmount(line.line_total, po.currency)}
                        {po.currency !== "IDR" && <span className="block text-xs font-normal text-muted-foreground">{formatIdr(line.line_total_idr)}</span>}
                    </Value>
                    {canChangeSupplier && (
                        <TableCell className="flex justify-end px-0 pt-3 pb-0 whitespace-normal md:table-cell md:px-3 md:py-4 md:text-right xl:px-5">
                            <Button
                                type="button" variant="outline" size="sm" className="h-auto min-h-9 text-center whitespace-normal max-md:w-full"
                                onClick={(event) => onOpenPanel({ kind: "move", slug: po.slug, lines: [line.slug], opener: event.currentTarget })}
                            >
                                <ArrowLeftRight aria-hidden className="size-4 md:max-xl:hidden" />
                                <span>Ubah Supplier <span className="sr-only">{lineItemName(line)}</span></span>
                            </Button>
                        </TableCell>
                    )}
                </TableRow>
                {strip && (
                    <TableRow className="max-md:hidden">
                        <TableCell colSpan={labels.length + (canChangeSupplier ? 1 : 0)} className="px-3 pt-0 pb-4 whitespace-normal xl:px-5">{strip}</TableCell>
                    </TableRow>
                )}
                </Fragment>;
            })}
        </TableBody>
    </Table>;
}

export function PoDetailItems({ po, corrected, canEdit, onOpenPanel }: Props) {
    const [expanded, setExpanded] = useState(false);
    const items = po.items ?? [];
    return <Card className="gap-0 py-0 shadow-none">
        <div className="flex flex-wrap items-center gap-2 border-b border-muted px-4 py-2 md:px-5">
            <CardTitle role="heading" aria-level={2} className="text-base font-semibold md:text-lg">Item PO</CardTitle>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-primary">{items.length}</span>
            {items.length > 0 && <Button type="button" variant="ghost" size="sm" aria-expanded={expanded} aria-controls="po-line-content"
                className="ml-auto h-10 px-0 text-[13px] text-primary hover:bg-transparent hover:underline" onClick={() => setExpanded(!expanded)}>
                {expanded ? "Tutup Rincian" : "Lihat Rincian"} <ChevronDown aria-hidden className={expanded ? "rotate-180" : ""} />
            </Button>}
        </div>
        <div id="po-line-content" className="@container/lines min-w-0">
            {!items.length ? <p className="p-5 text-sm text-muted-foreground">Belum ada item PO.</p> : expanded ?
                <PurchaseOrderLinesTable items={items} currency={po.currency} totals={po} charges={po.charges} corrected={corrected}
                    itemExtras={po.item_extras} recommendationLines={po.recommendation_lines} lineDetails={po.line_details}
                    revisionLineSlugs={recommendationRevisionLineSlugs(po.blockers)} showArrival />
                    : <PurchaseOrderItemsSummary po={po} corrected={corrected} canEdit={canEdit} onOpenPanel={onOpenPanel} showArrival />}
        </div>
    </Card>;
}
