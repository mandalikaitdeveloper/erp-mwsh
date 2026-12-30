import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, ClipboardCheck, Info, Truck } from "lucide-react";
import type {
    ResponsePurchaseTrackingItemDTO,
    ResponsePurchaseTrackingTotalDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, formatQuantity, formatQuantityWithUnit } from "@/lib/utils";
import { UNAVAILABLE } from "../tracking-format";
import { trackingItemName, trackingItemSku } from "../tracking-item-display";
import { TrackingSectionCard } from "./tracking-section-card";

export type TrackingDeliveryQcSectionProps = {
    poSlug: string;
    items: readonly ResponsePurchaseTrackingItemDTO[];
    /** One entry per unit (BR15). */
    totals: readonly ResponsePurchaseTrackingTotalDTO[];
    /** BR17: PENDING REJECT follow-ups of this PO. The Alert hides at 0. */
    pendingRejectFollowupCount: number;
};

type Row = ResponsePurchaseTrackingItemDTO | ResponsePurchaseTrackingTotalDTO;
type Layout = "cards" | "grouped" | "full";
const GROUP_KEYS = ["shipping", "quality"] as const;
type Group = (typeof GROUP_KEYS)[number];

const GROUPS = {
    shipping: { name: "Pengiriman", shortName: "Pengiriman", icon: Truck },
    quality: { name: "Pemeriksaan kualitas (QC)", shortName: "QC", icon: ClipboardCheck },
} as const;

type Column = { label: string; group: Group; value: (row: Row) => number | null | undefined; summary?: boolean; emphasis?: boolean };

const NET: Column = { label: "Pesanan neto", group: "shipping", value: row => "net_ordered_qty" in row ? row.net_ordered_qty : row.ordered_qty, summary: true };
const COLUMNS: Column[] = [
    NET,
    { label: "Belum dikirim", group: "shipping", value: row => row.remaining_to_ship_qty },
    { label: "Dalam perjalanan", group: "shipping", value: row => row.in_transit_qty },
    { label: "Diterima", group: "shipping", value: row => row.received_qty, summary: true },
    { label: "Outstanding", group: "shipping", value: row => row.supplier_open_qty, emphasis: true },
    { label: "Belum diputuskan", group: "quality", value: row => row.qc?.undecided_qty },
    { label: "HOLD", group: "quality", value: row => row.qc?.hold_qty },
    { label: "GOOD", group: "quality", value: row => row.qc?.good_qty, summary: true },
    { label: "REJECT", group: "quality", value: row => row.qc?.reject_qty },
    { label: "Kekurangan GOOD", group: "quality", value: row => row.qc?.good_shortfall_qty, emphasis: true },
];

function quantity(row: Row, column: Column, showUnit: boolean) {
    const value = column.value(row);
    if (value == null) return UNAVAILABLE;
    return formatQuantityWithUnit(value, showUnit && column === NET && "slug" in row ? row.unit : null);
}

function RowLabel({ row, showUnit = false }: { row: Row; showUnit?: boolean }) {
    if (!("slug" in row)) return row.unit ? "Total " + row.unit : "Total";
    return (
        <span className="block min-w-0 text-left font-medium [overflow-wrap:anywhere]">
            {trackingItemName(row)}
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{trackingItemSku(row)}{showUnit && row.unit && " · " + row.unit}</span>
        </span>
    );
}

