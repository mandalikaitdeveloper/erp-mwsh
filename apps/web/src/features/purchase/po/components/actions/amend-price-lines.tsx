import { Checkbox } from "@/components/ui/checkbox";
import { useFormContext } from "react-hook-form";
import { Card, CardContent } from "@/components/ui/card";
import { InputForm } from "@/components/ui/form/input";
import { FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CURRENCY_SYMBOL } from "@/lib/utils/currency";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { amendQtyError, type AmendLine, type AmendFormValues } from "./amend-form";

export function AmendPriceLines({ lines, currency, syncDisabledReason, fieldErrors, onChange }: {
    lines: AmendLine[];
    currency: SupplierCurrencyDTO;
    syncDisabledReason: string | null;
    fieldErrors: Record<string, string>;
    onChange: (index: number, patch: Partial<AmendLine>) => void;
}) {
    const { control } = useFormContext<AmendFormValues>();
    return <section className="flex flex-col gap-3" aria-label="Qty dan harga item">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Qty dan Harga Item</h3>
        {lines.map((line, index) => {
            const price = Number(line.price);
            const changed = line.price !== "" && price !== line.initialPrice;
            const qty = Number(line.qty);
            const qtyChanged = line.qty !== "" && qty !== line.initialQty;
            const qtyError = fieldErrors[`items.${index}.ordered_qty`] ?? amendQtyError(line.qty, line.minQty);
            const effectiveQty = Number.isFinite(qty) && qty > 0 ? qty - line.cancelledQty : line.effectiveQty;
            return <Card key={line.slug} className={`rounded-md py-0 shadow-none ${changed || qtyChanged ? "border-info/25 bg-info/5" : "border-border"}`}>
                <CardContent className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_120px_160px_120px] sm:items-start">
                    <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-foreground">{line.label}</p>
                        <p className="text-[11px] text-muted-foreground">Qty efektif {effectiveQty.toLocaleString("id-ID")} {line.uom ?? ""}
                            {qtyChanged && <span className="ml-2 line-through">{line.initialQty.toLocaleString("id-ID")}</span>}
                            {changed && <span className="ml-2 line-through">{formatUnitPrice(line.initialPrice, currency)}</span>}</p>
                        {line.minQty > 0 && <p className="text-[11px] text-muted-foreground">Minimal {line.minQty.toLocaleString("id-ID")} (dibatalkan, diterima, atau di Incoming)</p>}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <InputForm name={`lines.${index}.qty`} control={control} label="Qty pesan" inputMode="decimal" aria-label={`Qty pesan ${line.label}`}
                            aria-invalid={Boolean(qtyError)} error={qtyError ? { message: qtyError } : undefined}
                            onChange={(event) => onChange(index, { qty: event.target.value })} className="bg-card text-right text-xs tabular-nums" />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <InputForm name={`lines.${index}.price`} control={control} label="Harga baru" inputMode="decimal" aria-label={`Harga baru ${line.label}`}
                            aria-invalid={Boolean(fieldErrors[`items.${index}.unit_price`])} error={fieldErrors[`items.${index}.unit_price`] ? { message: fieldErrors[`items.${index}.unit_price`] } : undefined}
                            onChange={(event) => onChange(index, { price: event.target.value })} className="bg-card text-right text-xs tabular-nums"
                            suffix={<span className="text-[11px] text-muted-foreground">{CURRENCY_SYMBOL[currency]}</span>} />
                    </div>
                    <div className="min-w-0 text-right">
                        <p className="text-[9px] uppercase text-muted-foreground">Total item</p>
                        <p className="break-words text-sm font-bold tabular-nums text-foreground">{Number.isFinite(price) ? formatCurrencyAmount(price * effectiveQty, currency) : "—"}</p>
                    </div>
                    <FormField control={control} name={`lines.${index}.syncMasterPrice`} render={({ field }) => <FormItem className="sm:col-span-4">
                        <div className="flex items-center gap-2">
                            <FormControl><Checkbox checked={!syncDisabledReason && changed && field.value} disabled={Boolean(syncDisabledReason) || !changed}
                                onCheckedChange={(checked) => { field.onChange(checked === true); onChange(index, { syncMasterPrice: checked === true }); }}
                                aria-label={`Simpan ke harga master ${line.label}`} /></FormControl>
                            <FormLabel className="text-[10px] font-extrabold uppercase text-muted-foreground">Simpan ke harga master{!changed && !syncDisabledReason ? " (ubah harga dulu)" : ""}</FormLabel>
                            {syncDisabledReason && <Tooltip><TooltipTrigger asChild><span tabIndex={0} className="text-xs text-muted-foreground" aria-label={syncDisabledReason}>ⓘ</span></TooltipTrigger><TooltipContent>{syncDisabledReason}</TooltipContent></Tooltip>}
                        </div>
                    </FormItem>} />
                    {["item_slug", "sync_master_price"].map((field) => fieldErrors[`items.${index}.${field}`]).filter(Boolean).map((message) =>
                        <p key={message} className="text-xs text-destructive sm:col-span-4">{message}</p>)}
                </CardContent>
            </Card>;
        })}
    </section>;
}
