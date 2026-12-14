import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatCurrencyAmount, formatExchangeRate, formatQuantity, formatUnitPrice } from "@/lib/utils";
import { formatBusinessDate } from "@/features/qc/components/qc-ui";
import { CHARGE_TREATMENT_LABELS } from "@/features/master/charge-category/charge-category.labels";
import { incompleteKeyMessage } from "@/features/purchase/po/po-incomplete";
import { formatDeduction } from "@/features/purchase/po/po-discount";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import { WIZARD_STEPS, wizardStepForIncompleteKey, wizardStepForPath, type PurchaseOrderWizardStep } from "./po-wizard-steps";

export type WizardIssue = { path: string; message: string };

const stepLabel = (id: PurchaseOrderWizardStep): string => WIZARD_STEPS.find((step) => step.id === id)?.label ?? id;
const date = (value: string | null | undefined): string => (value ? formatBusinessDate(value) : "-");

type SectionProps = { step: PurchaseOrderWizardStep; onEdit: (step: PurchaseOrderWizardStep) => void; children: ReactNode };

function Section({ step, onEdit, children }: SectionProps) {
    return (
        <section aria-label={`Ringkasan ${stepLabel(step)}`} className="flex flex-col gap-2 rounded-md border border-border p-3">
            <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">{stepLabel(step)}</h3>
                <Button type="button" size="sm" variant="ghost" aria-label={`Ubah ${stepLabel(step)}`} onClick={() => onEdit(step)}>Ubah</Button>
            </div>
            {children}
        </section>
    );
}

// A discount row is positive in the form; the summary shows it as a deduction, as step 3 does (po-discount BR2, ui.md).
const chargeValueText = (charge: NonNullable<PurchaseOrderFormValues["charges"]>[number], currency: NonNullable<PurchaseOrderFormValues["currency"]>): string => {
    const discount = charge.treatment === "DISCOUNT";
    if (charge.charge_type === "PERCENT") return `${discount ? "− " : ""}${charge.percent_value}%`;
    const amount = Number(charge.fixed_amount);
    return discount ? formatDeduction(amount, currency) : formatCurrencyAmount(amount, currency);
};

/** Read-only summary of the current form values (step 3). It never edits: "Ubah" returns to the owning step. Charges and terms show as saved; the sheet edits them. */
type PoWizardSummaryProps = {
    supplierLabel: string;
    values: PurchaseOrderFormValues;
    /** "SKU - name" by item id. */
    itemLabels: Readonly<Record<string, string>>;
    totals: { total: string; supplierPayable: string; totalIdr: string | null };
    /** Problems of the current form values. */
    issues: readonly WizardIssue[];
    /** Completeness gaps of the last save that the current values do not answer yet. */
    serverMissing: readonly string[];
    onEditStep: (step: PurchaseOrderWizardStep) => void;
};

type ProblemListProps = { label: string; problems: readonly { key: string; message: string; step: PurchaseOrderWizardStep }[]; onEditStep: (step: PurchaseOrderWizardStep) => void };

