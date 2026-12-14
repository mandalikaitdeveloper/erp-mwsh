import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { correctionAnchorKey } from "@erp/shared/purchase/approval/approval.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerField } from "@/components/ui/form/date-picker";
import { Label } from "@/components/ui/label";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils";
import { lineItemName, lineSku } from "@/features/purchase/po/po-item-display";
import { formatCorrectionValue, type SuggestionDraft, type SuggestionDrafts } from "@/features/purchase/po/po-corrections";

// step defaults to 0.01; unit prices allow 0.0001.
type FieldSpec = { key: string; label: string; type: "number" | "date"; step?: string };

const SuggestionField = ({ spec, draft, error, onChange }: { spec: FieldSpec; draft: SuggestionDraft | undefined; error?: string; onChange: (next: SuggestionDraft) => void }) => {
    const id = `suggest-${spec.key.replace(/[^a-zA-Z0-9]/g, "-")}`;
    const errorId = `${id}-error`;
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={spec.type === "date" ? undefined : id} className="text-[10px] font-extrabold uppercase text-muted-foreground">{spec.label}</Label>
            {spec.type === "date" ? (
                <DatePickerField
                    value={draft?.value || undefined}
                    clearable
                    invalid={Boolean(error)}
                    aria-label={spec.label}
                    aria-describedby={error ? errorId : undefined}
                    onChange={(next) => onChange({ value: next, reason: draft?.reason ?? "" })}
                    onClear={() => onChange({ value: "", reason: draft?.reason ?? "" })}
                />
            ) : (
                <Input
                    id={id}
                    type="number"
                    step={spec.step ?? "0.01"}
                    inputMode="decimal"
                    value={draft?.value ?? ""}
                    onChange={(event) => onChange({ value: event.target.value, reason: draft?.reason ?? "" })}
                    className={error ? "h-8 border-destructive text-xs" : "h-8 text-xs"}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                />
            )}
            {error && <p id={errorId} className="text-[11px] text-destructive">{error}</p>}
        </div>
    );
};

const NoteField = ({ noteKey, draft, onChange }: { noteKey: string; draft: SuggestionDraft | undefined; onChange: (next: SuggestionDraft) => void }) => {
    const id = `note-${noteKey.replace(/[^a-zA-Z0-9]/g, "-")}`;
    return (
        <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor={id} className="text-[10px] font-extrabold uppercase text-muted-foreground">Catatan (opsional)</Label>
            <Input id={id} maxLength={500} value={draft?.reason ?? ""} onChange={(event) => onChange({ value: draft?.value ?? "", reason: event.target.value })} className="h-8 text-xs" />
        </div>
    );
};

function SuggestRow({ rowKey, summary, fields, noteKey, value, errors, onChange }: {
    rowKey: string;
    summary: React.ReactNode;
    fields: FieldSpec[];
    noteKey: string;
    value: SuggestionDrafts;
    errors: Record<string, string>;
    onChange: (key: string, next: SuggestionDraft) => void;
}) {
    const hasValue = fields.some((field) => (value[field.key]?.value ?? "") !== "");
    const [open, setOpen] = useState(hasValue);
    const panelId = `suggest-panel-${rowKey.replace(/[^a-zA-Z0-9]/g, "-")}`;
    return (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 text-xs">{summary}</div>
                <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 text-[11px]" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((current) => !current)}>
                    {open ? <ChevronDown className="size-3.5" aria-hidden /> : <ChevronRight className="size-3.5" aria-hidden />} Usulkan
                </Button>
            </div>
            {open && (
                <div id={panelId} className="grid gap-3 border-t border-dashed border-border pt-3 sm:grid-cols-2">
                    {fields.map((field) => (
                        <SuggestionField key={field.key} spec={field} draft={value[field.key]} error={errors[field.key]} onChange={(next) => onChange(field.key, next)} />
                    ))}
                    {/* One note per row; it is stored on the row's note key and sent with every suggestion of the row. */}
                    <NoteField noteKey={noteKey} draft={value[noteKey]} onChange={(next) => onChange(noteKey, next)} />
                </div>
            )}
        </div>
    );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div className="flex flex-col gap-2">
        <p className="text-[10px] font-black uppercase tracking-widest text-foreground">{title}</p>
        {children}
    </div>
);