function QuantityTable({ items, totals, group }: Pick<TrackingDeliveryQcSectionProps, "items" | "totals"> & { group: Group | null }) {
    const groups = group ? [group] : GROUP_KEYS;
    const columns = group ? COLUMNS.filter(column => column.group === group) : COLUMNS;
    const unit = items[0]?.unit;
    const commonUnit = unit && items.every(item => item.unit === unit) ? unit : null;
    const renderRow = (row: Row) => {
        const total = !("slug" in row);
        return (
            <TableRow key={total ? row.unit ?? "unknown" : row.slug} className={total ? "bg-muted font-semibold" : undefined}>
                <TableCell className={cn("sticky left-0 z-10 border-r py-2.5 pl-4 whitespace-normal", total ? "bg-muted" : "bg-card")}>
                    <RowLabel row={row} showUnit={group === "quality" && !commonUnit} />
                </TableCell>
                {columns.map(column => {
                    const value = column.value(row);
                    return (
                        <TableCell key={column.label} className={cn("px-1.5 py-2 text-right tabular-nums", {
                            "border-r": column.group === "shipping" && column.emphasis && !group,
                            "text-muted-foreground": !total && !value,
                            "font-semibold": column.emphasis && !!value,
                            "whitespace-normal": value == null,
                        })}>
                            {quantity(row, column, !commonUnit)}
                        </TableCell>
                    );
                })}
            </TableRow>
        );
    };
    return (
        <Table aria-label="Pengiriman dan QC" className="border-t [&_td]:text-xs [&_th]:px-1.5 [&_th]:text-xs [&_th]:tracking-normal [&_th]:normal-case">
            <TableHeader>
                <TableRow className="text-foreground">
                    <TableHead scope="col" rowSpan={2} className="sticky left-0 z-10 w-1/4 min-w-36 border-r bg-muted pl-4! font-semibold whitespace-normal [overflow-wrap:anywhere] text-foreground">
                        Item{commonUnit && <span className="mt-0.5 block font-normal text-muted-foreground">Satuan {commonUnit}</span>}
                    </TableHead>
                    {groups.map(key => {
                        const { name, icon: Icon } = GROUPS[key];
                        return (
                            <TableHead key={key} scope="colgroup" colSpan={columns.filter(column => column.group === key).length} className="border-r text-center font-semibold text-foreground last:border-r-0">
                                <span className="inline-flex items-center gap-2"><Icon className="size-4 text-primary" aria-hidden="true" />{name}</span>
                            </TableHead>
                        );
                    })}
                </TableRow>
                <TableRow className="border-t bg-background">
                    {columns.map(column => (
                        <TableHead key={column.label} scope="col" className={cn(
                            "min-w-16 py-2 text-right leading-tight font-medium whitespace-normal",
                            column.group === "shipping" && column.emphasis && !group && "border-r",
                        )}>
                            {column.label}
                        </TableHead>
                    ))}
                </TableRow>
            </TableHeader>
            <TableBody>{items.map(renderRow)}</TableBody>
            <TableFooter>{totals.map(renderRow)}</TableFooter>
        </Table>
    );
}

function QuantityCard({ row, open, onToggle }: { row: Row; open: boolean; onToggle: () => void }) {
    const facts = (columns: Column[]) => columns.map(column => (
        <div key={column.label}>
            <dt className="text-xs text-muted-foreground">{column.label}</dt>
            <dd className="font-semibold tabular-nums">{quantity(row, column, true)}</dd>
        </div>
    ));
    return (
        <li className={cn("text-sm [overflow-wrap:anywhere]", !("slug" in row) && "bg-muted")}>
            <Collapsible open={open} onOpenChange={onToggle}>
                <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" className="group h-auto min-h-12 w-full justify-between rounded-none px-3 py-3 whitespace-normal focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                        <RowLabel row={row} />
                        <ChevronRight aria-hidden="true" className="text-primary group-data-[state=open]:rotate-90" />
                    </Button>
                </CollapsibleTrigger>
                <dl className="grid grid-cols-[1.2fr_1fr_1fr] gap-2 px-3 pb-3">{facts(COLUMNS.filter(column => column.summary))}</dl>
                <CollapsibleContent className="grid grid-cols-2 gap-3 border-t bg-background p-3">
                    {GROUP_KEYS.map(key => (
                        <div key={key}>
                            <h3 className="mb-2 font-semibold">{GROUPS[key].shortName}</h3>
                            <dl className="grid gap-2">{facts(COLUMNS.filter(column => !column.summary && column.group === key))}</dl>
                        </div>
                    ))}
                </CollapsibleContent>
            </Collapsible>
        </li>
    );
}

function OrderSummary({ items, totals }: Pick<TrackingDeliveryQcSectionProps, "items" | "totals">) {
    const byUnit = new Map<string | null, { ordered: number; cancelled: number }>();
    for (const item of items) {
        const sums = byUnit.get(item.unit) ?? { ordered: 0, cancelled: 0 };
        sums.ordered += item.ordered_qty;
        sums.cancelled += item.cancelled_qty;
        byUnit.set(item.unit, sums);
    }
    return (
        <div className="grid gap-1 text-xs text-muted-foreground tabular-nums sm:text-sm">
            {totals.map(total => {
                const sums = byUnit.get(total.unit);
                return (
                    <p key={total.unit ?? "unknown"} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 [overflow-wrap:anywhere] [&_strong]:font-semibold [&_strong]:text-foreground">
                        {sums && sums.cancelled > 0 && <>
                            <span><strong>{formatQuantity(sums.ordered)}</strong> dipesan</span>
                            <span>− <strong>{formatQuantity(sums.cancelled)}</strong> dibatalkan</span>
                            <span className="hidden sm:inline">=</span>
                        </>}
                        <strong className="text-sm max-sm:basis-full">{formatQuantityWithUnit(total.ordered_qty, total.unit)} neto</strong>
                    </p>
                );
            })}
        </div>
    );
}

