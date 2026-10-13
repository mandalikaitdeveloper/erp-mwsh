import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CURRENCY_SYMBOL } from "@/lib/utils/currency";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendLine } from "./amend-form";

export function AmendPriceLines({ lines, currency, syncDisabledReason, fieldErrors, onChange }: {
    lines: AmendLine[];
    currency: SupplierCurrencyDTO;
    syncDisabledReason: string | null;
    fieldErrors: Record<string, string>;
    onChange: (index: number, patch: Partial<AmendLine>) => void;
}) {
    return <section className="flex flex-col gap-3" aria-label="Harga item">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Harga Item</h3>
        {lines.map((line, index) => {
            const price = Number(line.price);
            const changed = line.price !== "" && price !== line.initialPrice;
            return <Card key={line.slug} className={`rounded-md py-0 shadow-none ${changed ? "border-info/25 bg-info/5" : "border-border"}`}>
                <CardContent className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_160px_120px] sm:items-center">
                    <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-foreground">{line.label}</p>
                        <p className="text-[11px] text-muted-foreground">Qty efektif {line.effectiveQty.toLocaleString("id-ID")} {line.uom ?? ""}
                            {changed && <span className="ml-2 line-through">{formatCurrencyAmount(line.initialPrice, currency)}</span>}</p>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label htmlFor={`amend-price-${line.slug}`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Harga baru</Label>
                        <InputGroup className="rounded-md border-border bg-card shadow-none">
                            <InputGroupInput id={`amend-price-${line.slug}`} inputMode="decimal" aria-label={`Harga baru ${line.label}`} aria-invalid={Boolean(fieldErrors[`items.${index}.unit_price`])}
                                aria-describedby={fieldErrors[`items.${index}.unit_price`] ? `amend-price-error-${line.slug}` : undefined}
                                value={line.price} onChange={(event) => onChange(index, { price: event.target.value })} className="text-right text-xs tabular-nums" />
                            <InputGroupAddon align="inline-end"><InputGroupText className="text-[11px]">{CURRENCY_SYMBOL[currency]}</InputGroupText></InputGroupAddon>
                        </InputGroup>
                        {fieldErrors[`items.${index}.unit_price`] && <p id={`amend-price-error-${line.slug}`} role="alert" className="text-xs text-destructive">{fieldErrors[`items.${index}.unit_price`]}</p>}
                    </div>
                    <div className="min-w-0 text-right">
                        <p className="text-[9px] uppercase text-muted-foreground">Total item</p>
                        <p className="break-words text-sm font-bold tabular-nums text-foreground">{Number.isFinite(price) ? formatCurrencyAmount(price * line.effectiveQty, currency) : "—"}</p>
                    </div>
                    <div className="flex items-center gap-2 sm:col-span-3">
                        {syncDisabledReason
                            ? <Tooltip><TooltipTrigger asChild><span className="flex items-center gap-2"><Checkbox id={`amend-sync-${line.slug}`} disabled checked={false} aria-label={`Simpan ke harga master ${line.label}`} /><Label htmlFor={`amend-sync-${line.slug}`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Simpan ke harga master</Label></span></TooltipTrigger><TooltipContent>{syncDisabledReason}</TooltipContent></Tooltip>
                            : <><Checkbox id={`amend-sync-${line.slug}`} disabled={!changed} checked={changed && line.syncMasterPrice} onCheckedChange={(checked) => onChange(index, { syncMasterPrice: checked === true })} aria-label={`Simpan ke harga master ${line.label}`} />
                                <Label htmlFor={`amend-sync-${line.slug}`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Simpan ke harga master{changed ? "" : " (ubah harga dulu)"}</Label></>}
                    </div>
                    {["item_slug", "sync_master_price"].map((field) => fieldErrors[`items.${index}.${field}`]).filter(Boolean).map((message) =>
                        <p key={message} className="text-xs text-destructive sm:col-span-3">{message}</p>)}
                </CardContent>
            </Card>;
        })}
    </section>;
}
