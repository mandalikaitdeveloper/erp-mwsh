import type { Control } from "react-hook-form";
import { Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { Input } from "@/components/ui/input";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { isOutsidePoDateRange, type PoDateRuleHint } from "../../po-date-rule-hint";
import { poNumberChange, poNumberPrefix, type PoNumberChange } from "./amend-form";
import type { AmendFormValues } from "./amend-form";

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
    poDate: string;
    poNumber: string;
    manualDigits: string | null;
    fieldErrors: Record<string, string>;
    onPoDate: (date: string) => void;
    onManualDigits: (digits: string | null) => void;
};

/** The first section of the "Ubah PO" sheet: PO date and PO number (D1, D5). */
export function AmendPoNumber({ control, block, rule, poDate, poNumber, manualDigits, fieldErrors, onPoDate, onManualDigits }: AmendPoNumberProps) {
    const change: PoNumberChange = poNumberChange({ poDate, poNumber, manualDigits });
    return (
        <Card className="py-0 rounded-md border-border shadow-none">
            <CardContent className="flex flex-col gap-4 p-4">
                <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Tanggal &amp; Nomor PO</h3>
                {block ? (
                    <Alert role="note" className="rounded-md border-info/25 bg-info/10 text-info">
                        <Info aria-hidden="true" />
                        <AlertDescription className="text-xs text-info">{BLOCKED_TEXT[block]}</AlertDescription>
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
                            <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Nomor PO</span>
                            {manualDigits === null ? (
                                <p className="text-sm font-medium tabular-nums">
                                    {change ? `${change.to} (nomor baru otomatis saat disimpan)` : poNumber}
                                </p>
                            ) : null}
                        </div>
                        <div className="flex items-center gap-2">
                            <Checkbox
                                id="amend-manual-number"
                                checked={manualDigits !== null}
                                onCheckedChange={(checked) => onManualDigits(checked === true ? "" : null)}
                            />
                            <label htmlFor="amend-manual-number" className="text-sm text-foreground">Isi nomor manual</label>
                        </div>
                        {manualDigits !== null && (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm tabular-nums">{poNumberPrefix(poDate)}</span>
                                <Input
                                    aria-label="Empat digit nomor PO"
                                    inputMode="numeric"
                                    maxLength={4}
                                    className="w-24"
                                    value={manualDigits}
                                    aria-invalid={fieldErrors.po_number ? true : undefined}
                                    onChange={(event) => onManualDigits(event.target.value.replace(/\D/g, "").slice(0, 4))}
                                />
                                {fieldErrors.po_number && (
                                    <p className="w-full text-[0.8rem] font-medium text-destructive">{fieldErrors.po_number}</p>
                                )}
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
