import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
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
    return <section className="flex flex-col gap-2" aria-label="Harga item">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Harga Item</h3>
        {lines.map((line, index) => {
            const price = Number(line.price);
            const changed = line.price !== "" && price !== line.initialPrice;
            return <div key={line.slug} className={`grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_160px_120px] sm:items-center ${changed ? "border-primary/60 bg-primary/5" : "border-border"}`}>
                <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{line.label}</p>
                    <p className="text-[11px] text-muted-foreground">Qty efektif {line.effectiveQty.toLocaleString("id-ID")} {line.uom ?? ""}
                        {changed && <span className="ml-2 line-through">{formatCurrencyAmount(line.initialPrice, currency)}</span>}</p>
                </div>
                <div className="relative">
                    <Input inputMode="decimal" aria-label={`Harga baru ${line.label}`} value={line.price} onChange={(event) => onChange(index, { price: event.target.value })} className="h-9 pr-10 text-right text-xs tabular-nums" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">{CURRENCY_SYMBOL[currency]}</span>
                </div>
                <p className="text-right text-xs font-black tabular-nums">{Number.isFinite(price) ? formatCurrencyAmount(price * line.effectiveQty, currency) : "—"}</p>
                <label className="flex items-center gap-2 text-[11px] sm:col-span-3">
                    {syncDisabledReason
                        ? <Tooltip><TooltipTrigger asChild><span className="flex items-center gap-2 text-muted-foreground"><Checkbox disabled checked={false} aria-label={`Simpan ke harga master ${line.label}`} />Simpan ke harga master</span></TooltipTrigger><TooltipContent>{syncDisabledReason}</TooltipContent></Tooltip>
                        : <><Checkbox disabled={!changed} checked={changed && line.syncMasterPrice} onCheckedChange={(checked) => onChange(index, { syncMasterPrice: checked === true })} aria-label={`Simpan ke harga master ${line.label}`} />
                            <span className={changed ? "" : "text-muted-foreground"}>Simpan ke harga master{changed ? "" : " (ubah harga dulu)"}</span></>}
                </label>
                {["item_slug", "unit_price", "sync_master_price"].map((field) => fieldErrors[`items.${index}.${field}`]).filter(Boolean).map((message) =>
                    <p key={message} className="text-xs text-destructive sm:col-span-3">{message}</p>)}
            </div>;
        })}
    </section>;
}
