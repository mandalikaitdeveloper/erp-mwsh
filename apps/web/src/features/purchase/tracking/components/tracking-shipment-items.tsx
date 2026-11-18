import type { Control } from "react-hook-form";
import type { ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { UNAVAILABLE } from "../tracking-format";
import type { ShipmentFormValues } from "../tracking-form.schema";

export type TrackingShipmentItemsProps = {
    control: Control<ShipmentFormValues>;
    items: readonly ResponsePurchaseTrackingItemDTO[];
    overShipped: readonly string[];
    disabled: boolean;
};

/** One row per PO item. An empty quantity leaves the item out of the shipment. "Sisa Kirim" comes from the server. */
export function TrackingShipmentItems({ control, items, overShipped, disabled }: TrackingShipmentItemsProps) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Item PO</TableHead>
                    <TableHead>Kuantitas</TableHead>
                    <TableHead>Satuan</TableHead>
                    <TableHead>Sisa Kirim</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {items.map((item, index) => (
                    <TableRow key={item.slug}>
                        <TableCell>
                            <div className="flex flex-col">
                                <span className="text-sm font-bold">{item.rm.name}</span>
                                {item.rm.code && <span className="font-mono text-[11px] text-muted-foreground">{item.rm.code}</span>}
                            </div>
                        </TableCell>
                        <TableCell>
                            <FormField
                                control={control}
                                name={`items.${index}.quantity`}
                                render={({ field }) => (
                                    <FormItem>
                                        <FormControl>
                                            <Input {...field} inputMode="decimal" disabled={disabled} aria-label={`Kuantitas ${item.rm.name}`} className="w-32 tabular-nums" />
                                        </FormControl>
                                        {overShipped.includes(item.slug) && <p className="text-[11px] font-medium text-warning">Melebihi jumlah pesanan. Alasan wajib diisi.</p>}
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </TableCell>
                        <TableCell className="text-sm">{item.unit ?? "—"}</TableCell>
                        <TableCell className="tabular-nums">{item.remaining_to_ship_qty === null ? UNAVAILABLE : formatNumber(item.remaining_to_ship_qty)}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
