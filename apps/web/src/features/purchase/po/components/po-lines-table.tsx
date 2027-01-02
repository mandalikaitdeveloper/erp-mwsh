import { Fragment } from "react";
import { cn, formatCurrencyAmount, formatIdr, formatQuantity, formatUnitPrice } from "@/lib/utils";
import { usePurchaseOrderProdevSources } from "../use.po";
import { arrivalEstimate } from "../po-arrival-estimate";
import { PurchaseOrderArrivalDate, PurchaseOrderArrivalSegments, PurchaseOrderArrivalToggle, useArrivalStrips } from "./po-arrival-segments";
import { PurchaseOrderProdevNote } from "./po-prodev-note";
import { formatDeduction } from "../po-discount";
import { itemUnitEquivalent, lineItemName, lineSku, lineUnitName } from "../po-item-display";
import { PoItemTypeChip } from "./po-item-type-chip";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "../po.labels";
import { sourceUnitText } from "../po-source-unit-text";
import { PO_REVISION_LINE_MARKER } from "../po-blocker-text";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderChargeResponseDTO } from "@erp/shared/purchase/po/po.schema";

type PurchaseOrderLinesTableProps = {
    items: ResponsePurchaseOrderDTO["items"];
    currency: ResponsePurchaseOrderDTO["currency"];
    totals: {
        ordered_qty: number;
        net_received_qty: number;
        missing_qty: number;
        cancelled_qty: number;
        open_qty: number;
        total_amount: number;
        total_amount_idr: number;
        subtotal_amount: number;
        subtotal_amount_idr: number;
        supplier_payable_amount: number;
        supplier_payable_amount_idr: number;
    };
    charges?: PurchaseOrderChargeResponseDTO[];
    /** Rows carrying an active approver correction. */
    corrected?: { lineSlugs: string[]; chargeIndexes: number[] };
    /** Per-line extras keyed by item slug (manual-quantity reason). */
    itemExtras?: ResponsePurchaseOrderDTO["item_extras"];
    /** Source unit and Priority snapshot per line slug (BR22). The column "Sumber" shows only when the map holds a line. */
    recommendationLines?: ResponsePurchaseOrderDTO["recommendation_lines"];
    /** Priority, its origin, the allocated quantity, and the above-allocation flag per line slug (BR3, BR4, BR6, BR19). */
    lineDetails?: ResponsePurchaseOrderDTO["line_details"];
    /** Slugs of the lines that hold a WO of a unit in revision: each shows the marker (transaction-control BR15, AC21). */
    revisionLineSlugs?: ReadonlySet<string>;
    /** The PO detail only (po-eta-lead-time ui.md): one arrival estimate and the segment strip of each line. */
    showArrival?: boolean;
};

type LineDetail = NonNullable<ResponsePurchaseOrderDTO["line_details"]>[string];

/** The Priority of a line, with its origin when a Work Order sets it (BR4); a manual line shows its own marker instead. */
export const priorityText = (detail: LineDetail): string =>
    detail.priority_origin === "WORK_ORDER" ? `${RM_WORK_ORDER_PRIORITY_LABELS[detail.priority]} · Work Order` : RM_WORK_ORDER_PRIORITY_LABELS[detail.priority];

/** BR3: "Manual" on a line without allocation, "Manual <qty>" on a WO line that holds a manual quantity. */
export const manualMarker = (detail: LineDetail, manualQty: number): string | null => {
    if (detail.allocated_qty === null) return "Manual";
    return manualQty > 0 ? `Manual ${formatQuantity(manualQty)}` : null;
};

// The `Table*` defaults differ from this dense table: these classes keep its header and footer cells.
const HEAD_CLASS = "h-auto px-3 py-2.5 text-[10px] font-semibold tracking-wide whitespace-normal";
const LABEL_CELL_CLASS = "px-3 py-2.5 text-right text-[10px] font-black uppercase tracking-widest whitespace-normal text-muted-foreground";
const SUM_CELL_CLASS = "px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums whitespace-normal";

