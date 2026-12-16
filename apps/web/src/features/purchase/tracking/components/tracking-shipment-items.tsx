import type { Control } from "react-hook-form";
import type { ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { FormControl, FormDescription, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { SelectForm } from "@/components/ui/form/select";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { UNAVAILABLE } from "../tracking-format";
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
    // Only a row with an active Kertas Tester pair has a destination of its own; the column shows when one exists.
    const showDestination = destinations !== null && items.some((item) => item.paired_fg);
    const rowOptions = destinations === null ? [] : [...destinations.rmOptions.filter((option) => option.value === destinations.shipmentDestination), ...destinations.fgOptions];
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Item PO</TableHead>
                    <TableHead className="text-right tabular-nums">Kuantitas</TableHead>
                    <TableHead>Satuan</TableHead>
                    <TableHead className="text-right tabular-nums">Sisa dapat dikirim</TableHead>
                    {showDestination && <TableHead>Tujuan</TableHead>}
                </TableRow>
            </TableHeader>
            <TableBody>
                {items.map((item) => {
                    const index = rowSlugs.indexOf(item.slug);
                    if (index === -1) return null;
                    const live = liveItems.find((candidate) => candidate.slug === item.slug) ?? item;
                    const shippable = shipmentItemShippableQty(live, savedShipment);
                    const surplus = live.count_surplus_qty ?? 0;
                    // BR27: the count surplus of another shipment does not lower the room. A received shipment cannot change any more.
                    const showSurplusHint = !isStale && savedShipment?.arrived_on == null && surplus > 0 && shippable > 0;
                    return (
                        <TableRow key={item.slug}>
                            {/* Cells are nowrap by default; the name and the field message wrap so the table fits the sheet. */}
                            <TableCell className="whitespace-normal">
                                <div className="flex flex-col">
                                    <span className="text-sm font-bold break-words">{item.rm.name}</span>
                                    {item.rm.code && <span className="font-mono text-[11px] text-muted-foreground break-words">{item.rm.code}</span>}
                                </div>
                            </TableCell>
                            <TableCell className="whitespace-normal text-right">
                                <FormField
                                    control={control}
                                    name={`items.${index}.quantity`}
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormControl>
                                                <Input {...field} inputMode="decimal" disabled={disabled} aria-label={`Kuantitas ${item.rm.name}`} className="ml-auto w-32 text-right tabular-nums" />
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
                            <TableCell className="text-sm">{item.unit ?? "—"}</TableCell>
                            <TableCell className="text-right tabular-nums">{isStale ? UNAVAILABLE : `${formatQuantity(shippable)}${item.unit ? ` ${item.unit}` : ""}`}</TableCell>
                            {showDestination && (
                                <TableCell className="whitespace-normal">
                                    {item.paired_fg ? (
                                        <SelectForm control={control} name={`item_destinations.${item.slug}`} label={`Tujuan ${item.rm.name}`} disabled={disabled} options={rowOptions} placeholder="Sama dengan Gudang tujuan" />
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
