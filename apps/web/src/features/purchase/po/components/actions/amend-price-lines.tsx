import { Checkbox } from "@/components/ui/checkbox";
import { useRef, type MutableRefObject } from "react";
import { useFormContext } from "react-hook-form";
import { Card, CardContent } from "@/components/ui/card";
import { InputForm } from "@/components/ui/form/input";
import { FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { CURRENCY_SYMBOL } from "@/lib/utils/currency";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { SelectForm } from "@/components/ui/form/select";
import { usePurchaseOrderItemOptions } from "@/features/purchase/po/use.po";
import { unitEquivalenceText, unitOptionLabel } from "../form/po-editor-defaults";
import { amendLineSplitError, amendQtyError, type AmendLine, type AmendFormValues } from "./amend-form";

export const UNIT_LOCKED_HINT = "Satuan terkunci setelah ada pengiriman";

// The message at the cell of "Qty ke PO B": the server answer (422 PO_SPLIT_QTY_EXCEEDED, by line slug) or the local check (AC33).
export const splitMessage = (line: AmendLine, fieldErrors: Record<string, string>): string | null =>
    fieldErrors[`split.${line.slug}`] ?? amendLineSplitError(line.splitQty, line.splittableQty);

// The qty and price typed per unit while the drawer is open, keyed by line slug and unit id.
type UnitValueMemory = Map<string, { qty: string; price: string }>;

// BR24: a line without a shipment or receipt may change its unit; the new unit needs a new quantity and a new price
// (the server refuses a unit without both). A unit the user already filled gets its latest values back; the stored
// unit starts from the stored values; any other unit starts empty.
function unitPatch(line: AmendLine, unitId: number, unitName: string, memory: UnitValueMemory): Partial<AmendLine> {
    memory.set(`${line.slug}:${line.unitId}`, { qty: line.qty, price: line.price });
    const kept = memory.get(`${line.slug}:${unitId}`);
    const stored = unitId === line.initialUnitId ? { qty: String(line.initialQty), price: String(line.initialPrice) } : { qty: "", price: "" };
    return { unitId, unitName, ...(kept ?? stored), syncMasterPrice: false };
}

function AmendUnitField({ line, index, supplierSlug, memory, readOnly, onChange }: {
    line: AmendLine;
    index: number;
    supplierSlug: string | undefined;
    memory: MutableRefObject<UnitValueMemory>;
    readOnly: boolean;
    onChange: (index: number, patch: Partial<AmendLine>) => void;
}) {
    const { control } = useFormContext<AmendFormValues>();
    // The unit list of one item comes from the item options of the PO supplier, found by SKU (BR6).
    const { options, isLoading } = usePurchaseOrderItemOptions({
        supplierSlug,
        search: line.sku ?? undefined,
        take: 50,
        enabled: !line.unitLocked && line.itemId !== null,
    });
    const option = options.find((candidate) => candidate.item_id === line.itemId);
    const units = !line.unitLocked && option
        ? option.units.map((unit) => ({ value: unit.unit_id, label: unitOptionLabel(unit, option.unit.name, unit.unit_id === option.unit.id), triggerLabel: unit.name }))
        : [{ value: line.unitId, label: line.unitName }];
    const current = !line.unitLocked ? option?.units.find((unit) => unit.unit_id === line.unitId) : undefined;
    const equivalence = option && current ? unitEquivalenceText(current, option.unit.name, current.unit_id === option.unit.id) : null;
    return <>
        <SelectForm
        name={`lines.${index}.unitId`}
        control={control}
        label="Satuan"
        options={units}
        disabled={line.unitLocked || option === undefined || readOnly}
        isLoading={isLoading && !line.unitLocked}
        description={line.unitLocked ? UNIT_LOCKED_HINT : undefined}
        onValueChange={(value) => {
            const unit = option?.units.find((candidate) => String(candidate.unit_id) === value);
            if (unit) onChange(index, unitPatch(line, unit.unit_id, unit.name, memory.current));
        }}
        />
        {equivalence !== null && <p className="text-[11px] tabular-nums text-muted-foreground">{equivalence}</p>}
    </>;
}

export function AmendPriceLines({ lines, currency, supplierSlug, syncHint, fieldErrors, readOnly = false, showSplit = false, onChange }: {
    lines: AmendLine[];
    currency: SupplierCurrencyDTO;
    supplierSlug?: string;
    // Price, quantity, unit, and the master price sync are read-only in a split and while another revision waits (U8, BR21).
    readOnly?: boolean;
    // The column "Qty ke PO B" (BR24): off while a revision waits; a line shows it only when the detail gives its movable quantity.
    showSplit?: boolean;
    // Tells that the master link takes the PO currency with the price (BR7).
    syncHint: string;
    fieldErrors: Record<string, string>;
    onChange: (index: number, patch: Partial<AmendLine>) => void;
}) {
    const { control } = useFormContext<AmendFormValues>();
    const memory = useRef<UnitValueMemory>(new Map());
    return <section className="flex flex-col gap-3" aria-label="Qty dan harga item">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Qty dan Harga Item</h3>
        {lines.map((line, index) => {
            const price = Number(line.price);
            const unitChanged = line.unitId !== line.initialUnitId;
            // BR12: the master price is per item unit; a sync needs the line in the item unit.
            const inItemUnit = line.itemUnitId === null || line.unitId === line.itemUnitId;
            const changed = line.price !== "" && (price !== line.initialPrice || unitChanged);
            const qty = Number(line.qty);
            const qtyChanged = line.qty !== "" && qty !== line.initialQty;
            const qtyError = fieldErrors[`items.${index}.ordered_qty`] ?? amendQtyError(line.qty, line.minQty);
            const effectiveQty = Number.isFinite(qty) && qty > 0 ? qty - line.cancelledQty : line.effectiveQty;
            return <Card key={line.slug} className={`rounded-md py-0 shadow-none ${changed || qtyChanged ? "border-info/25 bg-info/5" : "border-border"}`}>
                <CardContent className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_150px_120px_160px_120px] sm:items-start">
                    <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-foreground">{line.label}</p>
                        <p className="text-[11px] text-muted-foreground">Qty efektif {effectiveQty.toLocaleString("id-ID")} {line.unitName}
                            {qtyChanged && <span className="ml-2 line-through">{line.initialQty.toLocaleString("id-ID")}</span>}
                            {changed && <span className="ml-2 line-through">{formatUnitPrice(line.initialPrice, currency)}</span>}</p>
                        {line.minQty > 0 && <p className="text-[11px] text-muted-foreground">Minimal {line.minQty.toLocaleString("id-ID")} (dibatalkan, diterima, atau di Incoming)</p>}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <AmendUnitField line={line} index={index} supplierSlug={supplierSlug} memory={memory} readOnly={readOnly} onChange={onChange} />
                        {fieldErrors[`items.${index}.unit_id`] && <p role="alert" className="text-xs text-destructive">{fieldErrors[`items.${index}.unit_id`]}</p>}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <InputForm name={`lines.${index}.qty`} control={control} label="Qty pesan" inputMode="decimal" aria-label={`Qty pesan ${line.label}`} readOnly={readOnly}
                            aria-invalid={Boolean(qtyError)} error={qtyError ? { message: qtyError } : undefined}
                            onChange={(event) => onChange(index, { qty: event.target.value })} className="bg-card text-right text-xs tabular-nums" />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <InputForm name={`lines.${index}.price`} control={control} label="Harga baru" inputMode="decimal" aria-label={`Harga baru ${line.label}`} readOnly={readOnly}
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
                            <FormControl><Checkbox checked={changed && inItemUnit && field.value} disabled={!changed || !inItemUnit || readOnly}
                                onCheckedChange={(checked) => { field.onChange(checked === true); onChange(index, { syncMasterPrice: checked === true }); }}
                                aria-label={`Simpan ke harga master ${line.label}`} /></FormControl>
                            <FormLabel className="text-[10px] font-extrabold uppercase text-muted-foreground">Simpan ke harga master{!changed ? " (ubah harga dulu)" : !inItemUnit ? " (hanya satuan item)" : ""}</FormLabel>
                            {changed && inItemUnit && <span className="text-[11px] text-muted-foreground">({syncHint})</span>}
                        </div>
                    </FormItem>} />
                    {["item_slug", "sync_master_price"].map((field) => fieldErrors[`items.${index}.${field}`]).filter(Boolean).map((message) =>
                        <p key={message} className="text-xs text-destructive sm:col-span-4">{message}</p>)}
                    {showSplit && line.splittableQty !== null && <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-5 sm:max-w-[220px]">
                        <InputForm name={`lines.${index}.splitQty`} control={control} label="Qty ke PO B" inputMode="decimal" aria-label={`Qty ke PO B ${line.label}`}
                            description={`maks. ${line.splittableQty.toLocaleString("id-ID")}`}
                            error={splitMessage(line, fieldErrors) ? { message: splitMessage(line, fieldErrors) ?? "" } : undefined}
                            onChange={(event) => onChange(index, { splitQty: event.target.value })} className="bg-card text-right text-xs tabular-nums" />
                    </div>}
                </CardContent>
            </Card>;
        })}
    </section>;
}