function DeliveryQuantities({ items, totals }: Pick<TrackingDeliveryQcSectionProps, "items" | "totals">) {
    const container = useRef<HTMLDivElement>(null);
    // Use the section width so the ERP sidebar and split windows leave room for the visible columns.
    const [layout, setLayout] = useState<Layout>("full");
    const [group, setGroup] = useState<Group>("shipping");
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    useEffect(() => {
        const element = container.current;
        if (!element || typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(([entry]) => {
            if (!entry) return;
            const width = entry.contentRect.width;
            const next = width < 660 ? "cards" : width < 1100 ? "grouped" : "full";
            if (layout === next) return;
            if (element.contains(document.activeElement)) element.focus({ preventScroll: true });
            setLayout(next);
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [layout]);

    const card = (row: Row) => {
        const key = "slug" in row ? "item:" + row.slug : "total:" + row.unit;
        return <QuantityCard key={key} row={row} open={expanded.has(key)} onToggle={() => setExpanded(previous => {
            const next = new Set(previous);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        })} />;
    };

    return (
        <div ref={container} tabIndex={-1} role="group" aria-label="Jumlah pengiriman dan QC" className="min-w-0 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-5">
                <OrderSummary items={items} totals={totals} />
                {layout === "grouped" && (
                    <ToggleGroup type="single" aria-label="Kolom yang ditampilkan" value={group} onValueChange={value => {
                        if (value === "shipping" || value === "quality") setGroup(value);
                    }} className="gap-0 rounded-md border bg-card p-0.5">
                        {GROUP_KEYS.map(key => (
                            <ToggleGroupItem key={key} value={key} className="min-h-11 min-w-16 flex-none rounded px-3 text-xs text-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
                                {GROUPS[key].shortName}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                )}
            </div>
            {layout === "cards"
                ? <ul className="divide-y border-t">{items.map(card)}{totals.map(card)}</ul>
                : <QuantityTable items={items} totals={totals} group={layout === "grouped" ? group : null} />}
        </div>
    );
}

export function TrackingDeliveryQcSection({ poSlug, items, totals, pendingRejectFollowupCount }: TrackingDeliveryQcSectionProps) {
    const [showHelp, setShowHelp] = useState(false);
    const helpId = useId();
    return (
        <TrackingSectionCard
            label={
                <span className="flex flex-wrap items-center gap-2 max-[360px]:gap-1 max-[360px]:text-sm">
                    Pengiriman dan QC
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-primary">
                        {items.length}<span className="max-[360px]:sr-only"> item</span>
                    </span>
                </span>
            }
            contentClassName="min-w-0 px-0"
            action={
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            type="button" variant="ghost" aria-label="Arti kolom"
                            aria-controls={helpId} aria-expanded={showHelp} onClick={() => setShowHelp(!showHelp)}
                            className="h-11 px-2 text-xs text-primary focus-visible:ring-2 focus-visible:ring-primary max-sm:-mr-2 max-sm:w-11"
                        >
                            <Info aria-hidden="true" /><span className="hidden sm:inline">Arti kolom</span>
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Arti kolom</TooltipContent>
                </Tooltip>
            }
        >
            {pendingRejectFollowupCount > 0 && (
                <Alert className="rounded-none border-info/25 bg-info/10 text-info">
                    <Info className="size-4" aria-hidden="true" />
                    <AlertDescription className="flex flex-col items-start gap-3 text-info sm:flex-row sm:items-center sm:justify-between">
                        <span>{pendingRejectFollowupCount} tindak lanjut REJECT menunggu keputusan Purchasing.</span>
                        <Button asChild variant="outline" size="sm" className="h-11 shrink-0">
                            <Link to="/purchase/po/$slug" params={{ slug: poSlug }}>Buka PO</Link>
                        </Button>
                    </AlertDescription>
                </Alert>
            )}
            <dl hidden={!showHelp} id={helpId} className="grid gap-3 border-b bg-background p-3 text-xs text-muted-foreground sm:px-5 lg:grid-cols-3 [&_dt]:mb-1 [&_dt]:font-semibold [&_dt]:text-foreground">
                <div><dt>Pesanan neto</dt><dd>Jumlah yang dipesan setelah dikurangi pembatalan.</dd></div>
                <div><dt>Outstanding</dt><dd>Jumlah yang masih perlu dipenuhi oleh supplier.</dd></div>
                <div><dt>Kekurangan GOOD</dt><dd>Selisih antara pesanan neto dan jumlah berstatus GOOD, paling rendah nol. Jumlah ini bisa mencakup barang yang belum tiba.</dd></div>
            </dl>
            <DeliveryQuantities key={poSlug} items={items} totals={totals} />
        </TrackingSectionCard>
    );
}
