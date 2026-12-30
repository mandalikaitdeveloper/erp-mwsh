import type { Control } from "react-hook-form";
import type { ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { FormControl, FormDescription, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { SelectForm } from "@/components/ui/form/select";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { PoItemTypeChip } from "@/features/purchase/po/components/po-item-type-chip";
import { UNAVAILABLE } from "../tracking-format";
import { isFinishedGoodsLine, trackingItemName, trackingItemSku } from "../tracking-item-display";
import { shipmentItemShippableQty, type ShipmentFormValues } from "../tracking-form.schema";
import type { ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";

export type TrackingShipmentItemsProps = {
    control: Control<ShipmentFormValues>;
    /** Items the form was built from. One row per item, in the order of the form values. */
    items: readonly ResponsePurchaseTrackingItemDTO[];
    /** Latest server items provide the shippable quantity by slug. */
    liveItems: readonly ResponsePurchaseTrackingItemDTO[];
    /** Existing shipment allocation, added back to the live quantity while editing. */
    savedShipment: ResponsePurchaseTrackingShipmentDTO | null;
    /** The slugs held by the form rows, in form order. The input of a row is bound by slug, not by table position. */
    rowSlugs: readonly string[];
    /** Live totals and the saved allocation can disagree until a stale draft is reloaded. */
    isStale: boolean;
    disabled: boolean;
    /**
     * The destination of a Kertas Tester item (shipment-arrival BR13): the shipment destination or an FG warehouse. Null
     * hides the column: the user cannot send documents, or no active warehouse list is loaded.
     */
    destinations: { shipmentDestination: string; rmOptions: ReadonlyArray<{ value: string; label: string }>; fgOptions: ReadonlyArray<{ value: string; label: string }> } | null;
};

/** One row per PO item. An empty quantity leaves the item out of the shipment. */
export function TrackingShipmentItems({ control, items, liveItems, savedShipment, rowSlugs, isStale, disabled, destinations }: TrackingShipmentItemsProps) {
    // Only an FG item line has a destination of its own (BR13); the column shows when one exists.
    const showDestination = destinations !== null && items.some(isFinishedGoodsLine);
    // S4-2a (BR13, AC46): the lookup lists the main Warehouses only, so an FG item line picks the main FG Warehouse.
    const rowOptions = destinations === null ? [] : [...destinations.fgOptions];
    return (
        <Table className="table-fixed [&_td]:px-2 [&_td]:py-2 [&_td]:text-xs [&_th]:px-2 [&_th]:whitespace-normal">
            <TableHeader className="max-md:sr-only">
                <TableRow>
                    <TableHead>Item PO</TableHead>
                    <TableHead className="text-right tabular-nums">Kuantitas</TableHead>
                    <TableHead className="w-16">Satuan</TableHead>
                    <TableHead className="text-right tabular-nums">Sisa dapat dikirim</TableHead>
                    {showDestination && <TableHead className="w-48">Tujuan</TableHead>}
                </TableRow>
            </TableHeader>
            <TableBody className="max-md:block">
                {items.map((item) => {
                    const index = rowSlugs.indexOf(item.slug);
                    if (index === -1) return null;
                    const live = liveItems.find((candidate) => candidate.slug === item.slug) ?? item;
                    const shippable = shipmentItemShippableQty(live, savedShipment);
                    const surplus = live.count_surplus_qty;
                    // BR27: the count surplus of another shipment does not lower the room. A received shipment cannot change any more.
                    const showSurplusHint = !isStale && savedShipment?.arrived_on == null && surplus > 0 && shippable > 0;
                    return (
                        <TableRow key={item.slug} className="max-md:grid max-md:grid-cols-2 max-md:items-start max-md:py-1">
                            {/* Cells are nowrap by default; the name and the field message wrap so the table fits the sheet. */}
                            <TableCell className="whitespace-normal max-md:col-span-full">
                                <div className="flex flex-col">
                                    <span className="text-xs font-semibold break-words">
                                        {trackingItemName(item)}
                                        <PoItemTypeChip type={item.item?.type} />
                                    </span>
                                    {item.item && <span className="font-mono text-[11px] text-muted-foreground break-words">{trackingItemSku(item)}</span>}
                                </div>
                            </TableCell>
                            <TableCell className="min-w-0 whitespace-normal text-right max-md:row-span-2">
                                <span className="mb-1 block text-left text-muted-foreground md:hidden">Kuantitas</span>
                                <FormField
                                    control={control}
                                    name={`items.${index}.quantity`}
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormControl>
                                                <Input {...field} inputMode="decimal" disabled={disabled} aria-label={`Kuantitas ${trackingItemName(item)}`} className="ml-auto w-full max-w-32 text-right max-md:max-w-none tabular-nums" />
                                            </FormControl>
                                            {showSurplusHint && (
                                                <FormDescription className="ml-auto max-w-56 text-xs">
                                                    Sisa PO {formatQuantity(live.open_qty ?? live.supplier_open_qty)}. Kelebihan hitung {formatQuantity(surplus)} tidak mengurangi jumlah yang dapat dikirim.
                                                </FormDescription>
                                            )}
                                            <FormMessage className="break-words" />
                                        </FormItem>
                                    )}
                                />
                            </TableCell>
                            <TableCell className="whitespace-normal max-md:text-right">
                                <span className="text-muted-foreground md:hidden">Satuan · </span>{item.unit ?? "—"}
                            </TableCell>
                            <TableCell className="whitespace-normal text-right tabular-nums">
                                <span className="block text-muted-foreground md:hidden">Sisa yang dapat dikirim</span>
                                {isStale ? UNAVAILABLE : `${formatQuantity(shippable)}${item.unit ? ` ${item.unit}` : ""}`}
                            </TableCell>
                            {showDestination && (
                                <TableCell className="min-w-0 whitespace-normal max-md:col-span-full [&_button]:w-full [&_button]:min-w-0 [&_button]:max-w-full [&_label]:sr-only max-md:[&_label]:not-sr-only">
                                    {isFinishedGoodsLine(item) ? (
                                        <SelectForm control={control} name={`item_destinations.${item.slug}`} label={`Tujuan ${trackingItemName(item)}`} disabled={disabled} options={rowOptions} placeholder="Sama dengan Gudang tujuan" />
                                    ) : <span className="text-muted-foreground">—</span>}
                                </TableCell>
                            )}
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}
