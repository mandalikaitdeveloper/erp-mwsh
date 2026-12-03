import type { Control } from "react-hook-form";
import { Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { Input } from "@/components/ui/input";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { isOutsidePoDateRange, type PoDateRuleHint } from "../../po-date-rule-hint";
import { isConformingPurchaseOrderNumber, purchaseOrderNumberPreview } from "@erp/shared/purchase/po/po-number-series";
import { poNumberChange, type AmendFormValues, type AmendState } from "./amend-form";

type NumberChangeBlock = NonNullable<ResponsePurchaseOrderDTO["number_change_block"]>;

// Blocked texts of ui.md (BR6): the date and number controls are hidden when one of these applies.
const BLOCKED_TEXT: Record<NumberChangeBlock, string> = {
    STATUS: "Tanggal dan nomor PO hanya bisa diubah saat status Ordered.",
    HAS_RECEIPT: "Tanggal dan nomor PO tidak bisa diubah: PO sudah punya penerimaan.",
    HAS_QC_INCOMING: "Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming.",
};

type AmendPoNumberProps = {
    control: Control<AmendFormValues>;
    block: NumberChangeBlock | null | undefined;
    // Range and helper of the PO date from the server rule (BR2, BR3); undefined when the server sends none.
    rule: PoDateRuleHint | undefined;
    state: AmendState;
    fieldErrors: Record<string, string>;
    onPoDate: (date: string) => void;
    onMode: (mode: AmendState["numberMode"]) => void;
    onSequence: (sequence: string) => void;
};

/** The first section of the "Ubah PO" sheet: PO date and PO number (D1, D5). */
export function AmendPoNumber({ control, block, rule, state, fieldErrors, onPoDate, onMode, onSequence }: AmendPoNumberProps) {
    const change = poNumberChange(state);
    const series = state.numberSeries;
    const sameDay = state.poDate === state.storedPoDate;
    return (
        <Card className="py-0 rounded-md border-border shadow-none">
            <CardContent className="flex flex-col gap-4 p-4">
                <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Tanggal &amp; Nomor PO</h3>
                {block || !series ? (
                    <Alert role="note" className="rounded-md border-info/25 bg-info/10 text-info">
                        <Info aria-hidden="true" />
                        <AlertDescription className="text-xs text-info">{block ? BLOCKED_TEXT[block] : series === null ? "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." : "Muat ulang halaman untuk mengubah tanggal dan nomor PO."}</AlertDescription>
                    </Alert>
                ) : (
                    <>
                        <DatePickerForm
                            name="poDate" control={control} label="Tanggal PO" required
                            description={rule?.helper}
                            isDateDisabled={rule ? (day) => isOutsidePoDateRange(rule, day) : undefined}
                            error={fieldErrors.po_date ? { message: fieldErrors.po_date } : undefined}
                            onChange={onPoDate} className="min-w-0"
                        />
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="amend-number-mode" className="text-[10px] font-extrabold uppercase text-muted-foreground">Nomor PO</label>
                            <Select value={state.numberMode} onValueChange={(value) => { if (value === "KEEP" || value === "AUTOMATIC" || value === "MANUAL") onMode(value); }}>
                                <SelectTrigger id="amend-number-mode" aria-label="Nomor PO" aria-invalid={fieldErrors.po_number_change ? true : undefined}><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="KEEP">{sameDay ? "Tetap" : "Otomatis"}</SelectItem>
                                    {sameDay && !isConformingPurchaseOrderNumber(state.poNumber, series, state.storedPoDate) && <SelectItem value="AUTOMATIC">Format baru</SelectItem>}
                                    <SelectItem value="MANUAL">Urutan manual</SelectItem>
                                </SelectContent>
                            </Select>
                            {fieldErrors.po_number_change && <p className="text-destructive text-xs">{fieldErrors.po_number_change}</p>}
                            <p className="text-sm font-medium tabular-nums">Nomor setelah disimpan: {change?.to ?? state.poNumber}</p>
                        </div>
                        {state.numberMode === "MANUAL" && (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm tabular-nums">{purchaseOrderNumberPreview(series, state.poDate)}</span>
                                <Input
                                    aria-label="Tiga digit urutan nomor PO"
                                    inputMode="numeric"
                                    maxLength={3}
                                    className="w-24"
                                    value={state.sequence}
                                    aria-invalid={fieldErrors["po_number_change.sequence"] ? true : undefined}
                                    onChange={(event) => onSequence(event.target.value.replace(/\D/g, "").slice(0, 3))}
                                />
                                {fieldErrors["po_number_change.sequence"] && (
                                    <p className="w-full text-[0.8rem] font-medium text-destructive">{fieldErrors["po_number_change.sequence"]}</p>
                                )}
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