/** Real PO rows the approver can attach suggestions to; nothing is typed by id. */
export function RequestCorrectionRows({ po, value, errors, onChange }: {
    po: ResponsePurchaseOrderDTO;
    value: SuggestionDrafts;
    errors: Record<string, string>;
    onChange: (key: string, next: SuggestionDraft) => void;
}) {
    const items = po.items ?? [];
    const terms = po.payment_terms ?? [];
    const charges = po.charges ?? [];
    return (
        <div className="flex flex-col gap-4">
            <Section title="Baris Item">
                {items.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada baris item.</p>}
                {items.map((item) => {
                    const qtyKey = correctionAnchorKey({ scope: "PO_ITEM", po_item_slug: item.slug, field: "ordered_qty" });
                    const priceKey = correctionAnchorKey({ scope: "PO_ITEM", po_item_slug: item.slug, field: "unit_price" });
                    return (
                        <SuggestRow key={item.slug} rowKey={item.slug} noteKey={priceKey} value={value} errors={errors} onChange={onChange}
                            summary={<><p className="font-bold text-foreground">{lineSku(item)} · {lineItemName(item)}</p>
                                <p className="tabular-nums text-muted-foreground">{formatCorrectionValue("ordered_qty", item.ordered_qty, po.currency)} {item.unit?.name ?? ""} · {formatUnitPrice(item.unit_price, po.currency)}</p></>}
                            fields={[{ key: qtyKey, label: "Qty usulan", type: "number" }, { key: priceKey, label: `Harga usulan (${po.currency})`, type: "number", step: "0.0001" }]} />
                    );
                })}
            </Section>
            <Section title="Termin Pembayaran">
                {terms.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada termin.</p>}
                {terms.map((term, index) => {
                    const pctKey = correctionAnchorKey({ scope: "PAYMENT_TERM", sort_order: index, field: "percent_of_total" });
                    const dueKey = correctionAnchorKey({ scope: "PAYMENT_TERM", sort_order: index, field: "due_date" });
                    return (
                        <SuggestRow key={term.slug} rowKey={term.slug} noteKey={dueKey} value={value} errors={errors} onChange={onChange}
                            summary={<><p className="font-bold text-foreground">Termin #{index + 1}</p>
                                <p className="tabular-nums text-muted-foreground">{term.percent_of_total}% · {formatCorrectionValue("due_date", term.due_date.toISOString(), po.currency)}</p></>}
                            fields={[{ key: pctKey, label: "% usulan", type: "number" }, { key: dueKey, label: "Jatuh tempo usulan", type: "date" }]} />
                    );
                })}
            </Section>
            <Section title="Biaya Tambahan">
                {charges.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada biaya tambahan.</p>}
                {charges.map((charge, index) => {
                    const field = charge.charge_type === "FIXED" ? "fixed_amount" : "percent_value";
                    const key = correctionAnchorKey({ scope: "CHARGE", sort_order: index, field });
                    return (
                        <SuggestRow key={charge.slug} rowKey={charge.slug} noteKey={key} value={value} errors={errors} onChange={onChange}
                            summary={<><p className="font-bold text-foreground">Biaya #{index + 1} · {charge.label}</p>
                                <p className="tabular-nums text-muted-foreground">{charge.charge_type === "FIXED" ? formatCurrencyAmount(charge.amount, po.currency) : `${charge.percent_value ?? 0}%`}</p></>}
                            fields={[{ key, label: charge.charge_type === "FIXED" ? `Nominal usulan (${po.currency})` : "% usulan", type: "number" }]} />
                    );
                })}
            </Section>
        </div>
    );
}
