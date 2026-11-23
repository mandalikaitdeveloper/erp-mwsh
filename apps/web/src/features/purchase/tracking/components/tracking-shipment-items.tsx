import type { Control } from "react-hook-form";
import type { ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { UNAVAILABLE } from "../tracking-format";
import type { ShipmentFormValues } from "../tracking-form.schema";

export type TrackingShipmentItemsProps = {
    control: Control<ShipmentFormValues>;
    /** Items the form was built from. One row per item, in the order of the form values. */
    items: readonly ResponsePurchaseTrackingItemDTO[];
    /** Latest server items: "Sisa Kirim" is read from here by slug. */
    liveItems: readonly ResponsePurchaseTrackingItemDTO[];
    /** The slugs held by the form rows, in form order. The input of a row is bound by slug, not by table position. */
    rowSlugs: readonly string[];
    overShipped: readonly string[];
    disabled: boolean;
};

/** One row per PO item. An empty quantity leaves the item out of the shipment. "Sisa Kirim" comes from the server. */
export function TrackingShipmentItems({ control, items, liveItems, rowSlugs, overShipped, disabled }: TrackingShipmentItemsProps) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Item PO</TableHead>
                    <TableHead className="text-right tabular-nums">Kuantitas</TableHead>
                    <TableHead>Satuan</TableHead>
                    <TableHead className="text-right tabular-nums">Sisa Kirim</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {items.map((item) => {
                    const index = rowSlugs.indexOf(item.slug);
                    if (index === -1) return null;
                    const live = liveItems.find((candidate) => candidate.slug === item.slug) ?? item;
                    return (
                        <TableRow key={item.slug}>
                            <TableCell>
                                <div className="flex flex-col">
                                    <span className="text-sm font-bold">{item.rm.name}</span>
                                    {item.rm.code && <span className="font-mono text-[11px] text-muted-foreground">{item.rm.code}</span>}
                                </div>
                            </TableCell>
                            <TableCell className="text-right">
                                <FormField
                                    control={control}
                                    name={`items.${index}.quantity`}
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormControl>
                                                <Input {...field} inputMode="decimal" disabled={disabled} aria-label={`Kuantitas ${item.rm.name}`} className="ml-auto w-32 text-right tabular-nums" />
                                            </FormControl>
                                            {overShipped.includes(item.slug) && <p className="text-[11px] font-medium text-warning">Melebihi jumlah pesanan. Catatan wajib diisi.</p>}
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </TableCell>
                            <TableCell className="text-sm">{item.unit ?? "—"}</TableCell>
                            <TableCell className="text-right tabular-nums">{live.remaining_to_ship_qty === null ? UNAVAILABLE : `${formatQuantity(live.remaining_to_ship_qty)}${item.unit ? ` ${item.unit}` : ""}`}</TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}