export function PurchaseOrderLinesTable({
    items,
    currency,
    totals, charges = [], corrected, itemExtras, recommendationLines, lineDetails, revisionLineSlugs, showArrival = false,
}: PurchaseOrderLinesTableProps) {
    const showSource = recommendationLines !== undefined && Object.keys(recommendationLines).length > 0;
    const columnCount = 12 + (currency !== "IDR" ? 1 : 0) + (showSource ? 1 : 0);
    // One cell after the last column of a footer row keeps the footer under the same columns.
    const sourceFill = showSource ? <TableCell className="p-0" /> : null;
    const strips = useArrivalStrips();
    // One lookup for all lines of the PO, by `items[].slug` (BR11).
    const prodevSources = usePurchaseOrderProdevSources([(items ?? []).map((item) => item.slug)]);
    const indexed = charges.map((charge, index) => ({ charge, index }));
    const supplierCharges = indexed.filter(({ charge }) => charge.billed_by !== "THIRD_PARTY");
    const thirdPartyCharges = indexed.filter(({ charge }) => charge.billed_by === "THIRD_PARTY");
    const chargeRow = (charge: PurchaseOrderChargeResponseDTO, chargeIndex: number) => {
        const thirdParty = charge.billed_by === "THIRD_PARTY";
        // The amount of a discount row is positive on the wire; the screen shows a deduction (po-discount BR2, N6).
        const discount = charge.treatment === "DISCOUNT";
        const amountClass = "px-3 py-2 text-right font-mono text-xs font-bold tabular-nums whitespace-normal";
        const chipClass = "ml-2 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning";
        return <TableRow key={charge.slug} className="border-t border-b-0 border-border/60 bg-muted/10 hover:bg-muted/10">
            <TableCell colSpan={10} className={cn("px-3 py-2 text-right text-[10px] font-bold whitespace-normal", thirdParty ? "text-warning" : "text-muted-foreground")}>
                <span className="mr-1 font-normal">{charge.category.name} ·</span>{charge.label}{charge.percent_value !== null ? ` (${charge.percent_value}%)` : ""}
                {thirdParty && <span className={chipClass}>Pihak ketiga</span>}
                {corrected?.chargeIndexes.includes(chargeIndex) && <span className={chipClass}>Dikoreksi</span>}
            </TableCell>
            <TableCell className={amountClass}>{discount ? formatDeduction(charge.amount, currency) : formatCurrencyAmount(charge.amount, currency)}</TableCell>
            {currency !== "IDR" && <TableCell className={amountClass}>{discount ? formatDeduction(charge.amount_idr, "IDR") : formatIdr(charge.amount_idr)}</TableCell>}
            <TableCell className="p-0" />{sourceFill}
        </TableRow>;
    };
    return (
        <div className="overflow-x-auto rounded-md border border-border">
            <Table className="min-w-[1100px] w-full table-fixed text-left text-sm
                @max-[1100px]/lines:block @max-[1100px]/lines:min-w-0 @max-[1100px]/lines:[&_colgroup]:hidden
                @max-[1100px]/lines:[&_thead]:sr-only @max-[1100px]/lines:[&_tbody]:block @max-[1100px]/lines:[&_tfoot]:block
                @max-[1100px]/lines:[&_tr]:grid @max-[1100px]/lines:[&_tr]:px-3 @max-[1100px]/lines:[&_tr]:py-2
                @max-[1100px]/lines:[&_td]:px-0 @max-[1100px]/lines:[&_td]:py-1 @max-[1100px]/lines:[&_td]:text-right
                @max-[1100px]/lines:[&_td]:[overflow-wrap:anywhere] @max-[1100px]/lines:[&_td:empty]:hidden
                @max-[1100px]/lines:[&_td[data-label]]:before:float-left @max-[1100px]/lines:[&_td[data-label]]:before:mr-3
                @max-[1100px]/lines:[&_td[data-label]]:before:font-sans @max-[1100px]/lines:[&_td[data-label]]:before:font-medium
                @max-[1100px]/lines:[&_td[data-label]]:before:text-muted-foreground @max-[1100px]/lines:[&_td[data-label]]:before:content-[attr(data-label)]">
                <caption className="sr-only">Rincian baris Pesanan Pembelian (PO)</caption>
                <colgroup>
                    <col className="w-[9%]" /><col className="w-[13%]" /><col className="w-[6%]" /><col className="w-[8%]" />
                    <col className="w-[7%]" /><col className="w-[6%]" /><col className="w-[6%]" />
                    <col className="w-[6%]" /><col className="w-[6%]" /><col className="w-[9%]" />
                    <col className="w-[10%]" />
                    {currency !== "IDR" && <col className="w-[10%]" />}
                    <col className="w-[7%]" />
                    {showSource && <col className="w-[12%]" />}
                </colgroup>
                <TableHeader className="border-border bg-muted/50">
                    <TableRow className="border-border text-[10px] uppercase tracking-wide text-muted-foreground hover:bg-transparent">
                        <TableHead className={HEAD_CLASS}>SKU</TableHead>
                        <TableHead className={HEAD_CLASS}>Nama</TableHead>
                        <TableHead className={HEAD_CLASS}>Satuan</TableHead>
                        <TableHead className={HEAD_CLASS}>Estimasi Tiba</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Pesan</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Diterima</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Qty Kurang</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Dibatalkan</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Open</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Harga</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Subtotal</TableHead>
                        {currency !== "IDR" && <TableHead className={cn(HEAD_CLASS, "text-right")}>Subtotal IDR</TableHead>}
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Manual</TableHead>
                        {showSource && <TableHead className={HEAD_CLASS}>Sumber</TableHead>}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {(items ?? []).map((item) => {
                        const missingQty = item.missing_qty;
                        const extraReason = itemExtras?.[item.slug]?.manual_reason;
                        const source = recommendationLines?.[item.slug];
                        const detail = lineDetails?.[item.slug];
                        const marker = detail === undefined ? null : manualMarker(detail, item.manual_qty);
                        const estimate = showArrival ? arrivalEstimate(item) : null;
                        const segments = showArrival ? item.arrival_segments : null;
                        const open = strips.isOpen(item.slug);

                        return <Fragment key={item.slug}>
                        <TableRow className={cn("border-border/60 last:border-b-0 hover:bg-transparent", segments && open && "border-b-0")}>
                            <TableCell data-label="SKU" className="px-3 py-3 align-top font-mono text-xs font-bold whitespace-normal">{lineSku(item)}</TableCell>
                            <TableCell data-label="Nama" className="px-3 py-3 align-top text-sm whitespace-normal">
                                <span className="text-sm font-bold text-foreground">{lineItemName(item)}</span><PoItemTypeChip type={item.item?.type} />{corrected?.lineSlugs.includes(item.slug) && <span className="ml-2 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Dikoreksi</span>}
                                {detail !== undefined && (
                                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                                        <span className="font-semibold text-foreground">{priorityText(detail)}</span>
                                        {marker !== null && <span className="rounded-full border border-border bg-muted px-2 py-0.5 font-semibold">{marker}</span>}
                                    </span>
                                )}
                                {revisionLineSlugs?.has(item.slug) && (
                                    <span className="mt-1 block w-fit rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">{PO_REVISION_LINE_MARKER}</span>
                                )}
                                <PurchaseOrderProdevNote projections={prodevSources.get(item.slug)} />
                            </TableCell>
                            <TableCell data-label="Satuan" className="px-3 py-3 align-top text-xs whitespace-normal">{lineUnitName(item)}</TableCell>
                            <TableCell data-label="Estimasi tiba" className="px-3 py-3 align-top text-xs whitespace-normal text-muted-foreground">
                                {estimate ? <PurchaseOrderArrivalDate estimate={estimate} />
                                    : item.estimated_arrival_date ? new Date(item.estimated_arrival_date).toLocaleDateString("id-ID") : "-"}
                                {segments && <div><PurchaseOrderArrivalToggle itemName={lineItemName(item)} open={open}
                                    controls={strips.idOf(item.slug, "row")} onToggle={() => strips.toggle(item.slug)} /></div>}
                            </TableCell>
                            <TableCell data-label="Jumlah pesan" className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums whitespace-normal">
                                <span>{formatQuantity(item.ordered_qty)}</span>
                                {itemUnitEquivalent(item) && <span className="block text-[10px] text-muted-foreground">{itemUnitEquivalent(item)}</span>}
                                {/* BR6, AC28: a warning from the read, not a blocker (DS-M06). */}
                                {detail?.above_allocation && <span role="status" className="block text-[10px] font-medium text-warning">Qty melebihi kebutuhan WO</span>}
                            </TableCell>
                            <TableCell data-label="Diterima" className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums whitespace-normal">{formatQuantity(item.net_received_qty)}</TableCell>
                            <TableCell data-label="Qty kurang" className={cn("px-3 py-3 text-right align-top font-mono text-xs tabular-nums whitespace-normal", missingQty > 0 ? "font-semibold text-warning" : "text-muted-foreground")}>{formatQuantity(missingQty)}</TableCell>
                            <TableCell data-label="Dibatalkan" className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums whitespace-normal">{formatQuantity(item.cancelled_qty)}</TableCell>
                            <TableCell data-label="Open" className="px-3 py-3 text-right align-top font-mono text-xs font-semibold tabular-nums whitespace-normal">{formatQuantity(item.open_qty)}</TableCell>
                            <TableCell data-label="Harga satuan" className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums whitespace-normal">{formatUnitPrice(item.unit_price, currency)}</TableCell>
                            <TableCell data-label="Subtotal" className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums whitespace-normal">{formatCurrencyAmount(item.line_total, currency)}</TableCell>
                            {currency !== "IDR" && (
                                <TableCell data-label="Subtotal IDR" className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums whitespace-normal">{formatIdr(item.line_total_idr)}</TableCell>
                            )}
                            <TableCell data-label="Manual" className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums whitespace-normal">
                                <span>{formatQuantity(item.manual_qty)}</span>
                                {extraReason ? (
                                    <span className="block text-[10px] text-muted-foreground">
                                        {`Catatan qty: ${extraReason}`}
                                    </span>
                                ) : item.manual_qty > 0 && item.manual_reason && (
                                    <span className="block text-[10px] text-muted-foreground">
                                        {item.manual_reason}
                                    </span>
                                )}
                            </TableCell>
                            {showSource && (
                                <TableCell data-label="Sumber" className="px-3 py-3 align-top text-xs whitespace-normal">
                                    {source === undefined ? <span className="text-muted-foreground">Manual</span> : (
                                        <>
                                            {source.source_units.map((unit) => <span key={unit.label} className="block font-semibold text-foreground">{sourceUnitText(unit)}</span>)}
                                            <span className="block text-[10px] text-muted-foreground">{RM_WORK_ORDER_PRIORITY_LABELS[source.priority]}</span>
                                        </>
                                    )}
                                </TableCell>
                            )}
                        </TableRow>
                        {segments && estimate && open && (
                            <TableRow className="border-border/60 last:border-b-0 hover:bg-transparent">
                                <TableCell colSpan={columnCount} className="px-3 pt-0 pb-3 whitespace-normal">
                                    <PurchaseOrderArrivalSegments id={strips.idOf(item.slug, "row")} segments={segments} estimate={estimate} itemName={lineItemName(item)} />
                                </TableCell>
                            </TableRow>
                        )}
                        </Fragment>;
                    })}
                </TableBody>
                <TableFooter className="border-t-0 bg-transparent font-normal">
                    <TableRow className="border-t border-b-0 border-border bg-muted/30 hover:bg-muted/30">
                        <TableCell colSpan={10} className={LABEL_CELL_CLASS}>Subtotal</TableCell>
                        <TableCell className={SUM_CELL_CLASS}>{formatCurrencyAmount(totals.subtotal_amount, currency)}</TableCell>
                        {currency !== "IDR" && <TableCell className={SUM_CELL_CLASS}>{formatIdr(totals.subtotal_amount_idr)}</TableCell>}
                        <TableCell className="px-3 py-2.5" />
                        {sourceFill}
                    </TableRow>
                    {supplierCharges.map(({ charge, index }) => chargeRow(charge, index))}
                    <TableRow className="border-t border-b-0 border-border bg-muted/30 hover:bg-muted/30">
                        <TableCell colSpan={10} className={LABEL_CELL_CLASS}>Tagihan supplier</TableCell>
                        <TableCell className={SUM_CELL_CLASS}>{formatCurrencyAmount(totals.supplier_payable_amount, currency)}</TableCell>
                        {currency !== "IDR" && <TableCell className={SUM_CELL_CLASS}>{formatIdr(totals.supplier_payable_amount_idr)}</TableCell>}
                        <TableCell className="p-0" />{sourceFill}
                    </TableRow>
                    {thirdPartyCharges.map(({ charge, index }) => chargeRow(charge, index))}
                    <TableRow className="border-t-2 border-b-0 border-border bg-muted/40 hover:bg-muted/40">
                        <TableCell colSpan={4} className={cn(LABEL_CELL_CLASS, "text-left")}>Total kuantitas</TableCell>
                        <TableCell data-label="Jumlah pesan" className={SUM_CELL_CLASS}>{formatQuantity(totals.ordered_qty)}</TableCell>
                        <TableCell data-label="Diterima" className={SUM_CELL_CLASS}>{formatQuantity(totals.net_received_qty)}</TableCell>
                        <TableCell data-label="Qty kurang" className={SUM_CELL_CLASS}>{formatQuantity(totals.missing_qty)}</TableCell>
                        <TableCell data-label="Dibatalkan" className={SUM_CELL_CLASS}>{formatQuantity(totals.cancelled_qty)}</TableCell>
                        <TableCell data-label="Open" className={SUM_CELL_CLASS}>{formatQuantity(totals.open_qty)}</TableCell>
                        <TableCell colSpan={(currency !== "IDR" ? 4 : 3) + (showSource ? 1 : 0)} className="p-0" />
                    </TableRow>
                    <TableRow className="border-t border-b-0 border-border bg-muted/40 hover:bg-muted/40">
                        <TableCell colSpan={10} className={LABEL_CELL_CLASS}>Total kas keluar</TableCell>
                        <TableCell className={SUM_CELL_CLASS}>{formatCurrencyAmount(totals.total_amount, currency)}</TableCell>
                        {currency !== "IDR" && <TableCell className={SUM_CELL_CLASS}>{formatIdr(totals.total_amount_idr)}</TableCell>}
                        <TableCell className="p-0" />{sourceFill}
                    </TableRow>
                </TableFooter>
            </Table>
        </div>
    );
}
