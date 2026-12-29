import { useId } from "react";
import type { Control } from "react-hook-form";
import { Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { isOutsidePoDateRange, type PoDateRuleHint } from "@/features/purchase/po/po-date-rule-hint";
import { isConformingPurchaseOrderNumber, purchaseOrderNumberPreview, PurchaseOrderNumberSequenceSchema } from "@erp/shared/purchase/po/po-number-series";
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
    disabled: boolean;
    onPoDate: (date: string) => void;
    onMode: (mode: AmendState["numberMode"]) => void;
    onSequence: (sequence: string) => void;
};

/** The first section of the "Ubah PO" sheet: PO date and PO number (D1, D5). */
export function AmendPoNumber({ control, block, rule, state, fieldErrors, disabled, onPoDate, onMode, onSequence }: AmendPoNumberProps) {
    const id = useId();
    const series = state.numberSeries;
    const sameDay = state.poDate === state.storedPoDate;
    const manual = state.numberMode === "MANUAL";
    const modeError = fieldErrors.po_number_change;
    const sequenceError = fieldErrors["po_number_change.sequence"];
    const canReformat = sameDay && series && !isConformingPurchaseOrderNumber(state.poNumber, series, state.storedPoDate);
    const canPreview = !manual || PurchaseOrderNumberSequenceSchema.safeParse(state.sequence).success;
    const modes = [
        { value: "KEEP", label: sameDay ? "Pertahankan nomor" : "Buat nomor otomatis" },
        ...(canReformat ? [{ value: "AUTOMATIC", label: "Pakai format baru" } as const] : []),
        { value: "MANUAL", label: "Isi urutan manual" },
    ] as const;
    return (
        <Card className="py-0 rounded-md border-border shadow-none">
            <CardContent className="flex flex-col gap-4 p-4">
                <h3 className="text-base font-semibold">Tanggal dan Nomor PO</h3>
                {block || !series ? (
                    <Alert role="note" className="rounded-md border-info/25 bg-info/10 text-info">
                        <Info aria-hidden="true" />
                        <AlertDescription className="text-xs text-info">{block ? BLOCKED_TEXT[block] : series === null ? "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." : "Muat ulang halaman untuk mengubah tanggal dan nomor PO."}</AlertDescription>
                    </Alert>
                ) : (
                    <>
                        <DatePickerForm
                            name="poDate" control={control} label="Tanggal PO" required disabled={disabled}
                            description={rule?.helper}
                            isDateDisabled={rule ? (day) => isOutsidePoDateRange(rule, day) : undefined}
                            error={fieldErrors.po_date ? { message: fieldErrors.po_date } : undefined}
                            onChange={onPoDate} className="min-w-0 max-w-60"
                        />
                        <div className="grid gap-1.5">
                            <p id={`${id}-mode-label`} className="text-sm font-medium text-muted-foreground">Penomoran PO</p>
                            <RadioGroup
                                aria-labelledby={`${id}-mode-label`}
                                aria-invalid={modeError ? true : undefined}
                                aria-describedby={modeError ? `${id}-mode-error` : undefined}
                                disabled={disabled}
                                orientation="vertical"
                                value={state.numberMode}
                                onValueChange={(value) => {
                                    const mode = modes.find((option) => option.value === value);
                                    if (mode) onMode(mode.value);
                                }}
                            >
                                {modes.map(({ value, label }) => (
                                    <div key={value} className="flex items-center gap-2.5">
                                        <RadioGroupItem id={`${id}-${value}`} value={value} aria-invalid={modeError ? true : undefined} />
                                        <Label htmlFor={`${id}-${value}`} className="min-h-9 cursor-pointer py-2 font-normal leading-snug">
                                            {label}
                                        </Label>
                                    </div>
                                ))}
                            </RadioGroup>
                            {modeError && <p id={`${id}-mode-error`} role="alert" className="text-xs text-destructive">{modeError}</p>}
                        </div>
                        {manual && (
                            <div className="grid gap-1.5">
                                <Label htmlFor={`${id}-sequence`} className="text-muted-foreground">Urutan PO</Label>
                                <InputGroup className="w-fit max-w-full border-muted-foreground/75 shadow-none">
                                    <InputGroupAddon className="h-full shrink-0 border-r border-border bg-background px-2.5">
                                        <InputGroupText id={`${id}-prefix`} className="tabular-nums">
                                            {purchaseOrderNumberPreview(series, state.poDate)}
                                        </InputGroupText>
                                    </InputGroupAddon>
                                    <InputGroupInput
                                        id={`${id}-sequence`}
                                        aria-required="true"
                                        aria-invalid={sequenceError ? true : undefined}
                                        aria-describedby={`${id}-prefix ${id}-sequence-description`}
                                        autoComplete="off"
                                        disabled={disabled}
                                        inputMode="numeric"
                                        maxLength={3}
                                        className="w-16 flex-none text-right tabular-nums"
                                        value={state.sequence}
                                        onChange={(event) => onSequence(event.target.value.replace(/\D/g, "").slice(0, 3))}
                                    />
                                </InputGroup>
                                <p id={`${id}-sequence-description`} aria-live="polite" className={sequenceError ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                                    {sequenceError ?? "Masukkan 3 digit dari 001 sampai 999."}
                                </p>
                            </div>
                        )}
                        <div className="grid gap-1 rounded-md bg-muted px-3 py-2.5">
                            <p id={`${id}-preview-label`} className="text-xs text-muted-foreground">Nomor setelah disimpan</p>
                            <output aria-labelledby={`${id}-preview-label`} className="min-h-6 wrap-anywhere text-base font-semibold tabular-nums">
                                {canPreview ? (poNumberChange(state)?.to ?? state.poNumber) : ""}
                            </output>
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
}