function ProblemList({ label, problems, onEditStep }: ProblemListProps) {
    if (problems.length === 0) return null;
    return (
        <ul aria-label={label} className="flex flex-col gap-1 rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2">
            {problems.map((problem) => (
                <li key={problem.key}>
                    {problem.step === "summary"
                        // No wizard step owns this problem (charges, terms, or an unknown key): the summary is where it shows, so there is no step to open.
                        ? <span className="text-xs text-destructive">{problem.message}</span>
                        : <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs text-destructive" onClick={() => onEditStep(problem.step)}>{problem.message}</Button>}
                </li>
            ))}
        </ul>
    );
}

export function PoWizardSummary({ supplierLabel, values, itemLabels, totals, issues, serverMissing, onEditStep }: PoWizardSummaryProps) {
    const currency = values.currency ?? "IDR";
    const hasFinancials = values.no_additional_charges === true || values.vat_exempt === true || (values.charges ?? []).length > 0 || (values.payment_terms ?? []).length > 0;
    const formProblems = issues.map((issue) => ({ key: `field:${issue.path}`, message: issue.message, step: wizardStepForPath(issue.path) }));
    const savedProblems = [...new Set(serverMissing)].map((key) => ({ key: `gate:${key}`, message: incompleteKeyMessage(key), step: wizardStepForIncompleteKey(key) }));
    return (
        <div className="flex flex-col gap-4">
            <ProblemList label="Yang perlu diperbaiki" problems={formProblems} onEditStep={onEditStep} />
            {savedProblems.length > 0 && <p className="text-xs font-semibold text-muted-foreground">Menurut penyimpanan terakhir</p>}
            <ProblemList label="Menurut penyimpanan terakhir" problems={savedProblems} onEditStep={onEditStep} />
            <p className="text-xs text-muted-foreground">
                Ringkasan ini hanya menampilkan isian. Kelengkapan untuk terbit diperiksa di detail PO setelah draf disimpan.
            </p>
            <Section step="supplier" onEdit={onEditStep}>
                <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                    <div><dt className="text-xs text-muted-foreground">Supplier</dt><dd className="font-bold">{supplierLabel || "-"}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Tanggal PO</dt><dd>{date(values.po_date)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Perkiraan Pengiriman</dt><dd>{date(values.expected_delivery_date)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Mata Uang</dt><dd>{currency}</dd></div>
                    {currency !== "IDR" && values.exchange_rate && <div><dt className="text-xs text-muted-foreground">Kurs</dt><dd>1 {currency} = Rp{formatExchangeRate(Number(values.exchange_rate))}</dd></div>}
                    {currency !== "IDR" && values.exchange_rate_date && <div><dt className="text-xs text-muted-foreground">Tanggal Kurs</dt><dd>{date(values.exchange_rate_date)}</dd></div>}
                    {values.notes && <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Catatan</dt><dd>{values.notes}</dd></div>}
                </dl>
            </Section>
            <Section step="material" onEdit={onEditStep}>
                <ul className="flex flex-col gap-2">
                    {(values.items ?? []).map((item, index) => (
                        <li key={`${item.item_id}:${item.unit_id}:${index}`} className="text-sm">
                            <span className="block font-bold">{itemLabels[item.item_id] ?? (item.item_id || "-")}</span>
                            <span className="text-xs text-muted-foreground">
                                Qty {formatQuantity(Number(item.ordered_qty))}{item.unit_name ? ` ${item.unit_name}` : ""} · Harga{item.unit_name ? ` / ${item.unit_name}` : ""} {formatUnitPrice(Number(item.unit_price), currency)}
                                {item.allocations.length > 0 && ` · ${item.allocations.map((a) => `WO #${a.work_order_id}`).join(", ")}`}
                            </span>
                        </li>
                    ))}
                </ul>
            </Section>
            <section aria-label="Ringkasan Biaya dan Termin" className="flex flex-col gap-2 rounded-md border border-border p-3">
                <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Biaya dan Termin</h3>
                <ul className="flex flex-col gap-1 text-sm">
                    {values.no_additional_charges === true && <li>Tanpa biaya tambahan</li>}
                    {values.vat_exempt === true && <li>Non-PPN</li>}
                    {(values.charges ?? []).map((charge, index) => (
                        <li key={`${charge.label}:${index}`}>
                            {charge.label || "Biaya"}: {chargeValueText(charge, currency)}
                            {charge.treatment && ` · ${CHARGE_TREATMENT_LABELS[charge.treatment].label}`}
                        </li>
                    ))}
                    {(values.payment_terms ?? []).map((term, index) => <li key={`term:${index}`}>Termin {term.percent_of_total}% · jatuh tempo {date(term.due_date)}</li>)}
                </ul>
                {!hasFinancials && <p className="text-sm text-muted-foreground">Belum diisi. Isi biaya dan termin saat mengajukan PO, atau lewat Kelola Biaya dan Termin di detail draf.</p>}
                <p className="text-sm font-bold">Total PO: {totals.total}{totals.totalIdr && ` ≈ ${totals.totalIdr}`}</p>
                <p className="text-sm">Terhutang ke supplier: {totals.supplierPayable}</p>
            </section>
        </div>
    );
}
